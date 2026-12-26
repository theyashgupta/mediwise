import { and, eq, gte, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { isAccountDeleted, lockUserCredits } from "../../db/deleted-accounts.js";
import { assistantQuestions, jobs, paymentOrders, profiles, reports } from "../../db/schema.js";

const monthStart = sql`date_trunc('month', now())`;

export async function listUserJobsLastDay(userId: string, excludeJobId: string | null = null) {
  return db
    .select({
      usage: jobs.usage,
      inputTokens: jobs.inputTokens,
      outputTokens: jobs.outputTokens,
    })
    .from(jobs)
    .where(
      and(
        eq(jobs.userId, userId),
        gte(jobs.updatedAt, sql`now() - interval '24 hours'`),
        sql`${jobs.id} is distinct from ${excludeJobId}`,
      ),
    );
}

/**
 * Jobs queued before MEDI-30 have no user ID, so use the report's owner.
 *
 * @remarks
 * ponytail: JS prices each job, so add a cost column past about 10,000 jobs a month.
 */
export async function listJobsThisMonth() {
  return db
    .select({
      userId: sql<string | null>`coalesce(${jobs.payload}->>'userId', ${profiles.ownerUserId})`,
      status: jobs.status,
      usage: jobs.usage,
      inputTokens: jobs.inputTokens,
      outputTokens: jobs.outputTokens,
    })
    .from(jobs)
    .leftJoin(reports, sql`${reports.id}::text = ${jobs.payload}->>'reportId'`)
    .leftJoin(profiles, eq(profiles.id, reports.profileId))
    .where(gte(jobs.updatedAt, monthStart));
}

/**
 * Cleared questions still count toward spend.
 *
 * @remarks
 * ponytail: JS prices each question without a `created_at` index, so add that index past about 100,000
 * questions a month.
 */
export async function listQuestionsThisMonth() {
  return db
    .select({ userId: assistantQuestions.userId, usage: assistantQuestions.usage })
    .from(assistantQuestions)
    .where(gte(assistantQuestions.createdAt, monthStart));
}

/** Gross revenue includes refunded orders. */
export async function findPurchasesThisMonth() {
  const [row] = await db
    .select({
      purchases: sql<number>`count(*)::int`,
      revenuePaise: sql<number>`coalesce(sum(${paymentOrders.amount}), 0)::int`,
    })
    .from(paymentOrders)
    .where(gte(paymentOrders.paidAt, monthStart));
  return { purchases: row?.purchases ?? 0, revenuePaise: row?.revenuePaise ?? 0 };
}

/** Parks a running job without counting the attempt. */
export async function parkJob(job: { id: string; attempts: number }) {
  const [parked] = await db
    .update(jobs)
    .set({
      status: "paused_budget",
      attempts: sql`greatest(${jobs.attempts} - 1, 0)`,
      updatedAt: sql`now()`,
    })
    .where(and(eq(jobs.id, job.id), eq(jobs.attempts, job.attempts), eq(jobs.status, "running")))
    .returning({ id: jobs.id });
  return Boolean(parked);
}

export async function resumeParkedJobs() {
  const resumed = await db
    .update(jobs)
    .set({ status: "queued", runAfter: sql`now()`, updatedAt: sql`now()` })
    .where(eq(jobs.status, "paused_budget"))
    .returning({ id: jobs.id });
  return resumed.length;
}

export async function insertLostUsage(
  ownerUserId: string | null,
  tokens: Pick<typeof jobs.$inferSelect, "usage" | "inputTokens" | "outputTokens">,
  translationOf?: string,
) {
  await db.transaction(async (tx) => {
    await lockUserCredits(tx, ownerUserId ?? "");
    const deleted = ownerUserId && (await isAccountDeleted(ownerUserId, tx));
    const userId = (!deleted && ownerUserId) || null;
    await tx.insert(jobs).values({
      kind: "lost_usage",
      status: "failed",
      userId,
      payload: { ...(userId && { userId, translationOf }) },
      ...tokens,
    });
  });
}
