import { and, asc, count, desc, eq, isNotNull, isNull, ne, not, or, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { lockActiveAccount } from "../../db/deleted-accounts.js";
import {
  closeReportJobs,
  doneReportsOf,
  expiredDraft,
  refundHeldCredits,
} from "../../db/fragments.js";
import {
  assistantQuestions,
  clearedQuestion,
  jobs,
  profiles,
  reportFiles,
  reportMarkers,
  reports,
  studies,
  studyMeasurements,
} from "../../db/schema.js";
import { type Cipher, cipherFor } from "../../db/user-keys.js";

const profileColumns = {
  id: profiles.id,
  name: profiles.name,
  relation: profiles.relation,
  dateOfBirth: profiles.dateOfBirth,
  dateOfBirthApproximate: profiles.dateOfBirthApproximate,
  sex: profiles.sex,
  ancestry: profiles.ancestry,
  isSelf: profiles.isSelf,
  permissionConfirmedAt: profiles.permissionConfirmedAt,
  guardianConfirmedAt: profiles.guardianConfirmedAt,
};

const valueCount = sql<number>`(
  (select count(*) from reports r
    where r.profile_id = ${profiles.id} and r.status = 'done' and r.note is not null)
  + (select count(*) from report_markers m join reports r on r.id = m.report_id
    where r.profile_id = ${profiles.id} and r.status = 'done')
  + (select count(*) from studies s join reports r on r.id = s.report_id
    where r.profile_id = ${profiles.id} and r.status = 'done')
  + (select count(*) from study_measurements sm join studies s on s.id = sm.study_id
    join reports r on r.id = s.report_id where r.profile_id = ${profiles.id} and r.status = 'done')
)`.mapWith(Number);

type ProfileRow = typeof profiles.$inferInsert;
export type ProfileValues = Omit<
  ProfileRow,
  "id" | "ownerUserId" | "isSelf" | "createdAt" | "yearReviewIntro"
>;

const openProfile =
  (cipher: Cipher) =>
  <T extends { name: string; dateOfBirth: string | null }>(row: T) => ({
    ...row,
    name: cipher.decrypt(row.name),
    dateOfBirth: cipher.decrypt(row.dateOfBirth),
  });

const sealProfile = <T extends Partial<ProfileValues>>(cipher: Cipher, input: T) => ({
  ...input,
  name: cipher.encrypt(input.name),
  dateOfBirth: cipher.encrypt(input.dateOfBirth),
});

/** Keep valueCount aligned with listExportRows and use plain table names to distinguish the inner reports query. */
export async function listProfilesByOwner(ownerUserId: string) {
  const [rows, cipher] = await Promise.all([
    db
      .select({ ...profileColumns, reportCount: count(reports.id), valueCount })
      .from(profiles)
      .leftJoin(reports, and(eq(reports.profileId, profiles.id), not(expiredDraft)))
      .where(eq(profiles.ownerUserId, ownerUserId))
      .groupBy(profiles.id)
      .orderBy(desc(profiles.isSelf), asc(profiles.createdAt)),
    cipherFor(ownerUserId),
  ]);
  return rows.map(openProfile(cipher));
}

export async function findProfileById(ownerUserId: string, id: string) {
  const [row] = await db
    .select(profileColumns)
    .from(profiles)
    .where(and(eq(profiles.id, id), eq(profiles.ownerUserId, ownerUserId)));
  return row && openProfile(await cipherFor(ownerUserId))(row);
}

export async function countProfilesByOwner(ownerUserId: string) {
  const [row] = await db
    .select({ total: count() })
    .from(profiles)
    .where(eq(profiles.ownerUserId, ownerUserId));
  return row?.total ?? 0;
}

export async function insertProfile(ownerUserId: string, input: ProfileValues) {
  const cipher = await cipherFor(ownerUserId);
  const [row] = await db.transaction(async (tx) => {
    await lockActiveAccount(tx, ownerUserId);
    return tx
      .insert(profiles)
      .values({ ...sealProfile(cipher, input), ownerUserId })
      .returning(profileColumns);
  });
  return row && openProfile(cipher)(row);
}

/** The partial self index makes concurrent first calls safe. */
export async function insertSelfProfileIfMissing(ownerUserId: string, name: string) {
  const [existing] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(eq(profiles.ownerUserId, ownerUserId), eq(profiles.isSelf, true)))
    .limit(1);
  if (existing) return;
  const cipher = await cipherFor(ownerUserId);
  await db.transaction(async (tx) => {
    await lockActiveAccount(tx, ownerUserId);
    await tx
      .insert(profiles)
      .values({
        ownerUserId,
        name: cipher.encrypt(name),
        relation: "self",
        ancestry: "unknown",
        isSelf: true,
      })
      .onConflictDoNothing();
  });
}

export async function updateProfile(
  ownerUserId: string,
  id: string,
  input: Partial<ProfileValues>,
) {
  const cipher = await cipherFor(ownerUserId);
  const [row] = await db
    .update(profiles)
    .set(sealProfile(cipher, input))
    .where(and(eq(profiles.id, id), eq(profiles.ownerUserId, ownerUserId)))
    .returning(profileColumns);
  return row && openProfile(cipher)(row);
}

