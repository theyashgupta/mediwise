import { derived, markers, studyMarkers } from "@mediwise/engine";
import {
  guardianMessage,
  isMinor,
  maxProfilesPerUser,
  type ProfileInput,
  type ProfileUpdate,
} from "@mediwise/shared";
import { AppError } from "../../common/errors.js";
import { isVital } from "../studies/index.js";
import { drainStorageDeletions } from "../storage-deletions/index.js";
import * as repo from "./profiles.repo.js";

/** Use the email prefix as a temporary name when Google supplies none. */
export async function ensureSelfProfile(userId: string, email: string, name?: string) {
  await repo.insertSelfProfileIfMissing(userId, name || email.split("@")[0] || userId);
}

/** Profile lists may load before /me creates the self profile. */
export async function listProfiles(userId: string, email: string, name?: string) {
  await ensureSelfProfile(userId, email, name);
  return repo.listProfilesByOwner(userId);
}

/** The plan limit tolerates concurrent inserts taking seven profiles to nine. */
export async function createProfile(userId: string, input: ProfileInput) {
  if (input.relation === "self") throw new AppError(409, "You already have a self profile");
  if ((await repo.countProfilesByOwner(userId)) >= maxProfilesPerUser) {
    throw new AppError(409, `You can have up to ${maxProfilesPerUser} profiles`);
  }
  const { permissionConfirmed, guardianConfirmed, ...fields } = input;
  const now = new Date();
  return repo.insertProfile(userId, {
    ...fields,
    permissionConfirmedAt: permissionConfirmed ? now : null,
    guardianConfirmedAt: guardianConfirmed && isMinor(fields.dateOfBirth) ? now : null,
  });
}

/** A user-entered birth date supersedes the reader's approximation. */
export async function updateProfile(userId: string, id: string, input: ProfileUpdate) {
  const profile = await getOwnedProfile(userId, id);
  if (input.relation && (input.relation === "self") !== profile.isSelf) {
    throw new AppError(409, "The self relation cannot change");
  }
  const { permissionConfirmed, guardianConfirmed, ...fields } = input;
  const changes: Partial<repo.ProfileValues> = { ...fields };
  if (fields.dateOfBirth) changes.dateOfBirthApproximate = false;
  if (!profile.isSelf) {
    const consent = { dateOfBirth: fields.dateOfBirth, permissionConfirmed, guardianConfirmed };
    Object.assign(changes, consentChanges(profile, consent));
  }
  if (Object.keys(changes).length === 0) return profile;
  const updated = await repo.updateProfile(userId, id, changes);
  if (!updated) throw new AppError(404, "We could not find this profile");
  return updated;
}

/** Require guardianship only for new underage birth dates so legacy child permissions remain editable. */
function consentChanges(
  profile: {
    dateOfBirth: string | null;
    permissionConfirmedAt: Date | null;
    guardianConfirmedAt: Date | null;
  },
  input: Pick<ProfileUpdate, "dateOfBirth" | "permissionConfirmed" | "guardianConfirmed">,
) {
  const dateOfBirth = input.dateOfBirth ?? profile.dateOfBirth;
  const minor = dateOfBirth !== null && isMinor(dateOfBirth);
  if (input.dateOfBirth && minor && !profile.guardianConfirmedAt && !input.guardianConfirmed) {
    throw new AppError(400, guardianMessage);
  }
  const now = new Date();
  return {
    ...(input.permissionConfirmed &&
      !profile.permissionConfirmedAt && { permissionConfirmedAt: now }),
    ...(minor &&
      input.guardianConfirmed &&
      !profile.guardianConfirmedAt && { guardianConfirmedAt: now }),
  };
}

export async function deleteProfile(userId: string, id: string) {
  const profile = await getOwnedProfile(userId, id);
  if (profile.isSelf) throw new AppError(409, "You cannot remove the self profile");
  await repo.deleteProfile(userId, id);
  await drainStorageDeletions();
}

