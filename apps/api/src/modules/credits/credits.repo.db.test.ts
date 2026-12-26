import { and, asc, eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { expect, onTestFinished, test } from "vitest";
import { db } from "../../db/client.js";
import { assistantQuestions, creditsLedger, jobs, profiles, reports } from "../../db/schema.js";
import { giveConsents } from "../consents/index.js";
import { failReport, pauseReport, retryReport } from "../reports/index.js";
import { findCreditUsage, insertGrant } from "./credits.repo.js";
import {
  assertCanAddReport,
  chargeReport,
  getCreditBalance,
  getQuestionsLeft,
  getQuestionState,
  refundReport,
  takeQuestionPack,
} from "./credits.service.js";

async function newReport(userId: string, status: "done" | "draft" | "queued" = "done") {
  const [profile] = await db
    .insert(profiles)
    .values({ ownerUserId: userId, name: "Test", relation: "self", ancestry: "south_asian" })
    .returning({ id: profiles.id });
  const [report] = await db
    .insert(reports)
    .values({ profileId: profile!.id, sourceKind: "pdf", status })
    .returning({ id: reports.id });
  return report!.id;
}

async function chargedQuestions(userId: string, count: number) {
  const [profile] = await db
    .insert(profiles)
    .values({ ownerUserId: userId, name: "Test", relation: "self", ancestry: "south_asian" })
    .returning({ id: profiles.id });
  await db.insert(assistantQuestions).values(
    Array.from({ length: count }, () => ({
      userId,
      profileId: profile!.id,
      question: "What was my HbA1c?",
      answer: JSON.stringify({ sentences: [] }),
      charged: true,
    })),
  );
}

async function packRows(userId: string) {
  return db
    .select({ delta: creditsLedger.delta, note: creditsLedger.note })
    .from(creditsLedger)
    .where(and(eq(creditsLedger.userId, userId), eq(creditsLedger.reason, "questions")));
}

async function ledgerOf(userId: string) {
  return db
    .select({
      delta: creditsLedger.delta,
      reason: creditsLedger.reason,
      reportId: creditsLedger.reportId,
    })
    .from(creditsLedger)
    .where(eq(creditsLedger.userId, userId))
    .orderBy(asc(creditsLedger.delta));
}

test("a grant and a spend update the balance and the ledger rows", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 2, "test grant");
  const reportId = await newReport(userId);

  await chargeReport(reportId);
  await chargeReport(reportId);

  expect(await getCreditBalance(userId)).toBe(1);
  expect(await ledgerOf(userId)).toEqual([
    { delta: -1, reason: "upload", reportId },
    { delta: 2, reason: "grant", reportId: null },
  ]);
});

test("a spend past zero is refused and writes no ledger row", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 1, "test grant");
  const first = await newReport(userId);
  const second = await newReport(userId);
  await chargeReport(first);

  await expect(chargeReport(second)).rejects.toMatchObject({ status: 402 });

  expect(await getCreditBalance(userId)).toBe(0);
  expect((await ledgerOf(userId)).map((row) => row.reportId)).not.toContain(second);
});

test("two parallel spends of the last credit debit it once", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 1, "test grant");
  const reportIds = await Promise.all([newReport(userId), newReport(userId)]);

  const results = await Promise.allSettled(reportIds.map((id) => chargeReport(id)));

  expect(results.map((result) => result.status).toSorted()).toEqual(["fulfilled", "rejected"]);
  expect(await getCreditBalance(userId)).toBe(0);
});

test("two parallel question packs with a balance of 1 debit one credit", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 1, "test grant");
  const results = await Promise.allSettled([takeQuestionPack(userId), takeQuestionPack(userId)]);
  expect(results.map((result) => result.status).toSorted()).toEqual(["fulfilled", "rejected"]);
  expect(results.find((result) => result.status === "rejected")).toMatchObject({
    reason: { status: 402 },
  });
  expect(await packRows(userId)).toEqual([{ delta: -1, note: "20 questions" }]);
  expect(await getCreditBalance(userId)).toBe(0);
  expect(await getQuestionsLeft(userId)).toBe(20);
});

test("a queued report keeps its credit when the user takes a question pack", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 1, "test grant");
  await newReport(userId, "queued");
  await expect(takeQuestionPack(userId)).rejects.toMatchObject({ status: 402 });
  expect(await packRows(userId)).toEqual([]);
  expect(await getCreditBalance(userId)).toBe(1);
});

