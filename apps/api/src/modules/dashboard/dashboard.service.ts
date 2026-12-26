import {
  type AttentionAlert,
  type AttentionVisit,
  buildAttention,
  buildPatternTrends,
  buildSuggestions,
  derived,
  deviation,
  markers,
  markerText,
  patternText,
  retestDueDate,
  sameScoreScale,
  settleFinding,
  type TextLocale,
  typicalGapDays,
} from "@mediwise/engine";
import { problemText } from "../../common/problem-copy.js";
import { listFindings } from "../findings/index.js";
import { loadSequence, settleStored } from "../links/index.js";
import { getOwnedProfile } from "../profiles/index.js";
import * as repo from "./dashboard.repo.js";

const recentLimit = 5;
const moveFirstLimit = 3;
const latestLimit = 60;
const leadMinMarkers = 10;
const newSinceLimit = 3;
const catalogByKey = new Map([...markers, ...derived].map((entry) => [entry.key, entry]));

type AssessedMarker = Awaited<ReturnType<typeof repo.listAssessedMarkers>>[number];
type LatestByMarker = Awaited<ReturnType<typeof repo.listLatestAssessedByMarker>>[number];

type Ranked = Pick<AssessedMarker, "status" | "value" | "calibratedLow" | "calibratedHigh">;

function distance({ value, calibratedLow, calibratedHigh }: Ranked) {
  return value === null
    ? 0
    : Math.abs(deviation(value, { optimalLow: calibratedLow, optimalHigh: calibratedHigh }));
}

/** Match the engine's risk-before-watch order, then greatest distance from optimal. */
export function rankStoredMoveFirst<T extends Ranked>(rows: T[], limit: number) {
  const flagged = (status: "risk" | "watch") =>
    rows.filter((row) => row.status === status).sort((a, b) => distance(b) - distance(a));
  return [...flagged("risk"), ...flagged("watch")].slice(0, limit);
}

/** Leave the 30-day filter and overdue checks to the reader's local clock. */
function listRetests(rows: LatestByMarker[]) {
  return rows
    .flatMap(({ markerKey, status, rawName, collectedAt }) => {
      const dueOn =
        markerKey && status && collectedAt
          ? retestDueDate(markerKey, status, collectedAt)
          : undefined;
      if (!markerKey || !collectedAt || !dueOn) return [];
      const name = catalogByKey.get(markerKey)?.name ?? rawName;
      return [{ markerKey, name, dueOn, measuredOn: collectedAt }];
    })
    .sort((a, b) => a.dueOn.localeCompare(b.dueOn));
}

async function listReportMarkers(newer: { id: string; date: string; labName: string | null }[]) {
  return Promise.all(
    newer.map(async ({ id, date, labName }) => ({
      id,
      date,
      labName,
      markers: (await repo.listAssessedMarkers(id)).map((row) => ({
        markerKey: row.markerKey,
        name: catalogByKey.get(row.markerKey ?? "")?.name ?? row.rawName,
        value: row.value,
        unit: row.unit,
        status: row.status,
      })),
    })),
  );
}

/** Groups stored marker rows into visits, keeping the oldest-first order of the rows. */
function toVisits(rows: Awaited<ReturnType<typeof repo.listMarkerHistory>>) {
  const visits = new Map<string, AttentionVisit>();
  for (const { reportId, date, ...row } of rows) {
    const visit = visits.get(reportId) ?? { reportId, date, markers: [] };
    visit.markers.push(row);
    visits.set(reportId, visit);
  }
  return [...visits.values()];
}

/** Load sequences only for alerts so profiles without studies need one query. */
async function listAlerts(userId: string, profileId: string) {
  const stored = await repo.listAlertFindings(userId, profileId);
  const reportIds = [...new Set(stored.map(({ reportId }) => reportId))];
  const sequences = new Map(
    await Promise.all(reportIds.map(async (id) => [id, await loadSequence(id)] as const)),
  );
  return stored.map(({ reportId, date, title, ...finding }) => {
    const sequence = sequences.get(reportId);
    const settlement =
      sequence && settleFinding(finding, sequence.current, sequence.later, sequence.typicalGap);
    return { reportId, date, title, ...(settlement && { settlement }) };
  });
}

export async function loadAttentionInput(userId: string, profileId: string, withAlerts = true) {
  const [rows, alerts] = await Promise.all([
    repo.listMarkerHistory(userId, profileId),
    withAlerts ? listAlerts(userId, profileId) : [],
  ]);
  return { visits: toVisits(rows), alerts };
}

function nameAttention(visits: AttentionVisit[], alerts: AttentionAlert[]) {
  return buildAttention(visits, alerts).map((item) =>
    item.kind === "alert"
      ? { ...item, markerKey: null, name: item.title }
      : { ...item, name: catalogByKey.get(item.markerKey)?.name ?? item.markerKey },
  );
}

/** Trends needs only markers, so skip alert sequence queries there. */
export async function listAttention(userId: string, profileId: string, withAlerts = true) {
  const { visits, alerts } = await loadAttentionInput(userId, profileId, withAlerts);
  return nameAttention(visits, alerts);
}

/** Every suggestion marker already has an attention row with the matching report and value. */
async function buildOverview(userId: string, profileId: string, locale: TextLocale) {
  const { visits, alerts } = await loadAttentionInput(userId, profileId);
  const attention = nameAttention(visits, alerts);
  const flagged = new Map(
    attention.flatMap((item) => (item.kind === "marker" ? [[item.markerKey, item] as const] : [])),
  );
  const suggestions = buildSuggestions(visits, alerts, locale).map((suggestion) => ({
    ...suggestion,
    markers: suggestion.markerKeys.flatMap((key) => {
      const item = flagged.get(key);
      if (!item) return [];
      const { markerKey, name, value, unit, reportId } = item;
      return [{ markerKey, name, value, unit, reportId }];
    }),
  }));
  const patterns = buildPatternTrends(visits).map((trend) => {
    const { name, description } = patternText(trend, locale);
    const { key, severity, change, matched } = trend;
    return { key, severity, change, matched, name, description };
  });
  return { attention, suggestions, patterns };
}

