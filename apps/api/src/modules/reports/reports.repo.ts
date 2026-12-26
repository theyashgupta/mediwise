import type { Narrative, ReportStatus } from "@mediwise/shared";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  not,
  notInArray,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "../../db/client.js";
import {
  isAccountDeleted,
  lockActiveAccount,
  lockUserCredits,
  type Tx,
} from "../../db/deleted-accounts.js";
import {
  balance,
  closeReportJobs,
  expiredDraft,
  findCreditUsage,
  markerLabName,
  openReport,
  prepareReportStatus,
  refundHeldCredits,
  reportColumns,
  reportFileNames,
  retireJobs,
  unfinishedJobsOf,
} from "../../db/fragments.js";
import {
  creditsLedger,
  findings,
  followUps,
  type ReportTranslations,
  jobs,
  markerAliasSuggestions,
  profiles,
  readUsage,
  reportFiles,
  reportMarkers,
  reports,
  studies,
  studyMeasurements,
} from "../../db/schema.js";
import { cipherFor, cipherForReport } from "../../db/user-keys.js";
import type { StepUsage } from "../extraction/index.js";

const ownedBy = (ownerUserId: string) =>
  inArray(
    reports.profileId,
    db.select({ id: profiles.id }).from(profiles).where(eq(profiles.ownerUserId, ownerUserId)),
  );

export async function findReportById(ownerUserId: string, id: string) {
  const [row] = await db
    .select({ ...reportColumns, expiredDraft })
    .from(reports)
    .where(and(eq(reports.id, id), ownedBy(ownerUserId)));
  return row && openReport(await cipherFor(ownerUserId))(row);
}

export async function updateReportNote(ownerUserId: string, id: string, note: string | null) {
  const cipher = await cipherFor(ownerUserId);
  const [row] = await db
    .update(reports)
    .set({ note: cipher.encrypt(note) })
    .where(and(eq(reports.id, id), ownedBy(ownerUserId)))
    .returning({ note: reports.note });
  return row && { note: cipher.decrypt(row.note) };
}

export async function updateReportTitle(
  ownerUserId: string,
  id: string,
  title: string,
  titleEdited: boolean,
) {
  const cipher = await cipherFor(ownerUserId);
  const [row] = await db
    .update(reports)
    .set({ title: cipher.encrypt(title), titleEdited })
    .where(and(eq(reports.id, id), ownedBy(ownerUserId)))
    .returning({ title: reports.title, titleEdited: reports.titleEdited });
  return row && { ...row, title: cipher.decrypt(row.title) };
}

/** Cross-owner backfills require an unscoped query, so the service must check ownership first. */
export async function findTitleFacts(id: string) {
  const [report] = await db
    .select({ collectedAt: reports.collectedAt, createdAt: reports.createdAt })
    .from(reports)
    .where(eq(reports.id, id));
  if (!report) return undefined;
  const [markerRows, studyRows] = await Promise.all([
    db
      .select({ markerKey: reportMarkers.markerKey })
      .from(reportMarkers)
      .where(eq(reportMarkers.reportId, id)),
    db
      .select({ kind: studies.kind, performedAt: studies.performedAt })
      .from(studies)
      .where(eq(studies.reportId, id)),
  ]);
  return { ...report, markerKeys: markerRows.map((row) => row.markerKey), studies: studyRows };
}

export async function listRuleTitledReportIds() {
  const rows = await db
    .select({ id: reports.id })
    .from(reports)
    .where(and(eq(reports.status, "done"), eq(reports.titleEdited, false)));
  return rows.map((row) => row.id);
}

/** Stores the rule title of a report, unless the user wrote one in between. */
export async function saveRuleTitle(id: string, title: string) {
  const cipher = await cipherForReport(id);
  if (!cipher) return;
  await db
    .update(reports)
    .set({ title: cipher.encrypt(title) })
    .where(and(eq(reports.id, id), eq(reports.titleEdited, false)));
}

export async function listReportFiles(reportId: string) {
  const query = db
    .select({
      id: reportFiles.id,
      storagePath: reportFiles.storagePath,
      size: reportFiles.size,
      name: reportFiles.name,
      pageClasses: reportFiles.pageClasses,
      skipReason: reportFiles.skipReason,
    })
    .from(reportFiles)
    .where(eq(reportFiles.reportId, reportId))
    .orderBy(reportFiles.pageIndex);
  const [rows, cipher] = await Promise.all([query, cipherForReport(reportId)]);
  return cipher ? rows.map((row) => ({ ...row, name: cipher.decrypt(row.name) })) : [];
}

