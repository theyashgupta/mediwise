import { AsyncResource } from "node:async_hooks";
import { AppError, ClaimLostError, ReadStoppedError } from "../common/errors.js";
import { isProblemText } from "../common/problem-copy.js";
import { jobClaim } from "../lib/job-claim.js";
import { jobQueued } from "../lib/job-wake.js";
import { errorMessage, log } from "../middleware/logger.js";
import { logAlerts } from "../modules/admin/index.js";
import {
  type ReportUsage,
  reportUsage,
  usageDifference,
  usageTotals,
} from "../modules/extraction/index.js";
import { sweepIfDue } from "../modules/retention/index.js";
import { recordUsage } from "../modules/spend/index.js";
import { parkIfOverBudget, resumeIfUnderBudget } from "./budget.js";
import {
  claimJob,
  finishPausedJob,
  type Job,
  type JobClaim,
  renewClaim,
  saveJobUsage,
  updateJob,
} from "./jobs.repo.js";
import {
  failProcessReport,
  finishedProcessReport,
  handleProcessReport,
  processReportState,
} from "./process-report.job.js";

type Handler = {
  run: (
    payload: unknown,
    usage: ReportUsage,
    claim: JobClaim,
    saveUsage: () => Promise<void>,
  ) => Promise<void>;
  fail: (payload: unknown, error: unknown, claim: JobClaim) => Promise<void>;
};

const handlers: Record<string, Handler> = {
  process_report: { run: handleProcessReport, fail: failProcessReport },
};

const pollMs = 5_000;
const renewMs = 60_000;
const maxAttempts = 3;
const lastFailureAttempt = 9;

/**
 * A crash on the last attempt must not buy another try.
 *
 * @remarks
 * The spend cap includes tokens from failed and stale attempts.
 */
async function runJob(job: Job) {
  const handler = handlers[job.kind];
  let before = structuredClone(job.usage);
  const usage = job.usage ?? reportUsage();
  const tokens = () => ({ usage, ...usageTotals(usage) });
  const line = `worker job=${job.id} kind=${job.kind} attempt=${job.attempts}`;
  const recordStaleUsage = () =>
    recordUsage(job.userId, usageDifference(usage, before), undefined, line);
  let pending = Promise.resolve();
  const saveUsage = () => {
    const snapshot = structuredClone(usage);
    pending = pending.then(async () => {
      try {
        const saved = await saveJobUsage(job, { usage: snapshot, ...usageTotals(snapshot) });
        if (saved) before = snapshot;
      } catch (error) {
        log.error(`${line} step=save_usage error=${errorMessage(error)}`);
      }
    });
    return pending;
  };
  const write = async (result: Parameters<typeof updateJob>[1], retry: boolean) => {
    const written = await updateJob(job, result, retry);
    if (written) return true;
    await recordStaleUsage();
    try {
      if (job.kind === "process_report" && (await finishedProcessReport(job.payload))) {
        await finishPausedJob(job.id);
      }
    } catch (error) {
      log.error(`${line} step=finish_paused error=${errorMessage(error)}`);
    }
    return false;
  };
  const finish = async (detail?: string) => {
    const written = await write({ status: "done", error: null, ...tokens() }, false);
    if (!written && detail) log.error(`${line} status=stale error=${detail}`);
    else log.info(`${line} status=${written ? "done" : "stale"}`);
  };
  let ran = false;
  try {
    if (!handler) throw new Error(`No handler for job kind ${job.kind}`);
    if (job.attempts > maxAttempts) {
      const stored = job.error ?? "The worker stopped while running this job";
      if (isProblemText(stored)) throw new AppError(422, stored);
      throw new Error(stored);
    }
    const timer = setInterval(() => {
      void renewClaim(job).catch((error: unknown) => {
        log.error(`${line} step=renew error=${errorMessage(error)}`);
      });
    }, renewMs);
    try {
      await jobClaim.run(
        async (purpose) => {
          if (!(await renewClaim(job))) return false;
          if (purpose === "paid" && job.kind === "process_report") {
            const state = await processReportState(job.payload);
            if (state !== "pending") throw new ClaimLostError(state);
          }
          return true;
        },
        () => handler.run(job.payload, usage, job, saveUsage),
      );
    } finally {
      clearInterval(timer);
    }
    ran = true;
    await finish();
  } catch (error) {
    if (error instanceof ClaimLostError) {
      if (error.reportStatus === "done") return finish();
      await recordStaleUsage();
      log.info(`${line} status=stale`);
      return;
    }
    const message = errorMessage(error);
    if (ran) {
      log.warn(`${line} report=done error=${message}`);
      return finish(message);
    }
    const final =
      !handler ||
      job.attempts >= maxAttempts ||
      error instanceof ReadStoppedError ||
      (error instanceof AppError && error.status >= 400 && error.status < 500);
    let status: Job["status"] = final ? "failed" : "queued";
    let abandoned = job.attempts > lastFailureAttempt;
    let detail = message;
    if (final && handler && !abandoned) {
      try {
        await handler.fail(job.payload, error, job);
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
    if (job.kind === "process_report" && (await finishedProcessReport(job.payload))) {
      log.warn(`${line} report=done error=${detail}`);
      return finish(detail);
    }
    const stored =
      !(error instanceof AppError) && !(error instanceof ReadStoppedError) && isProblemText(message)
        ? `Internal: ${message}`
        : message;
    const written = await write(
      {
        status,
        error: stored,
        ...tokens(),
        ...(status === "running" && { attempts: Math.max(job.attempts, maxAttempts) }),
      },
      !final,
    );
    if (job.attempts > lastFailureAttempt && handler) {
      try {
        await handler.fail(job.payload, error, job);
      } catch (failure) {
        detail = `${message} failure=${errorMessage(failure)}`;
      }
    }
    const outcome = !written ? "stale" : abandoned ? "abandoned" : final ? status : "retry";
    log.error(`${line} status=${outcome} error=${detail}`);
  }
}

async function tick() {
  try {
    await resumeIfUnderBudget();
    await logAlerts();
    await sweepIfDue();
    const job = await claimJob();
    if (!job) return false;
    if (job.kind === "process_report" && (await finishedProcessReport(job.payload))) {
      await updateJob(job, { status: "done", error: null }, false);
    } else if (job.attempts > lastFailureAttempt || !(await parkIfOverBudget(job))) {
      await runJob(job);
    }
    return true;
  } catch (error) {
    log.error(`worker tick failed: ${errorMessage(error)}`);
    return false;
  }
}

/** Drain the current job on deploy to avoid waiting 10 minutes for crash recovery. */
export function startWorker() {
  let running = true;
  let wakePending = false;
  let timer: NodeJS.Timeout | undefined;
  let current = Promise.resolve();
  const loop = () => {
    timer = undefined;
    wakePending = false;
    current = tick().then((claimed) => {
      if (running) timer = setTimeout(loop, claimed || wakePending ? 0 : pollMs);
    });
  };
  const wake = AsyncResource.bind(() => {
    if (!running) return;
    if (timer === undefined) {
      wakePending = true;
      return;
    }
    clearTimeout(timer);
    loop();
  });
  jobQueued.on("queued", wake);
  loop();
  log.info("worker started");
  return {
    stop: async () => {
      running = false;
      jobQueued.off("queued", wake);
      clearTimeout(timer);
      await current;
      log.info("worker stopped");
    },
  };
}
