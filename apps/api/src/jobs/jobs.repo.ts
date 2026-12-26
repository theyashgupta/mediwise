import { and, eq, isNull, lt, lte, or, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { jobs } from "../db/schema.js";

export type Job = typeof jobs.$inferSelect;

const retryDelay = sql`now() + interval '30 seconds'`;
const staleBefore = sql`now() - interval '10 minutes'`;

/** SKIP LOCKED separates competing workers while the 10-minute timeout recovers abandoned jobs. */
export async function claimJob() {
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

export type JobClaim = Pick<Job, "id" | "attempts">;

export async function renewClaim(job: JobClaim) {
  const claim = and(eq(jobs.id, job.id), eq(jobs.attempts, job.attempts));
  const result = await db
    .update(jobs)
    .set({ updatedAt: sql`now()` })
    .where(and(claim, eq(jobs.status, "running")));
  return result.count > 0;
}

export async function saveJobUsage(
  job: JobClaim,
  totals: Pick<Job, "usage" | "inputTokens" | "outputTokens">,
) {
  const claim = and(eq(jobs.id, job.id), eq(jobs.attempts, job.attempts));
  const rows = await db
    .update(jobs)
    .set(totals)
    .where(and(claim, eq(jobs.status, "running")));
  return rows.count;
}

export async function updateJob(
  job: JobClaim,
  result: Pick<Job, "status" | "error"> &
    Partial<Pick<Job, "attempts" | "usage" | "inputTokens" | "outputTokens">>,
  retry: boolean,
) {
  const claim = and(eq(jobs.id, job.id), eq(jobs.attempts, job.attempts));
  const resultRows = await db
    .update(jobs)
    .set({ ...result, updatedAt: sql`now()`, ...(retry && { runAfter: retryDelay }) })
    .where(and(claim, eq(jobs.status, "running")));
  if (resultRows.count) return true;
  const usage = result.usage ? eq(jobs.usage, result.usage) : isNull(jobs.usage);
  const [committed] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        claim,
        eq(jobs.status, "done"),
        eq(jobs.status, result.status),
        eq(jobs.inputTokens, result.inputTokens ?? 0),
        eq(jobs.outputTokens, result.outputTokens ?? 0),
        "usage" in result ? usage : undefined,
      ),
    );
  return Boolean(committed);
}

export async function finishPausedJob(id: string) {
  await db
    .update(jobs)
    .set({ status: "done", error: null, updatedAt: sql`now()` })
    .where(and(eq(jobs.id, id), eq(jobs.status, "paused_budget")));
}