/** Join reports and left join files so markers predating file IDs fall back to the report lab. */
export async function listReportMarkers(reportId: string) {
  return db
    .select({
      markerKey: reportMarkers.markerKey,
      rawName: reportMarkers.rawName,
      value: reportMarkers.value,
      valueText: reportMarkers.valueText,
      unit: reportMarkers.unit,
      printedValue: reportMarkers.printedValue,
      printedUnit: reportMarkers.printedUnit,
      labRangeLow: reportMarkers.labRangeLow,
      labRangeHigh: reportMarkers.labRangeHigh,
      status: reportMarkers.status,
      calibratedLow: reportMarkers.calibratedLow,
      calibratedHigh: reportMarkers.calibratedHigh,
      derived: reportMarkers.derived,
      labName: markerLabName,
    })
    .from(reportMarkers)
    .innerJoin(reports, eq(reports.id, reportMarkers.reportId))
    .leftJoin(reportFiles, eq(reportFiles.id, reportMarkers.reportFileId))
    .where(eq(reportMarkers.reportId, reportId));
}

export async function listStudies(reportId: string) {
  const film = alias(reportFiles, "film");
  const rows = await db
    .select({
      id: studies.id,
      kind: studies.kind,
      bodyRegion: studies.bodyRegion,
      findingsText: studies.findingsText,
      impressionText: studies.impressionText,
      familyHistory: studies.familyHistory,
      specimen: studies.specimen,
      adequacy: studies.adequacy,
      result: studies.resultText,
      performedAt: studies.performedAt,
      signedBy: studies.signedBy,
      pageIndex: studies.pageIndex,
      fileName: reportFiles.name,
      labName: reportFiles.labName,
      filmFileId: studies.filmFileId,
      filmName: film.name,
    })
    .from(studies)
    .innerJoin(reportFiles, eq(reportFiles.id, studies.reportFileId))
    .leftJoin(film, eq(film.id, studies.filmFileId))
    .where(eq(studies.reportId, reportId))
    .orderBy(reportFiles.pageIndex, studies.pageIndex);
  if (rows.length === 0) return [];
  const cipher = await cipherForReport(reportId);
  if (!cipher) return [];
  const measurements = await db
    .select({
      studyId: studyMeasurements.studyId,
      key: studyMeasurements.key,
      value: studyMeasurements.value,
      valueText: studyMeasurements.valueText,
      unit: studyMeasurements.unit,
      printedRange: studyMeasurements.printedRange,
      status: studyMeasurements.status,
    })
    .from(studyMeasurements)
    .where(
      inArray(
        studyMeasurements.studyId,
        rows.map((row) => row.id),
      ),
    );
  return rows.map((row) => ({
    ...row,
    fileName: cipher.decrypt(row.fileName),
    filmName: cipher.decrypt(row.filmName),
    measurements: measurements.filter((measurement) => measurement.studyId === row.id),
  }));
}

export async function findReportInsights(reportId: string) {
  const [[row], cipher] = await Promise.all([
    db
      .select({
        patterns: reports.patterns,
        doctorQuestions: reports.doctorQuestions,
        narrative: reports.narrative,
        translations: reports.translations,
      })
      .from(reports)
      .where(eq(reports.id, reportId)),
    cipherForReport(reportId),
  ]);
  return (
    row &&
    cipher && {
      patterns: row.patterns,
      doctorQuestions: cipher.decryptJson<string[]>(row.doctorQuestions),
      narrative: cipher.decryptJson<Narrative>(row.narrative),
      translations: cipher.decryptJson<ReportTranslations>(row.translations),
    }
  );
}

export async function findReportProfile(ownerUserId: string, reportId: string) {
  const [row] = await db
    .select({ id: profiles.id, sex: profiles.sex, ancestry: profiles.ancestry })
    .from(reports)
    .innerJoin(profiles, eq(profiles.id, reports.profileId))
    .where(and(eq(reports.id, reportId), eq(profiles.ownerUserId, ownerUserId)));
  return row;
}