test("a user can spend the last credit on a question pack after a charged report pauses", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 2, "test grant");
  const reportId = await newReport(userId, "queued");
  await chargeReport(reportId, "job");
  await pauseReport(reportId);

  expect(await takeQuestionPack(userId)).toEqual({ credits: 0, questionsLeft: 25 });
});

async function expectDailyPlaces(userId: string, places: number, waiting: number) {
  const usage = await findCreditUsage(userId);
  expect(usage.waiting).toBe(waiting);
  expect(usage.readsToday + usage.waiting).toBe(places);

  for (let i = places; i < 4; i++) {
    await chargeReport(await newReport(userId));
  }
  await expect(findCreditUsage(userId).then(assertCanAddReport)).resolves.toBeUndefined();
  await newReport(userId, "queued");
  await expect(findCreditUsage(userId).then(assertCanAddReport)).rejects.toMatchObject({
    status: 429,
  });
}

async function failedReport() {
  const userId = randomUUID();
  await giveConsents(userId, ["health_data"]);
  await insertGrant(userId, 6, "test grant");
  const reportId = await newReport(userId, "queued");
  onTestFinished(async () => {
    await db.delete(jobs).where(eq(jobs.userId, userId));
  });
  await chargeReport(reportId, "job");
  await failReport(reportId, new Error("Read failed"));
  expect(await getCreditBalance(userId)).toBe(6);
  return { userId, reportId };
}

test("a refunded failure still uses one daily place before retry", async () => {
  const { userId } = await failedReport();
  await expectDailyPlaces(userId, 1, 0);
});

test("a requeued report reserves one credit and uses one daily place", async () => {
  const { userId, reportId } = await failedReport();
  await retryReport(userId, reportId);
  expect(await getCreditBalance(userId)).toBe(6);
  await expectDailyPlaces(userId, 1, 1);
});

test("retrying a report refunded over 24 hours ago uses one daily place", async () => {
  const { userId, reportId } = await failedReport();
  await db
    .update(creditsLedger)
    .set({ createdAt: sql`${creditsLedger.createdAt} - interval '25 hours'` })
    .where(eq(creditsLedger.reportId, reportId));
  await retryReport(userId, reportId);
  await expectDailyPlaces(userId, 1, 1);
});

test("charging a retried report again uses one credit and one daily place", async () => {
  const { userId, reportId } = await failedReport();
  await retryReport(userId, reportId);
  await chargeReport(reportId, "job");
  expect(await getCreditBalance(userId)).toBe(5);
  await expectDailyPlaces(userId, 1, 0);
});

test("two failures and retries of one report use one daily place", async () => {
  const { userId, reportId } = await failedReport();
  await retryReport(userId, reportId);
  await chargeReport(reportId, "job");
  await failReport(reportId, new Error("Read failed again"));
  await retryReport(userId, reportId);
  expect(await getCreditBalance(userId)).toBe(6);
  await expectDailyPlaces(userId, 1, 1);
});

test("a paused report charged over 24 hours ago uses no daily place", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 7, "test grant");
  const reportId = await newReport(userId, "queued");
  await chargeReport(reportId, "job");
  await pauseReport(reportId);
  await db
    .update(creditsLedger)
    .set({ createdAt: sql`now() - interval '25 hours'` })
    .where(eq(creditsLedger.reportId, reportId));
  await expectDailyPlaces(userId, 0, 0);
});

test.each(["draft", "queued"] as const)(
  "an uncharged %s report uses one daily place",
  async (status) => {
    const userId = randomUUID();
    await insertGrant(userId, 6, "test grant");
    await newReport(userId, status);
    await expectDailyPlaces(userId, 1, 1);
  },
);

test("deleting a report charged today keeps its daily place", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 6, "test grant");
  const reportId = await newReport(userId);
  await chargeReport(reportId);
  await db.delete(reports).where(eq(reports.id, reportId));
  await expectDailyPlaces(userId, 1, 0);
});

test("a charged and paused report counts once toward the daily limit of five reports", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 6, "test grant");
  const reportId = await newReport(userId, "queued");
  await chargeReport(reportId, "job");
  await pauseReport(reportId);
  await expectDailyPlaces(userId, 1, 0);
});

test("a charged report leaves the last credit available while it is still queued", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 2, "test grant");
  const reportId = await newReport(userId, "queued");
  await chargeReport(reportId, "job");

  expect(await takeQuestionPack(userId)).toEqual({ credits: 0, questionsLeft: 25 });
});

test("a report paused before the charge reserves the last credit", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 1, "test grant");
  const reportId = await newReport(userId, "queued");
  await pauseReport(reportId);

  await expect(takeQuestionPack(userId)).rejects.toMatchObject({ status: 402 });
  expect(await getCreditBalance(userId)).toBe(1);
});

