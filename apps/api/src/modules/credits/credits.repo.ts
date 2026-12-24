import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import {
  isAccountDeleted,
  lockActiveAccount,
  lockUserCredits,
  type Tx,
} from "../../db/deleted-accounts.js";
import { assistantQuestions, creditsLedger, profiles, reports } from "../../db/schema.js";

export { lockUserCredits, type Tx };

const balance = sql<number>`coalesce(sum(${creditsLedger.delta}), 0)::int`;

export async function findBalance(userId: string) {
  const [row] = await db
    .select({ balance })
    .from(creditsLedger)
    .where(eq(creditsLedger.userId, userId));
  return row?.balance ?? 0;
}

/** Drafts, queued and paused reports claim balance until the job debits at startup. */
export async function findCreditUsage(userId: string, tx: Tx | typeof db = db) {
  const [ledger] = await tx
    .select({
      balance,
      readsToday: sql<number>`(count(*) filter (where ${creditsLedger.reason} = 'upload' and ${creditsLedger.createdAt} > now() - interval '1 day'))::int`,
    })
    .from(creditsLedger)
    .where(eq(creditsLedger.userId, userId));
  const [waiting] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(reports)
    .innerJoin(profiles, eq(profiles.id, reports.profileId))
    .where(
      and(eq(profiles.ownerUserId, userId), inArray(reports.status, ["draft", "queued", "paused"])),
    );
  return {
    balance: ledger?.balance ?? 0,
    readsToday: ledger?.readsToday ?? 0,
    waiting: waiting?.count ?? 0,
  };
}

/** Stop deleted accounts without retry and reuse existing debits on retries or resumes. */
export async function debitReportCredit(reportId: string) {
  return db.transaction(async (tx) => {
    const [owner] = await tx
      .select({ userId: profiles.ownerUserId })
      .from(reports)
      .innerJoin(profiles, eq(profiles.id, reports.profileId))
      .where(eq(reports.id, reportId));
    if (!owner) return "deleted" as const;
    await lockUserCredits(tx, owner.userId);
    if (await isAccountDeleted(owner.userId, tx)) return "deleted" as const;
    const [report] = await tx
      .select({ id: reports.id })
      .from(reports)
      .where(eq(reports.id, reportId));
    if (!report) return "deleted" as const;
    const [row] = await tx
      .select({
        balance,
        held: sql<number>`coalesce(sum(${creditsLedger.delta}) filter (where ${creditsLedger.reportId} = ${reportId}), 0)::int`,
      })
      .from(creditsLedger)
      .where(eq(creditsLedger.userId, owner.userId));
    if ((row?.held ?? 0) < 0) return true;
    if ((row?.balance ?? 0) < 1) return false;
    await tx
      .insert(creditsLedger)
      .values({ userId: owner.userId, delta: -1, reason: "upload", reportId });
    return true;
  });
}

/** The debit identifies the owner even after report deletion. */
export async function refundReportCredit(reportId: string) {
  await db.transaction(async (tx) => {
    const [debit] = await tx
      .select({ userId: creditsLedger.userId })
      .from(creditsLedger)
      .where(eq(creditsLedger.reportId, reportId))
      .limit(1);
    if (!debit) return;
    await lockUserCredits(tx, debit.userId);
    if (await isAccountDeleted(debit.userId, tx)) return;
    const [row] = await tx
      .select({ held: balance })
      .from(creditsLedger)
      .where(eq(creditsLedger.reportId, reportId));
    if ((row?.held ?? 0) >= 0) return;
    await tx
      .insert(creditsLedger)
      .values({ userId: debit.userId, delta: 1, reason: "refund", reportId });
  });
}

/** Ledger reads preserve free questions after report deletion, and payment refunds lack report IDs so cannot revoke them. */
export async function findQuestionCounts(userId: string, executor: Tx | typeof db = db) {
  const [ledger] = await executor
    .select({
      reads: sql<number>`(count(*) filter (where ${creditsLedger.reason} = 'upload') - count(*) filter (where ${creditsLedger.reason} = 'refund' and ${creditsLedger.reportId} is not null))::int`,
      packs: sql<number>`(count(*) filter (where ${creditsLedger.reason} = 'questions'))::int`,
    })
    .from(creditsLedger)
    .where(eq(creditsLedger.userId, userId));
  const [questions] = await executor
    .select({ charged: sql<number>`count(*)::int` })
    .from(assistantQuestions)
    .where(and(eq(assistantQuestions.userId, userId), eq(assistantQuestions.charged, true)));
  return {
    reads: ledger?.reads ?? 0,
    packs: ledger?.packs ?? 0,
    charged: questions?.charged ?? 0,
  };
}

export type CreditUsage = Awaited<ReturnType<typeof findCreditUsage>>;
export type QuestionCounts = Awaited<ReturnType<typeof findQuestionCounts>>;

export async function debitQuestionPack(
  userId: string,
  note: string,
  canDebit: (usage: CreditUsage) => boolean,
) {
  return db.transaction(async (tx) => {
    await lockActiveAccount(tx, userId);
    const usage = await findCreditUsage(userId, tx);
    if (!canDebit(usage)) return undefined;
    await tx.insert(creditsLedger).values({ userId, delta: -1, reason: "questions", note });
    return usage.balance - 1;
  });
}

export async function insertGrant(userId: string, delta: number, note: string) {
  await db.transaction(async (tx) => {
    await lockUserCredits(tx, userId);
    if (await isAccountDeleted(userId, tx)) {
      throw new Error("This account is deleted. No credits were added.");
    }
    await tx.insert(creditsLedger).values({ userId, delta, reason: "grant", note });
  });
}