/** Use upload dates for undated reports to match the displayed history. */
export async function listMarkerHistory(ownerUserId: string, profileId: string, markerKey: string) {
  return db
    .select({
      reportId: reports.id,
      collectedAt: reports.collectedAt,
      createdAt: reports.createdAt,
      value: reportMarkers.value,
      unit: reportMarkers.unit,
      status: reportMarkers.status,
    })
    .from(reportMarkers)
    .innerJoin(reports, eq(reports.id, reportMarkers.reportId))
    .where(
      and(
        ownedBy(ownerUserId),
        eq(reports.profileId, profileId),
        eq(reports.status, "done"),
        eq(reportMarkers.markerKey, markerKey),
        isNotNull(reportMarkers.value),
      ),
    )
    .orderBy(
      sql`coalesce(${reports.collectedAt}, ${reports.createdAt}::date)`,
      asc(reports.createdAt),
    );
}

export async function listFollowUps(reportId: string) {
  return db
    .select({
      kind: followUps.kind,
      markerKey: followUps.markerKey,
      title: followUps.title,
      why: followUps.why,
      nextAction: followUps.nextAction,
      rank: followUps.rank,
    })
    .from(followUps)
    .where(eq(followUps.reportId, reportId))
    .orderBy(followUps.rank);
}

/**
 * Only trusted worker job IDs may bypass owner scoping.
 *
 * @remarks
 * Null stops deleted accounts before key access while undefined means a missing report.
 */
export async function findReportForProcessing(id: string) {
  const [report] = await db
    .select({
      id: reports.id,
      profileId: reports.profileId,
      ownerUserId: profiles.ownerUserId,
      createdAt: reports.createdAt,
      dateOfBirth: profiles.dateOfBirth,
      sex: profiles.sex,
      ancestry: profiles.ancestry,
    })
    .from(reports)
    .innerJoin(profiles, eq(profiles.id, reports.profileId))
    .where(eq(reports.id, id));
  if (!report) return undefined;
  if (await isAccountDeleted(report.ownerUserId)) return null;
  const cipher = await cipherFor(report.ownerUserId);
  const files = await db
    .select({
      id: reportFiles.id,
      storagePath: reportFiles.storagePath,
      mime: reportFiles.mime,
      sha256: reportFiles.sha256,
      pageClasses: reportFiles.pageClasses,
      skipReason: reportFiles.skipReason,
    })
    .from(reportFiles)
    .where(eq(reportFiles.reportId, id))
    .orderBy(reportFiles.pageIndex);
  return { ...report, dateOfBirth: cipher.decrypt(report.dateOfBirth), files };
}

/** Exclude failed reports so users can upload those files again. */
export async function listProfileFileHashes(profileId: string, exceptReportId: string) {
  const rows = await db
    .select({ sha256: reportFiles.sha256 })
    .from(reportFiles)
    .innerJoin(reports, eq(reports.id, reportFiles.reportId))
    .where(
      and(
        eq(reports.profileId, profileId),
        ne(reports.id, exceptReportId),
        notInArray(reports.status, ["draft", "failed"]),
        isNotNull(reportFiles.sha256),
      ),
    );
  return rows.flatMap((row) => (row.sha256 ? [row.sha256] : []));
}

export async function updateReportFile(
  id: string,
  file: Pick<typeof reportFiles.$inferInsert, "sha256" | "pageClasses" | "skipReason">,
) {
  const updated = await db.update(reportFiles).set(file).where(eq(reportFiles.id, id));
  return updated.count > 0;
}

export async function findReportStatus(id: string) {
  const [row] = await db.select({ status: reports.status }).from(reports).where(eq(reports.id, id));
  return row?.status;
}

async function readJobState(tx: Tx, reportId: string) {
  const [state] = await tx
    .select({
      latest: jobs.status,
      hasUnfinished: sql<boolean>`bool_or(${unfinishedJobsOf([reportId])}) over ()`,
    })
    .from(jobs)
    .where(and(eq(jobs.kind, "process_report"), sql`${jobs.payload}->>'reportId' = ${reportId}`))
    .orderBy(desc(jobs.createdAt), desc(jobs.id))
    .limit(1);
  return state;
}

type JobClaim = { id: string; attempts: number };

async function lockJobClaim(tx: Tx, claim?: JobClaim) {
  if (!claim) return true;
  const [job] = await tx
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.id, claim.id),
        eq(jobs.attempts, claim.attempts),
        inArray(jobs.status, ["running", "failed"]),
      ),
    )
    .for("update");
  return Boolean(job);
}