test("a report paused after a refund reserves the last credit", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 1, "test grant");
  const reportId = await newReport(userId, "queued");
  await chargeReport(reportId, "job");
  await refundReport(reportId);
  await pauseReport(reportId);

  await expect(takeQuestionPack(userId)).rejects.toMatchObject({ status: 402 });
  expect(await getCreditBalance(userId)).toBe(1);
});

test("a report charged again after a refund leaves the last credit free when paused", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 2, "test grant");
  const reportId = await newReport(userId, "queued");
  await chargeReport(reportId, "job");
  await refundReport(reportId);
  await chargeReport(reportId, "job");
  await pauseReport(reportId);

  expect(await takeQuestionPack(userId)).toEqual({ credits: 0, questionsLeft: 25 });
});

test("a charge that commits during a credit usage read leaves no free credit", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 1, "test grant");
  const reportId = await newReport(userId, "queued");

  const { pending } = await db.transaction(async (tx) => {
    await tx.execute(sql`lock table reports in access exclusive mode`);
    const pending = Promise.allSettled([findCreditUsage(userId)]);
    const deadline = Date.now() + 3000;
    while (true) {
      const waiting = await tx.execute(sql`
        select 1 from pg_locks
        where relation = 'reports'::regclass and mode = 'AccessShareLock'
          and granted = false and pg_backend_pid() = any(pg_blocking_pids(pid))
      `);
      if (waiting.length) break;
      if (Date.now() >= deadline) {
        throw new Error("Timed out waiting for findCreditUsage to read reports");
      }
    }

    await tx.insert(creditsLedger).values({ userId, reportId, delta: -1, reason: "upload" });
    return { pending };
  });

  const [result] = await pending;
  if (result.status === "rejected") throw result.reason;
  const usage = result.value;
  expect(usage.balance - usage.waiting).toBe(0);
});

async function draftWithOneCredit(minutes: 59 | 61) {
  const userId = randomUUID();
  await insertGrant(userId, 1, "test grant");
  const id = await newReport(userId);
  await db
    .update(reports)
    .set({
      status: "draft",
      createdAt: sql`statement_timestamp() - make_interval(mins => ${minutes})`,
    })
    .where(eq(reports.id, id));
  return userId;
}

test("a 61-minute draft leaves the last credit available for questions", async () => {
  const userId = await draftWithOneCredit(61);
  expect(await getQuestionState(userId)).toEqual({ questionsLeft: 0, nextStep: "use_credit" });
});

test("a question pack spends the last credit once with a 61-minute draft", async () => {
  const userId = await draftWithOneCredit(61);
  expect(await takeQuestionPack(userId)).toEqual({ credits: 0, questionsLeft: 20 });
  expect(await ledgerOf(userId)).toEqual([
    { delta: -1, reason: "questions", reportId: null },
    { delta: 1, reason: "grant", reportId: null },
  ]);
});

test("a 59-minute draft reserves the last credit against a question pack", async () => {
  const userId = await draftWithOneCredit(59);
  await expect(takeQuestionPack(userId)).rejects.toMatchObject({ status: 402 });
  expect(await ledgerOf(userId)).toEqual([{ delta: 1, reason: "grant", reportId: null }]);
});

test("a deleted report keeps its 5 free questions", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 1, "test grant");
  const reportId = await newReport(userId);
  await chargeReport(reportId);
  expect(await getQuestionsLeft(userId)).toBe(5);
  await db.delete(reports).where(eq(reports.id, reportId));
  expect(await getQuestionsLeft(userId)).toBe(5);
});

test("a read refunded after its questions were used leaves questions left at 0, never below", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 1, "test grant");
  const reportId = await newReport(userId);
  await chargeReport(reportId);
  await chargedQuestions(userId, 5);
  await refundReport(reportId);
  expect(await getQuestionsLeft(userId)).toBe(0);
});

test("questions left is 5 per read not refunded, plus 20 per pack, minus the charged questions", async () => {
  const userId = randomUUID();
  await insertGrant(userId, 5, "test grant");
  const [first, second] = await Promise.all([newReport(userId), newReport(userId)]);
  await chargeReport(first!);
  await chargeReport(second!);
  await refundReport(second!);
  await takeQuestionPack(userId);
  await chargedQuestions(userId, 3);
  await chargedQuestions(randomUUID(), 4);
  await db
    .insert(creditsLedger)
    .values({ userId, delta: 1, reason: "refund", note: "order refund" });
  expect(await getQuestionsLeft(userId)).toBe(5 * 1 + 20 - 3);
});
