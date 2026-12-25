import { and, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "./deleted-accounts.js";
import { assistantQuestions, creditsLedger, profiles, reports } from "./schema.js";

export const visitDate = sql<string>`coalesce(${reports.collectedAt}, ${reports.createdAt}::date)::text`;

export const doneReportsOf = (ownerUserId: string, profileId: string) =>
  and(
    eq(profiles.ownerUserId, ownerUserId),
    eq(reports.profileId, profileId),
    eq(reports.status, "done"),
  );

export const isSelfOf = (ownerUserId: string) =>
  and(eq(profiles.ownerUserId, ownerUserId), eq(profiles.isSelf, true));

export const balance = sql<number>`coalesce(sum(${creditsLedger.delta}), 0)::int`;

/** Drafts, queued and paused reports claim balance until the job debits at startup. */
export async function findCreditUsage(userId: string, tx: Pick<Tx, "select">) {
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

/** Ledger reads preserve free questions after report deletion, and payment refunds lack report IDs so cannot revoke them. */
export async function findQuestionCounts(userId: string, executor: Pick<Tx, "select">) {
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