export async function getDashboardStatus(userId: string, profileId: string) {
  await getOwnedProfile(userId, profileId);
  return { processingCount: await repo.countReportsInProgress(userId, profileId) };
}

/**
 * Compare the newest scored full panel only with another full panel.
 *
 * @remarks
 * Later narrow reports belong in newSince. Without a full panel use the newest report and a narrow
 * comparison. Attention, suggestions and patterns span the full history.
 */
export async function getDashboard(userId: string, profileId: string, locale: TextLocale = "en") {
  await getOwnedProfile(userId, profileId);
  const [reports, done, processingCount, newestByMarker, overview] = await Promise.all([
    repo.listRecentReports(userId, profileId, recentLimit),
    repo.listLatestDoneReports(userId, profileId, latestLimit),
    repo.countReportsInProgress(userId, profileId),
    repo.listLatestAssessedByMarker(userId, profileId),
    buildOverview(userId, profileId, locale),
  ]);
  const recent = reports.map((report) => ({
    ...report,
    error: report.error && problemText(report.error, locale),
  }));
  const isFullPanel = (report: { mappedCount: number }) => report.mappedCount >= leadMinMarkers;
  const leadIndex = Math.max(
    done.findIndex((report) => report.score !== null && isFullPanel(report)),
    0,
  );
  const latest = done[leadIndex];
  if (!latest)
    return {
      latest: null,
      newSince: [],
      moveFirst: [],
      ...overview,
      retests: [],
      newestFinding: null,
      recent,
      processingCount,
    };
  const previous = done
    .slice(leadIndex + 1)
    .find(
      (report) =>
        report.date !== latest.date &&
        report.score !== null &&
        isFullPanel(report) === isFullPanel(latest) &&
        sameScoreScale(report.coverage ?? 100, latest.coverage ?? 100),
    );

  const [rows, newSince, newestFinding] = await Promise.all([
    repo.listAssessedMarkers(latest.id),
    listReportMarkers(done.slice(0, Math.min(leadIndex, newSinceLimit))),
    findNewestFinding([...new Set([done[0]!.id, latest.id])]),
  ]);
  const counts = { optimal: 0, watch: 0, risk: 0 };
  rows.forEach((row) => row.status && counts[row.status]++);
  const deltaSincePrevious =
    previous && previous.score !== null && latest.score !== null
      ? { score: latest.score - previous.score, since: previous.date }
      : null;
  const moveFirst = rankStoredMoveFirst(rows, moveFirstLimit).map((row) => {
    const entry = row.markerKey ? catalogByKey.get(row.markerKey) : undefined;
    return {
      reportId: latest.id,
      markerKey: row.markerKey,
      name: entry?.name ?? row.rawName,
      description: entry ? markerText(entry, locale).description : null,
      value: row.value,
      unit: row.unit,
      status: row.status,
    };
  });
  return {
    latest: { ...latest, counts, deltaSincePrevious },
    newSince,
    moveFirst,
    ...overview,
    retests: listRetests(newestByMarker),
    newestFinding,
    recent,
    processingCount,
  };
}

/** Exclude settled findings so Home never suggests a question the report page has resolved. */
async function findOpenFinding(reportId: string) {
  const [stored, sequence] = await Promise.all([listFindings(reportId), loadSequence(reportId)]);
  const open = sequence
    ? settleStored(reportId, sequence, { findings: stored, doctorQuestions: [], narrative: null })
        .findings
    : stored;
  return open[0] ? { reportId, title: open[0].title } : null;
}

async function findNewestFinding(reportIds: string[]) {
  const findings = await Promise.all(reportIds.map(findOpenFinding));
  return findings.find((finding) => finding !== null) ?? null;
}

type FamilyRow = Awaited<ReturnType<typeof repo.listFamilyDoneReports>>[number];

function isNewer(row: FamilyRow, than: FamilyRow) {
  if (!row.date || !row.uploadedAt) return false;
  if (!than.date || !than.uploadedAt) return true;
  return row.date === than.date ? row.uploadedAt > than.uploadedAt : row.date > than.date;
}

/** Let the reader's local day determine report age. */
export async function getFamily(userId: string) {
  const latestByProfile = new Map<string, FamilyRow>();
  const datesByProfile = new Map<string, string[]>();
  for (const row of await repo.listFamilyDoneReports(userId)) {
    const seen = latestByProfile.get(row.profileId);
    if (!seen || isNewer(row, seen)) latestByProfile.set(row.profileId, row);
    if (row.date)
      datesByProfile.set(row.profileId, [...(datesByProfile.get(row.profileId) ?? []), row.date]);
  }
  const latest = [...latestByProfile.values()];
  const risk = await repo.countRiskMarkers(latest.flatMap((row) => row.reportId ?? []));
  const riskByReport = new Map(risk.map((row) => [row.reportId, row.total]));
  return latest.map((row) => ({
    id: row.profileId,
    name: row.name,
    relation: row.relation,
    typicalGapDays: typicalGapDays(datesByProfile.get(row.profileId) ?? []),
    latest:
      row.reportId && row.date
        ? {
            id: row.reportId,
            date: row.date,
            score: row.score,
            tier: row.tier,
            riskCount: riskByReport.get(row.reportId) ?? 0,
          }
        : null,
  }));
}
