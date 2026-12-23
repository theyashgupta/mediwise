import { eq, sql } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { expect, onTestFinished, test } from "vitest";
import { insertClearedQuestion, insertQuestion } from "../modules/assistant/assistant.repo.js";
import {
  debitQuestionPack,
  debitReportCredit,
  lockUserCredits,
  refundReportCredit,
} from "../modules/credits/credits.repo.js";
import { deleteAllByOwner } from "../modules/me/me.repo.js";
import { insertDraftReport } from "../modules/reports/reports.repo.js";
import { db } from "./client.js";
import {
  assistantQuestions,
  creditsLedger,
  deletionLog,
  profiles,
  reportFiles,
  reports,
  storageDeletions,
  userKeys,
} from "./schema.js";
import { cipherFor, forgetUserKey } from "./user-keys.js";

const hash = (id: string) => createHash("sha256").update(id).digest("hex");

/** The backfill scans all owners, including plaintext fixtures that simulate a deletion in progress. */
function testOwner() {
  const userId = randomUUID();
  onTestFinished(async () => {
    await db.delete(assistantQuestions).where(eq(assistantQuestions.userId, userId));
    await db.delete(creditsLedger).where(eq(creditsLedger.userId, userId));
    await db.delete(profiles).where(eq(profiles.ownerUserId, userId));
    await db.delete(userKeys).where(eq(userKeys.userId, userId));
    await db.delete(deletionLog).where(eq(deletionLog.userIdHash, hash(userId)));
    forgetUserKey(userId);
  });
  return userId;
}

async function fixture() {
  const userId = testOwner();
  const profileId = randomUUID();
  const reportId = randomUUID();
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    relation: "self",
    name: "Test",
    ancestry: "unknown",
  });
  await db.insert(reports).values({ id: reportId, profileId, sourceKind: "pdf" });
  return { userId, profileId, reportId };
}

test("A non-unique index covers the deletion log user hash.", async () => {
  const rows = await db.execute(sql`
    select indexdef from pg_indexes
    where schemaname = 'public' and tablename = 'deletion_log'
      and indexdef like 'CREATE INDEX % (user_id_hash)'
  `);
  expect(rows.length).toBeGreaterThan(0);
});

test("A failed deletion log insert rolls back profile, report and key deletion.", async () => {
  const { userId, profileId, reportId } = await fixture();
  await cipherFor(userId);
  await expect(deleteAllByOwner(userId, { userIdHash: null! })).rejects.toMatchObject({
    cause: { code: "23502", column_name: "user_id_hash" },
  });
  expect(await db.$count(profiles, eq(profiles.id, profileId))).toBe(1);
  expect(await db.$count(reports, eq(reports.id, reportId))).toBe(1);
  expect(await db.$count(userKeys, eq(userKeys.userId, userId))).toBe(1);
});

/**
 * Observe a blocked writer before releasing the account lock.
 *
 * @remarks
 * An uncommitted deletion is invisible to a lookup made before the lock. Waiting for
 * PostgreSQL to report the blocker keeps the race independent of machine speed.
 */
async function race(userId: string, write: () => Promise<unknown>, deleting = false) {
  let pending: Promise<PromiseSettledResult<unknown>[]> | undefined;
  let blocked = false;
  let finished = false;
  await db.transaction(async (tx) => {
    await lockUserCredits(tx, userId);
    if (!deleting) {
      await tx.insert(deletionLog).values({
        userIdHash: hash(userId),
        scope: "account",
        counts: { profiles: 1, reports: 1, files: 0 },
      });
    }
    pending = Promise.allSettled([write()]).finally(() => {
      finished = true;
    });
    for (let i = 0; i < 100 && !finished; i++) {
      const waiting = await tx.execute(sql`
        select 1 from pg_locks
        where locktype = 'advisory' and not granted
          and pg_backend_pid() = any(pg_blocking_pids(pid))
      `);
      if (waiting.length) {
        blocked = true;
        break;
      }
      await delay(10);
    }
  });
  const [result] = (await pending)!;
  if (result?.status === "rejected") {
    const error: unknown = result.reason;
    if (deleting || !(error instanceof Error)) throw error;
    const unauthorized = "status" in error && error.status === 401;
    if (!unauthorized && !/account.*delet|delet.*account/i.test(error.name + error.message)) {
      throw error;
    }
  }
  expect.soft(blocked).toBe(true);
}

