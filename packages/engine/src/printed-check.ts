import { derived, markers, normalizeName } from "./catalog/index.js";
import { isPopulationRow } from "./printed-names.js";

export type PrintedRow = readonly [
  name: string,
  value: number | string,
  unit: string | null,
  range: string | null,
  page: number,
];
export type PrintedRead = {
  rows: readonly PrintedRow[];
  collectedAt?: string | null;
  reportedAt?: string | null;
  dateAmbiguous?: boolean;
  labName?: string | null;
};

type RowRule = "L1" | "L2" | "L3" | "L4" | "L5";
type DateField = "collectedAt" | "reportedAt";
type Line = { page: number; line: number };
type Result = Line & {
  value: string;
  units: string[];
  ranges: string[];
  multiple: boolean;
  comma: boolean;
};

const textKey = (s: string) => s.normalize("NFKC").toLowerCase().trim();
const fold = (s: string) => textKey(s).replace(/\s+/g, " ");
const key = (s: string) => fold(s).replace(/[^\p{L}\p{N}]/gu, "");
const devanagari = /[\u0900-\u097f]/;
const aliases = new Set(
  [...markers, ...derived]
    .flatMap((m) => [m.name, m.shortName ?? "", m.key, ...m.aliases].map(normalizeName))
    .filter(Boolean),
);

function needsRow(line: string) {
  if (!/\p{N}/u.test(line)) return false;
  if (!columns.test(line) && /\b(?:is|uses)\b.*\.$/i.test(line)) return false;
  const normalized = normalizeName(line);
  let prefix = "";
  for (const word of normalized.split(" ")) {
    prefix = prefix ? prefix + " " + word : word;
    if (aliases.has(prefix))
      return (
        /\p{N}/u.test(normalized.slice(prefix.length)) ||
        /\p{N}/u.test(line.split(columns).slice(1).join(" "))
      );
  }
  return false;
}

/** Keep ambiguous grouping verbatim so neither numeric interpretation can claim it. */
function decimal(s: string, comma: boolean) {
  if (/^-?\d{1,3}(?:,\d{3}){2,}$|^-?\d{1,2}(?:,\d{2})+,\d{3}$/.test(s))
    return s.replaceAll(",", "");
  if (!/^-?\d+(?:[.,]\d+)?$/.test(s)) return;
  if (/^-?0*[1-9]\d*,\d{3}$/.test(s) || (comma && /^-?0*[1-9]\d*\.\d{3}$/.test(s))) return;
  return s
    .replace(",", ".")
    .replace(/^(-?)0+(?=\d)/, "$1")
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "");
}

function sameValue(result: Result, value: PrintedRow[1]) {
  if (typeof value === "string" && textKey(value) === result.value) return true;
  const returned = String(value).replace(/(?<=\d)\s*(?:HH?|LL?|\*+|↑|↓)$/, "");
  const number = decimal(result.value, result.comma);
  return number !== undefined && number === decimal(returned, false);
}