/** An earlier attempt can finish the same funded job during a pause, even after a reclaim. */
async function hasFundedJob(tx: Tx, reportId: string, jobId?: string) {
  if (!jobId) return true;
  const [job] = await tx
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        eq(jobs.id, jobId),
        eq(jobs.kind, "process_report"),
        unfinishedJobsOf([reportId]),
        sql`(
          select ${balance} from ${creditsLedger}
          where ${creditsLedger.reportId} = ${reportId}
        ) = -1`,
      ),
    );
  return Boolean(job);
}

export async function updateReportStatus(
  id: string,
  status: "processing" | "paused" | "failed",
  error: string | null = null,
  skip: (current: ReportStatus) => boolean = () => false,
  refundIds: string[] = [],
  checkJobs?: (state: Awaited<ReturnType<typeof readJobState>>) => void,
  claim?: JobClaim,
  jobId?: string,
) {
  const [owner] = await db
    .select({ userId: profiles.ownerUserId })
    .from(reports)
    .innerJoin(profiles, eq(profiles.id, reports.profileId))
    .where(eq(reports.id, id));
  if (!owner) return "missing";
  const change = await prepareReportStatus(cipherFor(owner.userId), id, status, error);
  const result = await db.transaction(async (tx) => {
    await lockUserCredits(tx, owner.userId);
    if (await isAccountDeleted(owner.userId, tx)) return "missing" as const;
    const [row] = await tx
      .select({ status: reports.status })
      .from(reports)
      .where(eq(reports.id, id))
      .for("no key update");
    if (!row) return "missing" as const;
    if (skip(row.status)) return "skipped" as const;
    const funded = await hasFundedJob(tx, id, jobId);
    if (!funded) return "skipped" as const;
    const current = await lockJobClaim(tx, claim);
    if (!current) return "skipped" as const;
    checkJobs?.(await readJobState(tx, id));
    await refundHeldCredits(tx, owner.userId, refundIds);
    await change.write(tx);
    return "updated" as const;
  });
  change.rethrowAfterCommit();
  return result;
}

type ReportResult = Omit<
  typeof reports.$inferInsert,
  "id" | "profileId" | "sourceKind" | "status" | "doctorQuestions" | "narrative" | "translations"
> & {
  doctorQuestions?: string[] | null;
  narrative?: Narrative | null;
  birth?: { dateOfBirth: string; approximate: boolean };
};

/** Match the profile deletion lock order when the read can fill a birth date. */
async function lockBirthProfile(tx: Tx, profileId: string, birth: ReportResult["birth"]) {
  if (!birth) return;
  await tx
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .for("no key update");
}

/** Atomic replacement prevents duplicate rows on retry while preserving user titles. */
export async function saveReportResult(
  id: string,
  report: ReportResult,
  markers: (typeof reportMarkers.$inferInsert)[],
  suggestions: (typeof markerAliasSuggestions.$inferInsert)[],
  steps: (typeof followUps.$inferInsert)[],
  studyRows: {
    study: typeof studies.$inferInsert;
    measurements: Omit<typeof studyMeasurements.$inferInsert, "studyId">[];
  }[] = [],
  findingRows: (typeof findings.$inferInsert)[] = [],
  fileLabs: { id: string; labName: string | null }[] = [],
  skip: (current: ReportStatus) => boolean = () => false,
  jobId?: string,
): Promise<boolean | "skipped"> {
  const cipher = await cipherForReport(id);
  if (!cipher) return false;
  const { title: plainTitle, doctorQuestions, narrative, birth, ...rest } = report;
  const title = cipher.encrypt(plainTitle);
  const sealedFindings = findingRows.map((row) => ({
    ...row,
    title: cipher.encrypt(row.title),
    body: cipher.encrypt(row.body),
  }));
  return db.transaction(async (tx) => {
    const [owner] = await tx
      .select({ userId: profiles.ownerUserId, profileId: profiles.id })
      .from(reports)
      .innerJoin(profiles, eq(profiles.id, reports.profileId))
      .where(eq(reports.id, id));
    if (!owner) return false;
    await lockUserCredits(tx, owner.userId);
    if (await isAccountDeleted(owner.userId, tx)) return false;
    await lockBirthProfile(tx, owner.profileId, birth);
    const [locked] = await tx
      .select({ status: reports.status })
      .from(reports)
      .where(eq(reports.id, id))
      .for("no key update");
    if (!locked) return false;
    if (skip(locked.status)) return "skipped" as const;
    const funded = await hasFundedJob(tx, id, jobId);
    if (!funded) return "skipped" as const;
    for (const file of fileLabs) {
      await tx
        .update(reportFiles)
        .set({ labName: file.labName })
        .where(eq(reportFiles.id, file.id));
    }
    await tx.delete(reportMarkers).where(eq(reportMarkers.reportId, id));
    await tx.delete(followUps).where(eq(followUps.reportId, id));
    await tx.delete(studies).where(eq(studies.reportId, id));
    await tx.delete(findings).where(eq(findings.reportId, id));
    if (markers.length > 0) await tx.insert(reportMarkers).values(markers);
    if (suggestions.length > 0) await tx.insert(markerAliasSuggestions).values(suggestions);
    if (steps.length > 0) await tx.insert(followUps).values(steps);
    if (studyRows.length > 0) await tx.insert(studies).values(studyRows.map((row) => row.study));
    const measurements = studyRows.flatMap(({ study, measurements: rows }) =>
      rows.map((row) => ({ ...row, studyId: study.id ?? "" })),
    );
    if (measurements.length > 0) await tx.insert(studyMeasurements).values(measurements);
    if (sealedFindings.length > 0) await tx.insert(findings).values(sealedFindings);
    await tx
      .update(reports)
      .set({
        ...rest,
        note: cipher.encrypt(rest.note),
        error: null,
        doctorQuestions: cipher.encryptJson(doctorQuestions),
        narrative: cipher.encryptJson(narrative),
        ...(title !== undefined && {
          title: sql`case when ${reports.titleEdited} then ${reports.title} else ${title} end`,
        }),
        status: "done",
        translations: null,
      })
      .where(eq(reports.id, id));
    if (!birth) return true;
    await tx
      .update(profiles)
      .set({
        dateOfBirth: cipher.encrypt(birth.dateOfBirth),
        dateOfBirthApproximate: birth.approximate,
      })
      .where(and(eq(profiles.id, owner.profileId), isNull(profiles.dateOfBirth)));
    return true;
  });
}

