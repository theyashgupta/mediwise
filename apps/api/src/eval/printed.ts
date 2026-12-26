import type { ExtractedReport } from "@mediwise/shared";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderPdfPage } from "../lib/poppler.js";
import { printedRange, readPages, type ReportPage } from "../modules/extraction/index.js";

export const fixtures = fileURLToPath(new URL("../../fixtures/", import.meta.url));
export const samples = [
  "intl-au-hba1c-dual",
  "intl-de-decimal-comma",
  "intl-uk-nhs-app-style",
  "intl-us-quest-style",
  "sample-2024",
  "sample-2025",
] as const;
export type Sample = (typeof samples)[number];

export function samplesFor(input: "text" | "image") {
  return samples.filter((sample) => input === "image" || sample !== "intl-uk-nhs-app-style");
}

export type Printed = {
  eitherDate?: string;
  collectedAt: string | null;
  reportedAt: string | null;
  markers: {
    name: string;
    nameAliases?: string[];
    value: string;
    unit: string | null;
    unitAliases?: string[];
    range: string | null;
  }[];
};

export async function readPrinted(sample: Sample): Promise<Printed> {
  return JSON.parse(await readFile(join(fixtures, "printed", sample + ".json"), "utf8"));
}

export async function pagesFor(sample: Sample, input: "text" | "image"): Promise<ReportPage[]> {
  const data = await readFile(join(fixtures, "golden", sample + ".pdf"));
  const pages = await readPages({ mime: "application/pdf", data });
  if (input === "text") {
    return pages.map((page) => {
      if (!("text" in page)) throw new Error("A page has no text layer.");
      return { text: page.text };
    });
  }
  const images: ReportPage[] = [];
  for (const [index, page] of pages.entries()) {
    images.push(
      "image" in page ? page : { mime: "image/jpeg", image: await renderPdfPage(data, index) },
    );
  }
  return images;
}

function normalize(name: string) {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function decimal(value: string | number | null | undefined) {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(/(\d),(?=\d)/g, "$1.");
}

function valueOfResult(value: string | number) {
  const raw = decimal(value);
  return /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw;
}

function unitMatches(marker: Printed["markers"][number], unit: string | null | undefined) {
  return [marker.unit, ...(marker.unitAliases ?? [])].some(
    (candidate) => candidate?.normalize("NFKC") === unit?.normalize("NFKC"),
  );
}

function rangeMatches(range: string | null, row: ExtractedReport["markers"][number]) {
  if (!range) return !row.referenceText && row.referenceLow == null && row.referenceHigh == null;
  const { referenceLow, referenceHigh } = printedRange(range.normalize("NFKC"));
  const text = row.referenceText?.normalize("NFKC");
  const bounds = text && text !== row.referenceText ? printedRange(text) : row;
  if (referenceLow != null || referenceHigh != null) {
    return (
      (bounds.referenceLow ?? undefined) === referenceLow &&
      (bounds.referenceHigh ?? undefined) === referenceHigh
    );
  }
  const collapse = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ");
  return !!row.referenceText && collapse(range) === collapse(row.referenceText);
}

export type Mismatch =
  | { field: "missed"; truth: Printed["markers"][number] }
  | { field: "invented"; model: ExtractedReport["markers"][number] }
  | {
      field: "value" | "unit" | "range";
      truth: Printed["markers"][number];
      model: ExtractedReport["markers"][number];
    }
  | {
      field: "collectedAt" | "reportedAt" | "eitherDate";
      truth: string | null;
      model: string | null | { collectedAt: string | null; reportedAt: string | null };
    };

export function score(
  truth: Printed,
  report: ExtractedReport,
  mismatches: Mismatch[] = [],
  failed = false,
) {
  const remaining = [...report.markers];
  const expected = new Set(truth.markers);
  const counts = {
    found: 0,
    missed: 0,
    invented: 0,
    valueExact: 0,
    unit: 0,
    range: 0,
    ...(truth.eitherDate
      ? { eitherDate: [report.collectedAt, report.reportedAt].includes(truth.eitherDate) }
      : {
          collectedAt: !failed && truth.collectedAt === (report.collectedAt ?? null),
          reportedAt: !failed && truth.reportedAt === (report.reportedAt ?? null),
        }),
  };
  if ("eitherDate" in counts) {
    if (!counts.eitherDate)
      mismatches.push({
        field: "eitherDate",
        truth: truth.eitherDate!,
        model: { collectedAt: report.collectedAt ?? null, reportedAt: report.reportedAt ?? null },
      });
  } else {
    for (const field of ["collectedAt", "reportedAt"] as const) {
      if ((report[field] ?? null) !== truth[field])
        mismatches.push({ field, truth: truth[field], model: report[field] ?? null });
    }
  }
  /** Reserve all exact unit matches before a missing unit can take another row's result. */
  function match(requireUnit: boolean) {
    for (const marker of expected) {
      const index = remaining.findIndex(
        (row) =>
          [marker.name, ...(marker.nameAliases ?? [])].some(
            (name) => normalize(row.rawName) === normalize(name),
          ) &&
          (!requireUnit || unitMatches(marker, row.unit)),
      );
      if (index < 0) continue;
      const row = remaining.splice(index, 1)[0]!;
      expected.delete(marker);
      counts.found++;
      if (valueOfResult(row.value) === valueOfResult(marker.value)) counts.valueExact++;
      else mismatches.push({ field: "value", truth: marker, model: row });
      if (unitMatches(marker, row.unit)) counts.unit++;
      else mismatches.push({ field: "unit", truth: marker, model: row });
      if (rangeMatches(marker.range, row)) counts.range++;
      else mismatches.push({ field: "range", truth: marker, model: row });
    }
  }
  match(true);
  match(false);
  counts.missed = expected.size;
  counts.invented = remaining.length;
  for (const marker of expected) mismatches.push({ field: "missed", truth: marker });
  for (const model of remaining) mismatches.push({ field: "invented", model });
  return counts;
}
