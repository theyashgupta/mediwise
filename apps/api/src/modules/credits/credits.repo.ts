import { eq, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import {
  isAccountDeleted,
  lockActiveAccount,
  lockUserCredits,
  type Tx,
} from "../../db/deleted-accounts.js";
import {
  balance,
  type CreditUsage,
  findCreditUsage as readCreditUsage,
  findQuestionCounts as readQuestionCounts,
} from "../../db/fragments.js";
import { creditsLedger, profiles, reports } from "../../db/schema.js";

export { lockUserCredits, type Tx };

export async function findBalance(userId: string) {
  const [row] = await db
    .select({ balance })
    .from(creditsLedger)
    .where(eq(creditsLedger.userId, userId));
  return row?.balance ?? 0;
}

export function findCreditUsage(userId: string) {
  return db.transaction((tx) => readCreditUsage(userId, tx), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

export function findQuestionCounts(userId: string) {
  return readQuestionCounts(userId, db);
}

/** Stop deleted accounts without retry and reuse existing debits on retries or resumes. */
export async function debitReportCredit(
  reportId: string,
  isHeld: (held: number) => boolean,
  insufficientBalance: (balance: number) => boolean,
  skip: (status: string) => boolean,
) {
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
      .select({ status: reports.status })
      .from(reports)
      .where(eq(reports.id, reportId));
    if (!report) return "deleted" as const;
    if (skip(report.status)) return "skipped" as const;
    const [row] = await tx
      .select({
        balance,
        held: sql<number>`coalesce(sum(${creditsLedger.delta}) filter (where ${creditsLedger.reportId} = ${reportId}), 0)::int`,
      })
      .from(creditsLedger)
      .where(eq(creditsLedger.userId, owner.userId));
    if (isHeld(row?.held ?? 0)) return true;
    if (insufficientBalance(row?.balance ?? 0)) return false;
    await tx
      .insert(creditsLedger)
      .values({ userId: owner.userId, delta: -1, reason: "upload", reportId });
    return true;
  });
}

/** The debit identifies the owner even after report deletion. */
export async function refundReportCredit(reportId: string, skipRefund: (held: number) => boolean) {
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
    if (skipRefund(row?.held ?? 0)) return;
    await tx
      .insert(creditsLedger)
      .values({ userId: debit.userId, delta: 1, reason: "refund", reportId });
  });
}

export async function debitQuestionPack(
  userId: string,
  note: string,
  canDebit: (usage: CreditUsage) => boolean,
) {
  return db.transaction(async (tx) => {
    await lockActiveAccount(tx, userId);
    const usage = await readCreditUsage(userId, tx);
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