/** Guard the status in the update so racing retries enqueue only once. */
export async function requeueFailedReport(
  ownerUserId: string,
  id: string,
  check: (uploads: number, waiting: number) => void,
  operatorRetry?: true,
) {
  await db.transaction(async (tx) => {
    await lockActiveAccount(tx, ownerUserId);
    const uploads = await tx.$count(
      creditsLedger,
      and(
        eq(creditsLedger.userId, ownerUserId),
        eq(creditsLedger.reason, "upload"),
        gt(creditsLedger.createdAt, sql`now() - interval '1 day'`),
      ),
    );
    const { waiting } = await findCreditUsage(ownerUserId, tx);
    const updated = await tx
      .update(reports)
      .set({ status: "queued", error: null })
      .where(and(eq(reports.id, id), eq(reports.status, "failed"), ownedBy(ownerUserId)))
      .returning({ id: reports.id });
    if (updated.length === 0) {
      if (!operatorRetry) return;
      await tx
        .update(jobs)
        .set({ payload: sql`jsonb_set(${jobs.payload}, '{operatorRetry}', 'true'::jsonb)` })
        .where(and(eq(jobs.userId, ownerUserId), unfinishedJobsOf([id])));
      return;
    }
    check(uploads, waiting);
    await retireJobs(tx, unfinishedJobsOf([id]), ownerUserId);
    await tx.insert(jobs).values({
      kind: "process_report",
      userId: ownerUserId,
      payload: { reportId: id, userId: ownerUserId, operatorRetry },
    });
  });
}

/**
 * Preserve ISO microseconds in cursors because JS Date truncation can skip rows.
 *
 * @remarks
 * Visit cards use filenames in upload order.
 */