/** Delete first so questions inserted while waiting also lose their profile and get wiped. */
export async function deleteProfile(ownerUserId: string, id: string) {
  await db.transaction(async (tx) => {
    await lockActiveAccount(tx, ownerUserId);
    const owned = and(eq(profiles.id, id), eq(profiles.ownerUserId, ownerUserId));
    const [profile] = await tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(owned)
      .for("update");
    if (!profile) return;
    const unfinished = await tx
      .select({ id: reports.id })
      .from(reports)
      .where(
        and(
          eq(reports.profileId, id),
          ne(reports.status, "done"),
          or(
            ne(reports.status, "processing"),
            sql`(
              select ${jobs.status} from ${jobs}
              where ${jobs.userId} = ${ownerUserId}
                and ${jobs.kind} = 'process_report'
                and ${jobs.payload}->>'reportId' = ${reports.id}::text
              order by ${jobs.createdAt} desc, ${jobs.id} desc
              limit 1
            ) in ('queued', 'paused_budget', 'failed')`,
          ),
        ),
      )
      .for("update");
    const done = await tx
      .select({ id: reports.id })
      .from(reports)
      .where(and(eq(reports.profileId, id), eq(reports.status, "done")));
    await closeReportJobs(
      tx,
      done.map((report) => report.id),
    );
    await tx.delete(profiles).where(owned);
    await refundHeldCredits(
      tx,
      ownerUserId,
      unfinished.map((report) => report.id),
    );
    await tx
      .update(assistantQuestions)
      .set(clearedQuestion)
      .where(
        and(
          eq(assistantQuestions.userId, ownerUserId),
          isNull(assistantQuestions.profileId),
          isNull(assistantQuestions.clearedAt),
        ),
      );
  });
}

const reportDate = sql<string>`coalesce(${reports.collectedAt}, ${reports.createdAt}::date)::text`;
const exportReportColumns = {
  reportId: reports.id,
  reportDate,
  collectedAt: reports.collectedAt,
  title: reports.title,
};

export async function listExportRows(ownerUserId: string, profileId: string) {
  const [noteRows, markerRows, studyRows, measurementRows, cipher] = await Promise.all([
    db
      .select({ ...exportReportColumns, labName: reports.labName, note: reports.note })
      .from(reports)
      .innerJoin(profiles, eq(profiles.id, reports.profileId))
      .where(and(doneReportsOf(ownerUserId, profileId), isNotNull(reports.note)))
      .orderBy(reportDate, asc(reports.createdAt)),
    db
      .select({
        ...exportReportColumns,
        markerKey: reportMarkers.markerKey,
        rawName: reportMarkers.rawName,
        value: reportMarkers.value,
        valueText: reportMarkers.valueText,
        unit: reportMarkers.unit,
        status: reportMarkers.status,
        labRangeLow: reportMarkers.labRangeLow,
        labRangeHigh: reportMarkers.labRangeHigh,
        calibratedLow: reportMarkers.calibratedLow,
        calibratedHigh: reportMarkers.calibratedHigh,
        labName: sql<
          string | null
        >`case when ${reportMarkers.reportFileId} is null then ${reports.labName} else ${reportFiles.labName} end`,
      })
      .from(reportMarkers)
      .innerJoin(reports, eq(reports.id, reportMarkers.reportId))
      .leftJoin(reportFiles, eq(reportFiles.id, reportMarkers.reportFileId))
      .innerJoin(profiles, eq(profiles.id, reports.profileId))
      .where(doneReportsOf(ownerUserId, profileId))
      .orderBy(reportDate, asc(reports.createdAt), asc(reportMarkers.rawName)),
    db
      .select({
        ...exportReportColumns,
        kind: studies.kind,
        bodyRegion: studies.bodyRegion,
        impressionText: studies.impressionText,
        resultText: studies.resultText,
        findingsText: studies.findingsText,
        labName: reportFiles.labName,
      })
      .from(studies)
      .innerJoin(reports, eq(reports.id, studies.reportId))
      .innerJoin(reportFiles, eq(reportFiles.id, studies.reportFileId))
      .innerJoin(profiles, eq(profiles.id, reports.profileId))
      .where(doneReportsOf(ownerUserId, profileId))
      .orderBy(reportDate, asc(reports.createdAt), asc(studies.pageIndex)),
    db
      .select({
        ...exportReportColumns,
        key: studyMeasurements.key,
        value: studyMeasurements.value,
        valueText: studyMeasurements.valueText,
        unit: studyMeasurements.unit,
        status: studyMeasurements.status,
        printedRange: studyMeasurements.printedRange,
        labName: reportFiles.labName,
      })
      .from(studyMeasurements)
      .innerJoin(studies, eq(studies.id, studyMeasurements.studyId))
      .innerJoin(reportFiles, eq(reportFiles.id, studies.reportFileId))
      .innerJoin(reports, eq(reports.id, studies.reportId))
      .innerJoin(profiles, eq(profiles.id, reports.profileId))
      .where(doneReportsOf(ownerUserId, profileId))
      .orderBy(reportDate, asc(reports.createdAt), asc(studies.pageIndex)),
    cipherFor(ownerUserId),
  ]);
  const open = <T extends { title: string | null }>(row: T) => ({
    ...row,
    title: cipher.decrypt(row.title),
  });
  return {
    noteRows: noteRows.map((row) => ({ ...open(row), note: cipher.decrypt(row.note) })),
    markerRows: markerRows.map(open),
    studyRows: studyRows.map(open),
    measurementRows: measurementRows.map(open),
  };
}
