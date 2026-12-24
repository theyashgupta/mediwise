import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { expect, onTestFinished, test, vi } from "vitest";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { creditsLedger, jobs, profiles, reports, userKeys } from "../db/schema.js";
import { forgetUserKey } from "../db/user-keys.js";
import * as storage from "../lib/storage.js";
import { log } from "../middleware/logger.js";
import { findBalance } from "../modules/credits/credits.repo.js";
import { reportUsage } from "../modules/extraction/index.js";
import { getSpendSummary } from "../modules/spend/spend.service.js";
import { startWorker } from "./worker.js";

async function workerJob(attempts: number) {
  const cap = env.CLAUDE_MONTHLY_CAP_CENTS;
  env.CLAUDE_MONTHLY_CAP_CENTS = (await getSpendSummary()).costCents + 100;
  const userId = randomUUID();
  const profileId = randomUUID();
  const reportId = randomUUID();
  const id = randomUUID();
  const remove = vi.spyOn(storage, "remove").mockRejectedValue(new Error("Storage unavailable"));
  onTestFinished(async () => {
    env.CLAUDE_MONTHLY_CAP_CENTS = cap;
    remove.mockRestore();
    forgetUserKey(userId);
    await db.delete(jobs).where(eq(jobs.id, id));
    await db.delete(creditsLedger).where(eq(creditsLedger.userId, userId));
    await db.delete(profiles).where(eq(profiles.id, profileId));
    await db.delete(userKeys).where(eq(userKeys.userId, userId));
  });
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    name: "Test",
    relation: "self",
    ancestry: "unknown",
  });
  await db.insert(reports).values({ id: reportId, profileId, sourceKind: "pdf" });
  await db.insert(creditsLedger).values({ userId, reason: "grant", delta: 1 });
  await db.insert(userKeys).values({ userId, keyId: "test", wrappedKey: "unavailable.test" });
  const usage = reportUsage();
  usage.extract.inputTokens = 12;
  await db.insert(jobs).values({
    id,
    userId,
    payload: { userId, reportId },
    kind: "process_report",
    attempts,
    ...(attempts >= 3 && {
      status: "running" as const,
      updatedAt: sql`now() - interval '11 minutes'`,
      error: "Read failed",
    }),
    usage,
    runAfter: new Date("1900-01-01T00:00:00Z"),
  });

  return { id, userId, reportId, usage };
}

test("A job refunds the credit and stays running for reclaim when the failed status write throws.", async () => {
  const { id, userId, reportId, usage } = await workerJob(2);
  await startWorker().stop();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job).toMatchObject({
    attempts: 3,
    error: expect.stringContaining("master key"),
    inputTokens: 12,
    usage,
    status: "running",
  });
  expect(await findBalance(userId)).toBe(1);
  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, reportId))
    .orderBy(creditsLedger.delta);
  expect(entries).toEqual([
    { reason: "upload", delta: -1 },
    { reason: "refund", delta: 1 },
  ]);

  await db.delete(userKeys).where(eq(userKeys.userId, userId));
  await db
    .update(jobs)
    .set({ updatedAt: sql`now() - interval '11 minutes'` })
    .where(eq(jobs.id, id));
  await startWorker().stop();

  const [reclaimed] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(reclaimed).toMatchObject({
    attempts: 4,
    error: job?.error,
    inputTokens: 12,
    usage,
    status: "failed",
  });
  expect(await findBalance(userId)).toBe(1);
});

test.each([9, 10])(
  "Attempt %i abandons the job once and prevents another reclaim.",
  async (attempt) => {
    const { id, userId, reportId, usage } = await workerJob(attempt - 1);
    await db.insert(creditsLedger).values({ userId, reportId, reason: "upload", delta: -1 });
    const errors = vi.spyOn(log, "error");
    onTestFinished(() => errors.mockRestore());

    await startWorker().stop();

    const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
    expect(job).toMatchObject({
      status: "failed",
      attempts: attempt,
      error: "Read failed",
      inputTokens: 12,
      usage,
    });
    expect(await findBalance(userId)).toBe(1);
    const lines = errors.mock.calls.flat().filter((line) => String(line).includes(id));
    expect(lines).toEqual([expect.stringContaining("status=abandoned error=Read failed")]);
    if (attempt === 9) expect(lines[0]).toContain("master key");

    await db
      .update(jobs)
      .set({ updatedAt: sql`now() - interval '11 minutes'` })
      .where(eq(jobs.id, id));
    await startWorker().stop();

    const [later] = await db.select().from(jobs).where(eq(jobs.id, id));
    expect(later).toMatchObject({ status: "failed", attempts: attempt });
  },
);
