import type { PatternMatch, Visit } from "@mediwise/engine";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { visitDate } from "../../db/fragments.js";
import {
  findings,
  reportFiles,
  reportMarkers,
  reports,
  studies,
  studyMeasurements,
} from "../../db/schema.js";
import { cipherForReport } from "../../db/user-keys.js";

const earlierVisitLimit = 12;

function groupRows<T>(rows: { parentId: string; data: T }[]) {
  const groups = new Map<string, T[]>();
  for (const { parentId, data } of rows) {
    const group = groups.get(parentId) ?? [];
    group.push(data);
    groups.set(parentId, group);
  }
  return groups;
}

export async function findVisits(reportIds: string[]) {
  const visits = new Map<string, { profileId: string; patterns: PatternMatch[]; visit: Visit }>();
  if (!reportIds.length) return visits;
  const [reportRows, markerRows, studyRows, measurementRows] = await Promise.all([
    db
      .select({
        id: reports.id,
        profileId: reports.profileId,
        date: visitDate,
        labName: reports.labName,
        patterns: reports.patterns,
      })
      .from(reports)
      .where(inArray(reports.id, reportIds)),
    db
      .select({
        parentId: reportMarkers.reportId,
        data: {
          markerKey: reportMarkers.markerKey,
          value: reportMarkers.value,
          valueText: reportMarkers.valueText,
          unit: reportMarkers.unit,
          status: reportMarkers.status,
          calibratedLow: reportMarkers.calibratedLow,
          calibratedHigh: reportMarkers.calibratedHigh,
        },
      })
      .from(reportMarkers)
      .where(inArray(reportMarkers.reportId, reportIds)),
    db
      .select({
        parentId: studies.reportId,
        data: {
          id: studies.id,
          kind: studies.kind,
          bodyRegion: studies.bodyRegion,
          performedAt: studies.performedAt,
          labName: reportFiles.labName,
          impression: studies.impressionText,
          result: studies.resultText,
        },
      })
      .from(studies)
      .innerJoin(reportFiles, eq(reportFiles.id, studies.reportFileId))
      .where(inArray(studies.reportId, reportIds))
      .orderBy(asc(studies.pageIndex), asc(studies.id)),
    db
      .select({
        parentId: studyMeasurements.studyId,
        data: {
          key: studyMeasurements.key,
          value: studyMeasurements.value,
          unit: studyMeasurements.unit,
          status: studyMeasurements.status,
        },
      })
      .from(studyMeasurements)
      .innerJoin(studies, eq(studies.id, studyMeasurements.studyId))
      .where(inArray(studies.reportId, reportIds)),
  ]);
  const markersByReport = groupRows(markerRows);
  const studiesByReport = groupRows(studyRows);
  const measurementsByStudy = groupRows(measurementRows);
  for (const { id, profileId, patterns, date, labName } of reportRows) {
    const visit: Visit = {
      date,
      labName,
      markers: (markersByReport.get(id) ?? []).flatMap(({ markerKey, ...row }) =>
        markerKey ? [{ markerKey, ...row }] : [],
      ),
      studies: (studiesByReport.get(id) ?? []).map((study) => ({
        ...study,
        measurements: measurementsByStudy.get(study.id) ?? [],
      })),
    };
    visits.set(id, { profileId, patterns: patterns ?? [], visit });
  }
  return visits;
}

export async function findVisit(reportId: string) {
  return (await findVisits([reportId])).get(reportId);
}

/** Exclude same-day reports as one visit, order newest uploads first and bound reads for weekly histories. */
export async function findEarlierVisits(profileId: string, reportId: string, date: string) {
  const rows = await db
    .select({ id: reports.id })
    .from(reports)
    .where(
      and(
        eq(reports.profileId, profileId),
        eq(reports.status, "done"),
        ne(reports.id, reportId),
        sql`${visitDate} < ${date}`,
      ),
    )
    .orderBy(desc(visitDate), desc(reports.createdAt))
    .limit(earlierVisitLimit);
  const ids = rows.map(({ id }) => id);
  const visits = await findVisits(ids);
  return ids.flatMap((id) => {
    const found = visits.get(id);
    return found ? [found.visit] : [];
  });
}

export async function listFindings(reportId: string) {
  const query = db
    .select({
      kind: findings.kind,
      severity: findings.severity,
      title: findings.title,
      body: findings.body,
      citedKeys: findings.citedKeys,
      citedStudyIds: findings.citedStudyIds,
    })
    .from(findings)
    .where(eq(findings.reportId, reportId))
    .orderBy(asc(findings.rank));
  const [rows, cipher] = await Promise.all([query, cipherForReport(reportId)]);
  return cipher
    ? rows.map((row) => ({
        ...row,
        title: cipher.decrypt(row.title),
        body: cipher.decrypt(row.body),
      }))
    : [];
}