test("Account deletion waits for the owner's credit lock and commits the account log.", async () => {
  const { userId, profileId } = await fixture();
  const userIdHash = hash(userId);
  await race(userId, () => deleteAllByOwner(userId, { userIdHash }), true);
  expect(await db.$count(profiles, eq(profiles.id, profileId))).toBe(0);
  const rows = await db.select().from(deletionLog).where(eq(deletionLog.userIdHash, userIdHash));
  expect(rows).toMatchObject([{ scope: "account", counts: { profiles: 1, reports: 1 } }]);
});

test.each(["report debit", "report refund", "question pack"] as const)(
  "A pending %s leaves the ledger unchanged after deletion commits.",
  async (kind) => {
    const { userId, reportId } = await fixture();
    await db.insert(creditsLedger).values({ userId, reason: "grant", delta: 2 });
    if (kind === "report refund") {
      await db.insert(creditsLedger).values({ userId, reportId, reason: "upload", delta: -1 });
    }
    const ledger = () =>
      db
        .select()
        .from(creditsLedger)
        .where(eq(creditsLedger.userId, userId))
        .orderBy(creditsLedger.id);
    const before = await ledger();
    await race(userId, async () => {
      if (kind === "report debit") return debitReportCredit(reportId);
      if (kind === "report refund") return refundReportCredit(reportId);
      return debitQuestionPack(userId, "Test", () => true);
    });
    expect(await ledger()).toEqual(before);
  },
);

test("A pending draft creates neither report nor file after deletion commits.", async () => {
  const { userId, profileId } = await fixture();
  await cipherFor(userId);
  const id = randomUUID();
  onTestFinished(async () => {
    await db.delete(reportFiles).where(eq(reportFiles.reportId, id));
    await db.delete(storageDeletions).where(eq(storageDeletions.storagePath, id));
  });
  await race(userId, () =>
    insertDraftReport(
      userId,
      { id, profileId, sourceKind: "pdf" },
      [{ storagePath: id, mime: "application/pdf", size: 1, pageIndex: 0, name: "test.pdf" }],
      () => {},
    ),
  );
  expect(await db.$count(reports, eq(reports.id, id))).toBe(0);
  expect(await db.$count(reportFiles, eq(reportFiles.reportId, id))).toBe(0);
});

test.each(["charged", "uncharged"])(
  "A pending %s assistant question writes nothing after deletion commits.",
  async (kind) => {
    const { userId, profileId } = await fixture();
    await cipherFor(userId);
    const row = { userId, profileId, question: "Test?", answer: { sentences: [] } };
    await race(userId, () => insertQuestion(row, kind === "charged" ? () => true : undefined));
    expect(await db.$count(assistantQuestions, eq(assistantQuestions.userId, userId))).toBe(0);
  },
);

test("A completed call keeps its usage without question or answer text after account deletion.", async () => {
  const { userId, profileId, reportId } = await fixture();
  await deleteAllByOwner(userId, { userIdHash: hash(userId) });
  const usage = {
    model: "test",
    inputTokens: 20,
    outputTokens: 5,
    cachedInputTokens: 0,
    cacheWriteTokens: 0,
  };
  await insertClearedQuestion({
    userId,
    profileId,
    focusReportId: reportId,
    question: "Test?",
    answer: { sentences: [{ text: "Test answer.", cites: [] }] },
    usage,
    costCents: 0.25,
  });
  const rows = await db
    .select()
    .from(assistantQuestions)
    .where(eq(assistantQuestions.userId, userId));
  expect(rows).toMatchObject([
    {
      question: null,
      answer: null,
      profileId: null,
      focusReportId: null,
      charged: false,
      clearedAt: expect.any(Date),
      usage,
      costCents: 0.25,
    },
  ]);
  expect(await db.$count(userKeys, eq(userKeys.userId, userId))).toBe(0);
});

test("A pending first encryption key is never stored after deletion commits.", async () => {
  const userId = testOwner();
  await race(userId, () => cipherFor(userId));
  expect(await db.$count(userKeys, eq(userKeys.userId, userId))).toBe(0);
});
