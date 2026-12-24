import { and, eq, lt, lte, or, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { jobs } from "../db/schema.js";
import { errorMessage, log } from "../middleware/logger.js";
import { logAlerts } from "../modules/admin/index.js";
import { type ReportUsage, reportUsage, usageTotals } from "../modules/extraction/index.js";
import { sweepIfDue } from "../modules/retention/index.js";
import { parkIfOverBudget, resumeIfUnderBudget } from "./budget.js";
import { failProcessReport, handleProcessReport } from "./process-report.job.js";

type Job = typeof jobs.$inferSelect;
type Handler = {
  run: (payload: unknown, usage: ReportUsage) => Promise<void>;
  fail: (payload: unknown, error: unknown) => Promise<void>;
};

const handlers: Record<string, Handler> = {
  process_report: { run: handleProcessReport, fail: failProcessReport },
};

const pollMs = 5_000;
const maxAttempts = 3;
const lastFailureAttempt = 9;
const retryDelay = sql`now() + interval '30 seconds'`;
const staleBefore = sql`now() - interval '10 minutes'`;

/** SKIP LOCKED separates competing workers while the 10-minute timeout recovers abandoned jobs. */
async function claimJob() {
  return db.transaction(async (tx) => {
    const [due] = await tx
      .select({ id: jobs.id })
      .from(jobs)
      .where(
        or(
          and(eq(jobs.status, "queued"), lte(jobs.runAfter, sql`now()`)),
          and(eq(jobs.status, "running"), lt(jobs.updatedAt, staleBefore)),
        ),
      )
      .orderBy(jobs.runAfter)
      .limit(1)
      .for("update", { skipLocked: true });
    if (!due) return undefined;
    const [job] = await tx
      .update(jobs)
      .set({ status: "running", attempts: sql`${jobs.attempts} + 1`, updatedAt: sql`now()` })
      .where(eq(jobs.id, due.id))
      .returning();
    return job;
  });
}

/**
 * A crash on the last attempt must not buy another try.
 *
 * @remarks
 * Include tokens from failed attempts and retries in the spend cap.
 */
async function runJob(job: Job) {
  const handler = handlers[job.kind];
  const usage = job.usage ?? reportUsage();
  const tokens = () => ({ usage, ...usageTotals(usage) });
  const line = `worker job=${job.id} kind=${job.kind} attempt=${job.attempts}`;
  try {
    if (!handler) throw new Error(`No handler for job kind ${job.kind}`);
    if (job.attempts > maxAttempts) {
      throw new Error(job.error ?? "The worker stopped while running this job");
    }
    await handler.run(job.payload, usage);
    await db
      .update(jobs)
      .set({ status: "done", error: null, ...tokens(), updatedAt: sql`now()` })
      .where(eq(jobs.id, job.id));
    log.info(`${line} status=done`);
  } catch (error) {
    const message = errorMessage(error);
    const final = !handler || job.attempts >= maxAttempts;
    let status: Job["status"] = final ? "failed" : "queued";
    let abandoned = job.attempts > lastFailureAttempt;
    let detail = message;
    if (final && handler && !abandoned) {
      try {
        await handler.fail(job.payload, error);
      } catch (failure) {
        if (job.attempts === lastFailureAttempt) {
          abandoned = true;
          detail = `${message} failure=${errorMessage(failure)}`;
        } else {
          status = "running";
          log.error(`${line} step=fail error=${errorMessage(failure)}`);
        }
      }
    }
    await db
      .update(jobs)
      .set({
        status,
        error: message,
        ...tokens(),
        updatedAt: sql`now()`,
        ...(!final && { runAfter: retryDelay }),
      })
      .where(eq(jobs.id, job.id));
    if (job.attempts > lastFailureAttempt && handler) {
      try {
        await handler.fail(job.payload, error);
      } catch (failure) {
        detail = `${message} failure=${errorMessage(failure)}`;
      }
    }
    const outcome = abandoned ? "abandoned" : final ? status : "retry";
    log.error(`${line} status=${outcome} error=${detail}`);
  }
}

async function tick() {
  try {
    await resumeIfUnderBudget();
    await logAlerts();
    await sweepIfDue();
    const job = await claimJob();
    if (job && (job.attempts > lastFailureAttempt || !(await parkIfOverBudget(job)))) {
      await runJob(job);
    }
  } catch (error) {
    log.error(`worker tick failed: ${errorMessage(error)}`);
  }
}

/** Drain the current job on deploy to avoid waiting 10 minutes for crash recovery. */
export function startWorker() {
  let running = true;
  let timer: NodeJS.Timeout | undefined;
  let current = Promise.resolve();
  const loop = () => {
    current = tick().finally(() => {
      if (running) timer = setTimeout(loop, pollMs);
    });
  };
  loop();
  log.info("worker started");
  return {
    stop: async () => {
      running = false;
      clearTimeout(timer);
      await current;
      log.info("worker stopped");
    },
  };
}
