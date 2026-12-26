import { type Column, type SQL, and, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { lockActiveAccount, type Tx } from "../../db/deleted-accounts.js";
import { prepareReportStatus, refundHeldCredits } from "../../db/fragments.js";
import {
  assistantQuestions,
  creditReason,
  creditsLedger,
  jobs,
  paymentOrders,
  profiles,
  reports,
} from "../../db/schema.js";
import { cipherFor } from "../../db/user-keys.js";

export type LedgerFilter = { from?: Date; to?: Date; userId?: string };
type Reason = (typeof creditReason.enumValues)[number];

const unfinished = inArray(jobs.status, ["queued", "running", "paused_budget"]);

const fromReport = sql<boolean>`${creditsLedger.reportId} is not null`;

const purchaseOrder = and(
  eq(paymentOrders.id, creditsLedger.paymentOrderId),
  eq(creditsLedger.reason, "purchase"),
);

const profileCount = (userId: Column) =>
  sql<number>`(select count(*)::int from ${profiles} where ${profiles.ownerUserId} = ${userId})`;

const within = (createdAt: Column, userId: Column, filter: LedgerFilter) =>
  and(
    filter.from && gte(createdAt, filter.from),
    filter.to && lt(createdAt, filter.to),
    filter.userId === undefined ? undefined : eq(userId, filter.userId),
  );

/** Budget pauses still count as queued work. */
export async function findQueue() {
  const [row] = await db
    .select({
      depth: sql<number>`count(*)::int`,
      oldestAt: sql<string | null>`min(${jobs.createdAt})`,
    })
    .from(jobs)
    .where(unfinished);
  return { depth: row?.depth ?? 0, oldestAt: row?.oldestAt ? new Date(row.oldestAt) : null };
}

export async function listAbandonedReportIds(
  executor: Pick<Tx, "select" | "selectDistinctOn"> = db,
  filter?: SQL,
) {
  const latest = executor
    .selectDistinctOn([reports.id], { id: reports.id, status: jobs.status })
    .from(reports)
    .innerJoin(jobs, sql`${jobs.payload}->>'reportId' = ${reports.id}::text`)
    .where(
      and(
        filter,
        eq(jobs.kind, "process_report"),
        inArray(reports.status, ["queued", "processing", "paused"]),
      ),
    )
    .orderBy(reports.id, desc(jobs.createdAt), desc(jobs.id))
    .as("latest");
  const rows = await executor
    .select({ id: latest.id })
    .from(latest)
    .where(eq(latest.status, "failed"))
    .orderBy(latest.id);
  return rows.map(({ id }) => id);
}

/** Omit titles, labs and profile names to keep patient identities off the admin page. */
export async function listFailedReports(limit: number) {
  const lastJobError = db
    .select({ error: jobs.error })
    .from(jobs)
    .where(and(sql`${jobs.payload}->>'reportId' = ${reports.id}::text`, eq(jobs.status, "failed")))
    .orderBy(desc(jobs.updatedAt))
    .limit(1);
  const rows = await db
    .select({
      id: reports.id,
      createdAt: reports.createdAt,
      reportError: reports.error,
      jobError: sql<string | null>`(${lastJobError})`,
      ownerUserId: profiles.ownerUserId,
    })
    .from(reports)
    .innerJoin(profiles, eq(profiles.id, reports.profileId))
    .where(eq(reports.status, "failed"))
    .orderBy(desc(reports.createdAt))
    .limit(limit);
  return Promise.all(
    rows.map(async ({ ownerUserId, ...row }) => ({
      ...row,
      reportError: (await cipherFor(ownerUserId)).decrypt(row.reportError),
    })),
  );
}

export async function listLedgerEvents(filter: LedgerFilter, reasons: Reason[], limit: number) {
  return db
    .select({
      id: creditsLedger.id,
      createdAt: creditsLedger.createdAt,
      userId: creditsLedger.userId,
      reason: creditsLedger.reason,
      fromReport,
      delta: creditsLedger.delta,
      amountPaise: paymentOrders.amount,
      profiles: profileCount(creditsLedger.userId),
    })
    .from(creditsLedger)
    .leftJoin(paymentOrders, purchaseOrder)
    .where(
      and(
        inArray(creditsLedger.reason, reasons),
        within(creditsLedger.createdAt, creditsLedger.userId, filter),
      ),
    )
    .orderBy(desc(creditsLedger.createdAt))
    .limit(limit);
}

export async function sumLedger(filter: LedgerFilter) {
  return db
    .select({
      reason: creditsLedger.reason,
      fromReport,
      events: sql<number>`count(*)::int`,
      credits: sql<number>`sum(${creditsLedger.delta})::int`,
      amountPaise: sql<number>`coalesce(sum(${paymentOrders.amount}), 0)::int`,
    })
    .from(creditsLedger)
    .leftJoin(paymentOrders, purchaseOrder)
    .where(within(creditsLedger.createdAt, creditsLedger.userId, filter))
    .groupBy(creditsLedger.reason, fromReport);
}

/** Keep questions and answers out of admin results. */
export async function listChargedQuestions(filter: LedgerFilter, limit: number) {
  return db
    .select({
      id: assistantQuestions.id,
      createdAt: assistantQuestions.createdAt,
      userId: assistantQuestions.userId,
      profiles: profileCount(assistantQuestions.userId),
    })
    .from(assistantQuestions)
    .where(
      and(
        eq(assistantQuestions.charged, true),
        within(assistantQuestions.createdAt, assistantQuestions.userId, filter),
      ),
    )
    .orderBy(desc(assistantQuestions.createdAt))
    .limit(limit);
}

export async function countChargedQuestions(filter: LedgerFilter) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(assistantQuestions)
    .where(
      and(
        eq(assistantQuestions.charged, true),
        within(assistantQuestions.createdAt, assistantQuestions.userId, filter),
      ),
    );
  return row?.count ?? 0;
}

export async function findReportOwner(id: string) {
  const [row] = await db
    .select({ ownerUserId: profiles.ownerUserId })
    .from(reports)
    .innerJoin(profiles, eq(profiles.id, reports.profileId))
    .where(eq(reports.id, id));
  return row?.ownerUserId;
}

export async function releaseHeldCredit(id: string, message: string) {
  const owner = await findReportOwner(id);
  if (!owner) return false;
  const status = await prepareReportStatus(cipherFor(owner), id, "failed", message);
  const released = await db.transaction(async (tx) => {
    await lockActiveAccount(tx, owner);
    const abandoned = await listAbandonedReportIds(tx, eq(reports.id, id));
    if (abandoned.length === 0) return false;
    await refundHeldCredits(tx, owner, abandoned);
    await status.write(tx);
    return true;
  });
  status.rethrowAfterCommit();
  return released;
}
