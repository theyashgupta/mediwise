import { and, eq, inArray, isNotNull, isNull, not, type SQL, sql } from "drizzle-orm";
import { lockActiveAccount, type Tx } from "./deleted-accounts.js";
import {
  assistantQuestions,
  creditsLedger,
  jobs,
  profiles,
  reportFiles,
  reportMarkers,
  reports,
} from "./schema.js";
import type { Cipher } from "./user-keys.js";

export const reportColumns = {
  id: reports.id,
  profileId: reports.profileId,
  status: reports.status,
  error: reports.error,
  labName: reports.labName,
  title: reports.title,
  titleEdited: reports.titleEdited,
  collectedAt: reports.collectedAt,
  reportedAt: reports.reportedAt,
  dateAmbiguous: reports.dateAmbiguous,
  score: reports.score,
  tier: reports.tier,
  coverage: reports.coverage,
  verdict: reports.verdict,
  note: reports.note,
  markerCount: sql<number>`(select (count(distinct ${reportMarkers}.${sql.identifier("marker_key")}) + count(*) filter (where ${reportMarkers}.${sql.identifier("marker_key")} is null))::int from ${reportMarkers} where ${reportMarkers}.${sql.identifier("report_id")} = ${reports}.${sql.identifier("id")})`,
  createdAt: reports.createdAt,
};

export const openReport =
  (cipher: Cipher) =>
  <
    T extends {
      title: string | null;
      note?: string | null;
      error?: string | null;
      fileNames?: string[];
    },
  >(
    row: T,
  ) => ({
    ...row,
    title: cipher.decrypt(row.title),
    ...(row.note !== undefined && { note: cipher.decrypt(row.note) }),
    ...(row.error !== undefined && { error: cipher.decrypt(row.error) }),
    ...(row.fileNames && { fileNames: row.fileNames.map(cipher.decrypt) }),
  });

export const markerLabName = sql<
  string | null
>`case when ${reportMarkers.reportFileId} is null then ${reports.labName} else ${reportFiles.labName} end`;

export const reportFileNames = sql<
  string[]
>`coalesce((select array_agg(${reportFiles}.${sql.identifier("name")} order by ${reportFiles}.${sql.identifier("page_index")}) from ${reportFiles} where ${reportFiles}.${sql.identifier("report_id")} = ${reports}.${sql.identifier("id")} and ${reportFiles}.${sql.identifier("name")} is not null and ${reportFiles}.${sql.identifier("skip_reason")} is null), '{}')`;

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

export async function prepareReportStatus(
  key: Promise<Cipher>,
  id: string,
  status: "processing" | "paused" | "failed",
  message: string | null,
) {
  const encrypt = await key.then(
    (cipher) => () => cipher.encrypt(message),
    (cause: unknown) => () => {
      throw cause;
    },
  );
  let failure: { cause: unknown } | undefined;
  return {
    async write(tx: Tx) {
      try {
        const error = encrypt();
        await tx.transaction(async (savepoint) => {
          await savepoint.update(reports).set({ status, error }).where(eq(reports.id, id));
        });
      } catch (cause) {
        failure = { cause };
      }
    },
    rethrowAfterCommit() {
      if (!failure) return;
      throw failure.cause;
    },
  };
}

const unfinishedJob = inArray(jobs.status, ["queued", "running", "paused_budget"]);

/** Preserve completed and failed jobs because both count toward monthly spend. */
export const unfinishedJobsOf = (reportIds: string[]) =>
  and(inArray(sql`${jobs.payload}->>'reportId'`, reportIds), unfinishedJob);

/** Replace job IDs to invalidate late claims while keeping recorded spend in its original month. */
export async function retireJobs(tx: Tx, match: SQL | undefined, userId: string | null) {
  if (!match) return;
  const unused = and(isNull(jobs.usage), isNull(jobs.inputTokens), isNull(jobs.outputTokens));
  await tx.delete(jobs).where(and(match, unused));
  await tx
    .update(jobs)
    .set({ usage: sql`${jobs.usage} #- '{translate,rejections}'` })
    .where(and(match, isNotNull(sql`${jobs.usage} #> '{translate,rejections}'`)));
  const retired = await tx
    .update(jobs)
    .set({
      id: sql`default`,
      userId,
      payload: sql`jsonb_strip_nulls(jsonb_build_object('userId', ${userId}::text))`,
      error: null,
    })
    .where(match)
    .returning({ id: jobs.id });
  const ids = retired.map(({ id }) => id);
  await tx
    .update(jobs)
    .set({ status: "failed" })
    .where(and(inArray(jobs.id, ids), unfinishedJob));
}

export async function closeReportJobs(tx: Tx, reportIds: string[]) {
  await tx.update(jobs).set({ status: "done", error: null }).where(unfinishedJobsOf(reportIds));
}

export async function refundHeldCredits(tx: Tx, ownerUserId: string, unfinished: string[]) {
  if (unfinished.length === 0) return;
  await lockActiveAccount(tx, ownerUserId);
  const charged = await tx
    .select({ reportId: creditsLedger.reportId })
    .from(creditsLedger)
    .where(and(eq(creditsLedger.userId, ownerUserId), inArray(creditsLedger.reportId, unfinished)))
    .groupBy(creditsLedger.reportId)
    .having(sql`sum(${creditsLedger.delta}) < 0`);
  if (charged.length > 0) {
    await tx.insert(creditsLedger).values(
      charged.map(({ reportId }) => ({
        userId: ownerUserId,
        reportId,
        delta: 1,
        reason: "refund" as const,
      })),
    );
  }
}

export const expiredDraft = sql<boolean>`(
  ${reports.status} = 'draft' and ${reports.createdAt} < statement_timestamp() - interval '1 hour'
)`;

/** Only reports without a held debit reserve credit. Draft age uses the statement clock after the lock wait. */
export async function findCreditUsage(userId: string, tx: Pick<Tx, "select">) {
  const recentUpload = sql`${creditsLedger.reason} = 'upload' and ${creditsLedger.createdAt} > now() - interval '1 day'`;
  const [ledger] = await tx
    .select({
      balance,
      uploadedToday: sql<number>`(count(distinct ${creditsLedger.reportId}) filter (where ${recentUpload}))::int`,
    })
    .from(creditsLedger)
    .where(eq(creditsLedger.userId, userId));
  const [waiting] = await tx
    .select({
      count: sql<number>`count(*)::int`,
      uploadedToday: sql<number>`(count(*) filter (where exists (
        select 1 from ${creditsLedger}
        where ${creditsLedger}.${sql.identifier("report_id")} = ${reports}.${sql.identifier("id")}
          and ${creditsLedger.userId} = ${userId}
          and ${recentUpload}
      )))::int`,
    })
    .from(reports)
    .innerJoin(profiles, eq(profiles.id, reports.profileId))
    .where(
      and(
        eq(profiles.ownerUserId, userId),
        inArray(reports.status, ["draft", "queued", "paused"]),
        not(expiredDraft),
        sql`not exists (
          select 1 from ${creditsLedger}
          where ${creditsLedger}.${sql.identifier("report_id")} = ${reports}.${sql.identifier("id")}
          having sum(${creditsLedger}.${sql.identifier("delta")}) < 0
        )`,
      ),
    );
  return {
    balance: ledger?.balance ?? 0,
    readsToday: (ledger?.uploadedToday ?? 0) - (waiting?.uploadedToday ?? 0),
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