const unitKey = (s: string) =>
  fold(s.replace(/10([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/gu, "10^$1"))
    .replace(/μ/g, "u")
    .replace(/×/g, "x")
    .replace(/^x\s*(?=\d)/, "")
    .replace(/\s*([/^])\s*/g, "$1");
const numberPattern = String.raw`-?\d+(?:[.,]\d+)*`;
const bound = new RegExp(
  String.raw`(?:^|\s)((?:[<>](?:\s*(?:or\s*)?=)?|[≤≥])\s*${numberPattern}|${numberPattern}\s*(?:[-–—]|to)\s*${numberPattern})(?=\s|$)`,
  "i",
);

function rangeKey(s: string, comma: boolean) {
  return fold(s)
    .replace(/^,\s*/, "")
    .replace(/\d+(?:[.,]\d+)*/g, (n) => decimal(n, comma) ?? n)
    .replace(/\s/g, "")
    .replace("or=", "=")
    .replace("≥", ">=")
    .replace("≤", "<=")
    .replace(/–|—|to/g, "-");
}

function units(raw: string) {
  const full = unitKey(raw);
  if (!full || !/^[a-z%/]|^10(?:\^\d+|00)/.test(full)) return [];
  const base = full.replace(/ (?:\(calc\)|of total hgb)$/, "");
  return [full, base];
}

function rangeLines(body: string, lines: string[], index: number) {
  const ranges: string[] = [];
  for (let i = index + 1; i < lines.length; i++) {
    const next = lines[i]!;
    const text = next
      .trim()
      .replace(/^(?:ref(?:erence)?(?: range)?|normal|men|women|male|female)\s*:?\s+/i, "");
    if (!text) break;
    if (
      i === index + 1 &&
      /(?:\d\s*[-–—]|[<>]=?)$/.test(body) &&
      /^-?\d+(?:[.,]\d+)?$/.test(text)
    ) {
      body += " " + text;
      continue;
    }
    if (bound.exec(text)?.[1] !== text) break;
    ranges.push(text);
  }
  return { body, ranges };
}

const numeric = /^((?:[<>]=?\s*|[≤≥]\s*)?-?\d+(?:[.,]\d+)*)(?:\s*(?:HH?|LL?|\*+|↑|↓))?(?=\s|$)/;
const columns = / {2,}|\t+/;
const startValue =
  /\s+(?=(?:[<>≤≥]=?\s*)?-?\d|(?:negative|positive|absent|present|normal|non reactive|trace)\b)/i;

function splitLine(line: string) {
  const column = columns.exec(line);
  const start = startValue.exec(line);
  const prefix =
    column && start && start.index < column.index
      ? line.slice(start.index, column.index).trim()
      : "";
  const inline =
    prefix && numeric.exec(prefix)?.[0] === prefix && !/\bepi$/i.test(line.slice(0, start!.index));
  const gap = inline ? start : (column ?? start);
  if (!gap) return;
  const name = line.slice(0, gap.index).trim();
  const body = line.slice(gap.index).trim();
  if (
    /[<>≤≥=]$/.test(name) ||
    !/\p{L}/u.test(name) ||
    isPopulationRow(name) ||
    /\b(?:age|dob|date|method|reference|range|ckd[- ]epi)\s*:?$/i.test(name)
  )
    return;
  return { name, body };
}

/** Parse the printed fields before consulting the read so a proposed value cannot move the name boundary. */
function results(body: string, location: Line, comma: boolean, lines: string[]): Result[] {
  const { body: withReference, ranges } = rangeLines(body, lines, location.line - 1);
  const next = lines[location.line] ?? "";
  const first = body.split(columns)[0]!;
  const match = numeric.exec(body);
  if (/^(-?\d+(?:[.,]\d+)*)\s*(?:[-–—]|to)\s*-?\d/i.test(body) && !/^\d+-\d+$/.test(first))
    return [];
  if (
    /^\d+(?:[.,]\d+)?\s*(?:years?|yrs?|y|months?|days?|weeks?|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(
      body,
    )
  )
    return [];
  if (/^\d+(?:[.,]\d+)?\s+m(?:²|2)(?:\s|$)/i.test(body)) return [];
  if (/^\d+[./-]\d+[./-]\d+|^10\s*(?:\^|[⁰¹²³⁴⁵⁶⁷⁸⁹])|^[x×]\s*10/i.test(body)) return [];
  if (
    /^\s*[.,]\d/.test(next) ||
    (body === withReference && /^\s*\d+(?:\s|$)/.test(next) && !bound.test(next))
  )
    return [];
  const value = match?.[1] ?? first;
  if (!match && /^\s+\p{L}/u.test(next) && !columns.test(next.trim()) && !ranges.length) return [];
  if (!match && !/^[\p{L} ./()-]+$/u.test(first) && !/^\d+-\d+$/.test(first)) return [];
  let rest = withReference.slice(match?.[0].length ?? first.length).trim();
  const reference = bound.exec(rest);

  let previousResult = false;
  let unitAfterRange = false;
  if (reference) {
    ranges.push(reference[1]!);
    const before = rest.slice(0, reference.index).trim();
    const after = rest.slice(reference.index + reference[0].length).trim();
    previousResult = Boolean(before && numeric.test(after));
    unitAfterRange = !before;
    rest = before || after;
  }
  const values = readCandidates(value, rest);
  if (values.length > 1 && unitAfterRange) return [];
  const printedUnits = values.at(-1)?.units ?? [];
  if (reference && /\(calc\)$/i.test(rest)) ranges.push(reference[1] + " (calc)");
  if (reference) for (const u of printedUnits) ranges.push(reference[1] + " " + u);
  const references = ranges.map((r) => rangeKey(unitKey(r), comma));
  return values.map((v) => ({
    ...location,
    comma,
    value: textKey(v.value),
    units: v.units,
    multiple: previousResult || values.length > 1,
    ranges: references,
  }));
}

function readCandidates(value: string, rest: string) {
  const values: { value: string; units: string[] }[] = [{ value, units: [] }];
  const trailing = /^([a-z%µμ]+(?:\/[a-zµμ]+)*)\s+(-?\d+(?:[.,]\d+)*)(?=\s|$)/i.exec(rest);
  if (trailing && /^(?:[a-zµμ]+\/[a-zµμ]+|%|fl|pg|ratio|ph|mmhg)$/i.test(trailing[1]!)) {
    values[0]!.units = units(trailing[1]!);
    values.push({ value: trailing[2]!, units: [] });
    rest = rest.slice(trailing.index + trailing[0].length).trim();
  }
  while (rest && !/^(?:[x×]\s*)?10\s*\^/i.test(rest)) {
    const other = numeric.exec(rest);
    if (!other) break;
    values.push({ value: other[1]!, units: [] });
    rest = rest.slice(other[0].length).trim();
  }
  if (values.length > 1 && /^(?:m2|years?|yrs?|days?|months?|weeks?|y)\b/i.test(fold(rest)))
    return [];
  values.at(-1)!.units = units(rest);
  return values;
}

const months =
  "january february march april may june july august september october november december".split(
    " ",
  );
const labels = {
  collectedAt: /\b(?:collected|collection|entnahme)\b(?:\s+(?:date|at|on))?\s*:?\s*/i,
  reportedAt: /\b(?:reported|report date|befunddatum)\b(?:\s+(?:date|at|on))?\s*:?\s*/i,
};

function dateMatches(line: string, field: DateField, iso: string, ambiguous: boolean) {
  const label = labels[field].exec(line);
  if (!label || !/^\d{4}-\d\d-\d\d$/.test(iso)) return false;
  const raw = line.slice(label.index + label[0].length);
  const [year, month, day] = iso.split("-").map(Number) as [number, number, number];
  if (!month || month > 12 || !day || day > new Date(Date.UTC(year, month, 0)).getUTCDate())
    return false;
  const named = /^([a-z]+)\s+(\d{1,2}),?\s+(\d{4})\b/i.exec(raw);
  const monthName = months[month - 1]!;
  const names = [monthName, monthName.slice(0, 3)];
  if (named)
    return (
      names.includes(named[1]!.toLowerCase()) &&
      Number(named[2]) === day &&
      Number(named[3]) === year
    );
  const date = /^(\d{1,4})[./ -]([a-z]+|\d{1,2})[./ -](\d{1,4})\b/i.exec(raw);
  if (!date) return false;
  const a = Number(date[1]),
    b = Number(date[2]),
    c = Number(date[3]);
  if (date[1]!.length === 4) return year === a && month === b && day === c;
  if (year !== c) return false;
  if (Number.isNaN(b)) return day === a && names.includes(date[2]!.toLowerCase());
  if (a !== b && a <= 12 && b <= 12 && !ambiguous) return false;
  return (a === day && b === month) || (a === month && b === day);
}

/** Reuse the same evidence across alternative reads while keeping ownership local to each read. */
export function preparePrintedCheck(pages: readonly string[]) {
  const byName = new Map<string, Result[]>();
  const required: Line[] = [];
  const unsupported = pages.some((page) => devanagari.test(page));
  const headers = pages.slice(0, 2).join("\n").split("\n");
  const firstPage = pages[0]?.split("\n").map((line) => " " + fold(line) + " ") ?? [];
  pages.forEach((page, p) => {
    const lines = page.split(/\r?\n/);
    const comma = /(?:\b0,\d+|\d,\d{1,2}|\d,\d{4,})(?![\d,])/.test(page);
    lines.forEach((raw, i) => {
      const line = raw.trim();
      const location = { page: p + 1, line: i + 1 };
      if (needsRow(line)) required.push(location);
      const fields = splitLine(line);
      if (!fields || unsupported) return;
      const previous = lines[i - 1]?.trim();
      const names = [fields.name];
      if (previous && !splitLine(previous) && !columns.test(previous) && !/[.:]$/.test(previous)) {
        const joined = previous + " " + fields.name;
        names.push(joined);
        if (
          aliases.has(normalizeName(joined)) ||
          /^(?:hdl|ldl|non-hdl|total|free|absolute)$/i.test(previous)
        )
          names.shift();
      }
      const candidates = results(fields.body, location, comma, lines);
      for (const name of names) {
        const id = p + 1 + ":" + key(name);
        byName.set(id, [...(byName.get(id) ?? []), ...candidates]);
      }
    });
  });
  return (read: PrintedRead) => {
    const rejectedRows: { index: number; reason: "text_mismatch"; rule: RowRule }[] = [];
    const rejectedDates: { field: DateField; reason: "text_mismatch"; rule: "L6" }[] = [];
    const used = new Set<Result>();
    const claims = new Map<string, number>();
    const covered = new Set<string>();
    /** A conflicting first claim must not let a later duplicate reuse a single printed slot. */
    function check([name, value, unit, range, page]: PrintedRow): RowRule | undefined {
      const id = page + ":" + key(name);
      const candidates = byName.get(id);
      if (!candidates) return "L1";
      const count = (claims.get(id) ?? 0) + 1;
      claims.set(id, count);
      if (!candidates.length) return "L2";
      if (count > candidates.length) return "L5";
      const matching = candidates.filter((c) => sameValue(c, value));
      if (!matching.length) return "L2";
      const adjacent = matching.filter(
        (c) => !c.multiple || (unit !== null && c.units.includes(unitKey(unit))),
      );
      if (!adjacent.length) return "L5";
      const withUnit = adjacent.filter((c) => unit === null || c.units.includes(unitKey(unit)));
      if (!withUnit.length) return "L3";
      const withRange = withUnit.filter(
        (c) => range === null || c.ranges.includes(rangeKey(unitKey(range), false)),
      );
      if (!withRange.length) return "L4";
      const owner = withRange.find((c) => !used.has(c));
      if (!owner) return "L5";
      used.add(owner);
      covered.add(owner.page + ":" + owner.line);
    }
    read.rows.forEach((row, index) => {
      const rule = check(row);
      if (rule) rejectedRows.push({ index, reason: "text_mismatch", rule });
    });
    for (const field of ["collectedAt", "reportedAt"] as const) {
      const date = read[field];
      if (
        date != null &&
        (unsupported ||
          !headers.some((line) => dateMatches(line, field, date, !!read.dateAmbiguous)))
      )
        rejectedDates.push({ field, reason: "text_mismatch", rule: "L6" });
    }
    const misses = required
      .filter((l) => !covered.has(l.page + ":" + l.line))
      .map((l) => ({ ...l, rule: "R2" as const, reason: "low_coverage" as const }));
    const lab = fold(read.labName ?? "");
    const labNameRemoved =
      read.labName != null &&
      (!lab || unsupported || !firstPage.some((line) => line.includes(" " + lab + " ")));
    return { rejectedRows, rejectedDates, misses, labNameRemoved };
  };
}

export function checkPrinted(pages: readonly string[], read: PrintedRead) {
  return preparePrintedCheck(pages)(read);
}