export async function listReportsByProfile(
  ownerUserId: string,
  profileId: string,
  limit: number,
  cursor?: string,
) {
  const query = db
    .select({
      ...reportColumns,
      fileNames: reportFileNames,
      cursor: sql<string>`to_char(${reports.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(reports)
    .where(
      and(
        ownedBy(ownerUserId),
        eq(reports.profileId, profileId),
        ne(reports.status, "draft"),
        cursor ? sql`${reports.createdAt} < ${cursor}::timestamptz` : undefined,
      ),
    )
    .orderBy(desc(reports.createdAt))
    .limit(limit);
  const [rows, cipher] = await Promise.all([query, cipherFor(ownerUserId)]);
  return rows.map(openReport(cipher));
}

/** Hold the credit lock through commit so concurrent uploads see each other's drafts. */
export async function insertDraftReport(
  ownerUserId: string,
  report: { id: string; profileId: string; sourceKind: "pdf" | "photos" },
  files: { storagePath: string; mime: string; size: number; pageIndex: number; name: string }[],
  check: (usage: Awaited<ReturnType<typeof findCreditUsage>>) => void,
) {
  const cipher = await cipherFor(ownerUserId);
  await db.transaction(async (tx) => {
    await lockActiveAccount(tx, ownerUserId);
    check(await findCreditUsage(ownerUserId, tx));
    await tx.insert(reports).values({ ...report, status: "draft" });
    await tx
      .insert(reportFiles)
      .values(
        files.map((file) => ({ ...file, name: cipher.encrypt(file.name), reportId: report.id })),
      );
  });
}

/** Guard draft status in the update so concurrent confirmations enqueue only once. */
export async function queueDraftReport(ownerUserId: string, id: string) {
  await db.transaction(async (tx) => {
    await lockActiveAccount(tx, ownerUserId);
    const updated = await tx
      .update(reports)
      .set({ status: "queued" })
      .where(
        and(
          eq(reports.id, id),
          eq(reports.status, "draft"),
          not(expiredDraft),
          ownedBy(ownerUserId),
        ),
      )
      .returning({ id: reports.id });
    if (updated.length === 0) return;
    await tx.insert(jobs).values({
      kind: "process_report",
      userId: ownerUserId,
      payload: { reportId: id, userId: ownerUserId },
    });
  });
}

type IsUnfinished = (status: ReportStatus) => boolean;

async function deleteOwnedReports(
  ownerUserId: string,
  where: SQL | undefined,
  isUnfinished: IsUnfinished,
) {
  return db.transaction(async (tx) => {
    await lockActiveAccount(tx, ownerUserId);
    const match = and(where, ownedBy(ownerUserId));
    const deleted = await tx
      .delete(reports)
      .where(match)
      .returning({ id: reports.id, status: reports.status });
    const unfinished = deleted.filter(({ status }) => isUnfinished(status)).map(({ id }) => id);
    const completed = deleted.filter(({ status }) => !isUnfinished(status)).map(({ id }) => id);
    await closeReportJobs(tx, completed);
    await refundHeldCredits(tx, ownerUserId, unfinished);
    const ids = deleted.map((row) => row.id);
    if (ids.length > 0) await retireJobs(tx, unfinishedJobsOf(ids), ownerUserId);
    return { deletedCount: ids.length };
  });
}

export async function deleteReport(ownerUserId: string, id: string, isUnfinished: IsUnfinished) {
  return deleteOwnedReports(
    ownerUserId,
    and(eq(reports.id, id), ne(reports.status, "processing")),
    isUnfinished,
  );
}

export async function deleteDraftsCreatedBefore(
  ownerUserId: string,
  before: Date,
  isUnfinished: IsUnfinished,
) {
  return deleteOwnedReports(
    ownerUserId,
    and(eq(reports.status, "draft"), lt(reports.createdAt, before)),
    isUnfinished,
  );
}

export async function saveTranslation(
  reportId: string,
  translations: ReportTranslations,
  usage: StepUsage,
) {
  const cipher = await cipherForReport(reportId);
  if (!cipher) return;
  await db.transaction(async (tx) => {
    await tx
      .update(reports)
      .set({ translations: cipher.encryptJson(translations) })
      .where(eq(reports.id, reportId));
    const latest = tx
      .select({ id: readUsage.id })
      .from(readUsage)
      .where(eq(readUsage.reportId, reportId))
      .orderBy(desc(readUsage.createdAt))
      .limit(1);
    const translation = JSON.stringify({ translate: usage });
    await tx
      .update(readUsage)
      .set({ usage: sql`${readUsage.usage} || public.read_usage_numbers(${translation}::jsonb)` })
      .where(inArray(readUsage.id, latest));
  });
}

export async function findReadJobTokens(reportId: string) {
  const [job] = await db
    .select({ usage: jobs.usage, inputTokens: jobs.inputTokens, outputTokens: jobs.outputTokens })
    .from(jobs)
    .where(sql`${jobs.payload}->>'reportId' = ${reportId}`)
    .orderBy(desc(jobs.updatedAt))
    .limit(1);
  return job;
}

export async function listTranslationJobTokens(reportId: string) {
  return db
    .select({ usage: jobs.usage, inputTokens: jobs.inputTokens, outputTokens: jobs.outputTokens })
    .from(jobs)
    .where(and(eq(jobs.kind, "lost_usage"), sql`${jobs.payload}->>'translationOf' = ${reportId}`));
}
