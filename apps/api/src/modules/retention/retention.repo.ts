import {
  and,
  eq,
  exists,
  gte,
  inArray,
  isNotNull,
  lt,
  not,
  notExists,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { lockUserCredits } from "../../db/deleted-accounts.js";
import { db } from "../../db/client.js";
import {
  assistantQuestions,
  deletionLog,
  jobs,
  profiles,
  reports,
  reportMarkers,
  studies,
} from "../../db/schema.js";

/** Keep current-month jobs because their tokens still count toward the spend cap. */
export async function deleteFinishedJobs(before: Date) {
  const rows = await db
    .delete(jobs)
    .where(
      and(
        inArray(jobs.status, ["done", "failed"]),
        lt(jobs.updatedAt, before),
        lt(jobs.updatedAt, sql`date_trunc('month', now())`),
      ),
    )
    .returning({ id: jobs.id });
  return rows.length;
}

/** Preserve updated_at when clearing errors so spend stays in the correct month. */
export async function blankJobErrors(before: Date) {
  const rows = await db
    .update(jobs)
    .set({ error: null })
    .where(and(isNotNull(jobs.error), lt(jobs.updatedAt, before)))
    .returning({ id: jobs.id });
  return rows.length;
}

/** Live accounts still need cleared charged rows for quota accounting. */
export async function deleteClearedQuestions(before: Date) {
  const rows = await db
    .delete(assistantQuestions)
    .where(
      and(
        lt(assistantQuestions.clearedAt, before),
        or(
          eq(assistantQuestions.charged, false),
          not(
            exists(
              db
                .select({ id: profiles.id })
                .from(profiles)
                .where(eq(profiles.ownerUserId, assistantQuestions.userId)),
            ),
          ),
        ),
      ),
    )
    .returning({ id: assistantQuestions.id });
  return rows.length;
}

export async function deleteDeletionLogRows(before: Date) {
  const rows = await db
    .delete(deletionLog)
    .where(lt(deletionLog.deletedAt, before))
    .returning({ id: deletionLog.id });
  return rows.length;
}

async function deleteReportsByOwner(predicate: SQL) {
  const owners = await db
    .selectDistinct({ owner: profiles.ownerUserId })
    .from(reports)
    .innerJoin(profiles, eq(profiles.id, reports.profileId))
    .where(predicate);
  let count = 0;
  for (const { owner } of owners) {
    count += await db.transaction(async (tx) => {
      await lockUserCredits(tx, owner);
      const owned = tx
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.ownerUserId, owner));
      const deleted = await tx
        .delete(reports)
        .where(and(inArray(reports.profileId, owned), predicate));
      return deleted.count;
    });
  }
  return count;
}

export async function deleteOldDrafts(before: Date) {
  return deleteReportsByOwner(and(eq(reports.status, "draft"), lt(reports.createdAt, before))!);
}

export async function deleteEmptyFailures(before: Date) {
  return deleteReportsByOwner(
    and(
      eq(reports.status, "failed"),
      lt(reports.createdAt, before),
      notExists(
        db
          .select({ id: jobs.id })
          .from(jobs)
          .where(
            and(
              sql`${jobs.payload}->>'reportId' = ${reports.id}::text`,
              gte(jobs.updatedAt, before),
            ),
          ),
      ),
      notExists(
        db
          .select({ id: reportMarkers.id })
          .from(reportMarkers)
          .where(eq(reportMarkers.reportId, reports.id)),
      ),
      notExists(
        db.select({ id: studies.id }).from(studies).where(eq(studies.reportId, reports.id)),
      ),
    )!,
  );
}