/** Return 404 for foreign profiles to prevent ID probing. */
export async function getOwnedProfile(userId: string, id: string) {
  const profile = await repo.findProfileById(userId, id);
  if (!profile) throw new AppError(404, "We could not find this profile");
  return profile;
}

const csvHeader = [
  "Type",
  "Report date",
  "Report",
  "Lab",
  "Marker key",
  "Marker name",
  "Value",
  "Unit",
  "Status",
  "Printed range",
  "Calibrated range",
  "Visit ID",
  "Report ID",
];
const catalogNames = new Map(
  [...markers, ...derived, ...studyMarkers].map((entry) => [entry.key, entry.name]),
);

type Cell = string | number | null | undefined;
type ExportReport = {
  reportId: string;
  reportDate: string;
  collectedAt: string | null;
  title: string | null;
  labName: string | null;
};

/** Quote formula-like upload text so Excel and Numbers cannot execute it. */
function csvField(cell: Cell) {
  if (cell === null || cell === undefined) return "";
  let text = String(cell);
  if (typeof cell === "string" && /^[=+\-@\t\r]/.test(text) && Number.isNaN(Number(text))) {
    text = `'${text}`;
  }
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function rangeText(low: number | null, high: number | null) {
  if (low !== null && high !== null) return `${low} to ${high}`;
  if (low !== null) return `> ${low}`;
  if (high !== null) return `< ${high}`;
  return null;
}

function reportCells(report: ExportReport) {
  return {
    reportDate: report.reportDate,
    title: report.title,
    lab: report.labName,
    visitId: report.collectedAt ? `visit-${report.collectedAt}` : report.reportId,
    reportId: report.reportId,
  };
}

/** A profile has only a few thousand values, so the CSV fits in memory. */
export async function exportProfileCsv(userId: string, id: string) {
  await getOwnedProfile(userId, id);
  const { noteRows, markerRows, studyRows, measurementRows } = await repo.listExportRows(
    userId,
    id,
  );
  const rows = [
    ...noteRows.map((row) => ({
      ...reportCells(row),
      type: "note",
      key: null,
      name: null,
      value: row.note,
      unit: null,
      status: null,
      printedRange: null,
      calibratedRange: null,
    })),
    ...markerRows.map((row) => ({
      ...reportCells(row),
      type: row.markerKey && isVital(row.markerKey) ? "vital" : "marker",
      key: row.markerKey,
      name: (row.markerKey && catalogNames.get(row.markerKey)) || row.rawName,
      value: row.value ?? row.valueText,
      unit: row.unit,
      status: row.status,
      printedRange: rangeText(row.labRangeLow, row.labRangeHigh),
      calibratedRange: rangeText(row.calibratedLow, row.calibratedHigh),
    })),
    ...studyRows.map((row) => ({
      ...reportCells(row),
      type: "study",
      key: row.kind,
      name: row.bodyRegion,
      value: row.impressionText ?? row.resultText ?? row.findingsText,
      unit: null,
      status: null,
      printedRange: null,
      calibratedRange: null,
    })),
    ...measurementRows.map((row) => ({
      ...reportCells(row),
      type: "study measurement",
      key: row.key,
      name: catalogNames.get(row.key) ?? row.key,
      value: row.value ?? row.valueText,
      unit: row.unit,
      status: row.status,
      printedRange: row.printedRange,
      calibratedRange: null,
    })),
  ].sort(
    (a, b) => a.reportDate.localeCompare(b.reportDate) || a.reportId.localeCompare(b.reportId),
  );
  const lines = [
    csvHeader,
    ...rows.map((row) => [
      row.type,
      row.reportDate,
      row.title,
      row.lab,
      row.key,
      row.name,
      row.value,
      row.unit,
      row.status,
      row.printedRange,
      row.calibratedRange,
      row.visitId,
      row.reportId,
    ]),
  ];
  return `\uFEFF${lines.map((cells) => cells.map(csvField).join(",")).join("\r\n")}\r\n`;
}
