import { derived, findMarker, markers, normalizeName } from "./catalog/index.js";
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
type Result = { source: Line; value: string; units: string[]; ranges: string[]; dual: boolean };
type Entry = { results: Result[]; failure: "L2" | "L5" };

const textKey = (s: string) => s.normalize("NFKC").toLowerCase().trim();
const fold = (s: string) => textKey(s).replace(/\s+/g, " ");
const key = (s: string) => fold(s).replace(/[^\p{L}\p{N}%#]/gu, "");
const devanagari = /[\u0900-\u097f]/;
const aliases = new Set(
  [...markers, ...derived]
    .flatMap((m) => [m.name, m.shortName ?? "", m.key, ...m.aliases].map(normalizeName))
    .filter(Boolean),
);

/** Keep ambiguous grouping verbatim so neither numeric interpretation can claim it. */
function decimal(s: string, ambiguousPoint = false) {
  if (/^-?\d{1,3}(?:,\d{3}){2,}$|^-?\d{1,2}(?:,\d{2})+,\d{3}$/.test(s))
    return s.replaceAll(",", "");
  if (!/^-?\d+(?:[.,]\d+)?$/.test(s)) return;
  if (/^-?0*[1-9]\d*,\d{3}$/.test(s) || (ambiguousPoint && /^-?\d+\.\d{3}$/.test(s))) return;
  return s
    .replace(",", ".")
    .replace(/^(-?)0+(?=\d)/, "$1")
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "");
}

const unitKey = (s: string) =>
  fold(s.replace(/10([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/gu, "10^$1"))
    .replace(/μ/g, "u")
    .replace(/×/g, "x")
    .replace(/x\s*(?=10)/g, "x")
    .replace(/\s*([/^])\s*/g, "$1")
    .replace(/\bx?10[e*^](?=\d)/g, "10^");

const gap = / {2,}|\t+/;
const number = String.raw`-?\d+(?:[.,]\d+)*`;
const measured = String.raw`(?:[<>]=?\s*|[≤≥]\s*)?${number}`;
const interval = String.raw`${number}\s*(?:[-–—]|to)\s*${number}`;
const limit = String.raw`(?:[<>](?:\s*(?:or\s*)?=)?|[≤≥]|up\s*to)\s*${number}`;
const reference = String.raw`(?:(?:male|female|men|women|normal|desirable|ref(?:erence)?(?: range)?)\s*:?\s*)?(?:\(\s*${interval}\s*\)|${interval}|${limit})`;
const qualitative = String.raw`(?:non[ -]?reactive|reactive|negative|positive|absent|present|normal|trace|nil)`;
const flag = String.raw`(?:high|low|hh?|ll?|\*+|↑|↓)`;
const multiplier = String.raw`(?:10\^\d+|x1000)`;
const denominator = String.raw`(?:[a-z]+(?:\.[a-z]+)*[23]?|\d+(?:\.\d+)?(?:st|nd|rd|th)? ?[a-z]+\d*)`;
const quotient = String.raw`(?:[a-z]+|${multiplier})?(?:/${denominator})+(?: (?:[a-z]{2,3}|creatinine|\([a-z]{2,8}\)))??`;
const unit = String.raw`(?:${quotient}|${multiplier}|(?:[a-z]+ ?)?%|ph|ratio|fl|pg|mmhg|bpm|kg|cm|mm|seconds?|secs?)`;
const resultStart = new RegExp(`^${measured}`);
const textResult = new RegExp(`^${qualitative}$`, "i");
const wholeUnit = new RegExp(`^${unit}$`, "i");
const comparator = /^[<>≤≥]/;
const historicalValue = new RegExp(String.raw`^${measured}(?:\s*${flag})?$`, "i");
const pair = new RegExp(String.raw`^(${measured})\s*(${unit})\s+(${measured})\s*(${unit})$`, "i");
const standaloneRange = new RegExp(`^${reference}$`, "i");
const tail = new RegExp(
  String.raw`^(?:${flag}(?: |$))?(?:(${unit})(?: ${flag})?(?: |$))?(?:(${reference}|${qualitative})(?: ${flag})?)?$`,
  "i",
);
const extraValue = new RegExp(
  `^(?:${unit} )?(?:${reference} )?${measured}(?: ${unit})?(?: ${reference})?$`,
  "i",
);
const rangeFirst = new RegExp(
  String.raw`^(?:${flag}\s+)?(${reference})\s+(${unit})( \([a-z]{2,8}\)| of total [a-z]+)?$`,
  "i",
);

function rangeKey(raw: string) {
  return unitKey(raw)
    .replace(/^,\s*/, "")
    .replace(/\d+(?:[.,]\d+)*/g, (n) => decimal(n) ?? n)
    .replace(/\s/g, "")
    .replace("or=", "=")
    .replace("≥", ">=")
    .replace("≤", "<=")
    .replace(/–|—|(?<=\d)to/g, "-");
}

function sameValue(result: Result, value: PrintedRow[1], ambiguousPoint: boolean) {
  const printed = result.value;
  if (typeof value === "string" && textKey(value).replace(/^([<>])\s+/, "$1") === printed)
    return true;
  const canonical = decimal(printed, ambiguousPoint);
  return (
    canonical !== undefined &&
    canonical === decimal(String(value).replace(/(?<=\d)\s*(?:HH?|LL?|High|Low|\*+|↑|↓)$/i, ""))
  );
}

function rangeLines(lines: string[], i: number) {
  const ranges: string[] = [];
  for (let j = i + 1; j < lines.length; j++) {
    const line = lines[j]!.trim();
    if (!standaloneRange.test(line)) break;
    ranges.push(line);
  }
  return ranges;
}

/** Require the entire result block so a previous reading or a comment cannot become evidence. */
function parse(
  name: string,
  body: string,
  source: Line,
  lines: string[],
  header: Columns | undefined,
  aligned: boolean,
): Entry {
  const invalid: Entry = { results: [], failure: "L2" };
  const conflict: Entry = { results: [], failure: "L5" };
  const next = lines[source.line]?.trim() ?? "";
  const previous = lines[source.line - 2]?.trim() ?? "";
  if (/^\d{1,2}$/.test(previous) && /^10\s*\//.test(body)) return invalid;
  if (/\d\s*[-–—]$/.test(body) && /^-?\d+([.,]\d+)?$/.test(next)) body += " " + next;
  else if (/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(next)) return invalid;
  const cells = body.split(gap);
  if (
    textResult.test(cells[0]!) &&
    textResult.test(cells[1] ?? "") &&
    fold(cells[0]!) !== fold(cells[1]!)
  ) {
    if (!header || header.reference < 0 || header.result < 0) return invalid;
    if (header.reference < header.result) body = [cells[1], cells[0], ...cells.slice(2)].join("  ");
  }
  const dual = pair.exec(unitKey(body));
  if (dual) {
    if (dual[2] === dual[4]) return conflict;
    if (comparator.test(dual[1]!) || comparator.test(dual[3]!)) return invalid;
    return {
      failure: "L2",
      results: [1, 3].map((i) => ({
        source,
        value: dual[i]!,
        units: [dual[i + 1]!],
        ranges: [],
        dual: true,
      })),
    };
  }
  const [cell] = body.split(gap);
  const count = /^\d+-\d+(?=\s|$)/.exec(body);
  const numeric = resultStart.exec(body);
  const value = count?.[0] ?? numeric?.[0] ?? cell!;
  if (!numeric && (textResult.test(next) || !isTextResult(name, value))) return invalid;
  if (numeric && /^\d+[./-]\d+[./-]\d+$/.test(value)) return invalid;
  const rest = unitKey(body.slice(value.length));
  const fields = tail.exec(rest);
  if (numeric && fields?.[2] && textResult.test(fields[2])) return invalid;
  const reversed = rangeFirst.exec(rest);
  if (!fields && !reversed) return extraValue.test(rest) ? conflict : invalid;
  const printedUnit = fields?.[1] ?? reversed?.[2];
  if (count && printedUnit && !/^\/[hl]pf$/.test(printedUnit)) return invalid;
  const units = printedUnit ? [printedUnit] : [];
  const annotation = reversed?.[3];
  if (annotation) units.push(printedUnit + annotation);
  const range = fields?.[2] ?? reversed?.[1];
  const ranges = rangeLines(lines, source.line - 1);
  if (range) ranges.unshift(range);
  if (comparator.test(value) && printedUnit && !ranges.length && !aligned) return invalid;
  const bare = ranges.map((r) =>
    r
      .replace(/^(?:male|female|men|women|normal|desirable|ref(?:erence)?(?: range)?)\s*:?\s*/i, "")
      .replace(/^\((.*)\)$/, "$1"),
  );
  if (ranges.length > 1) ranges.push(ranges.join(", "), bare.join(", "));
  ranges.push(...bare);
  if (range) {
    for (const u of units) ranges.push(range + " " + u);
    if (annotation) ranges.push(range + annotation);
  }
  return {
    failure: "L2",
    results: [
      {
        source,
        value: textKey(value).replace(/^([<>])\s+/, "$1"),
        units,
        ranges: ranges.map(rangeKey),
        dual: false,
      },
    ],
  };
}

const serial = /^\d+[.)]\s+/;
const inline = new RegExp(String.raw`\s+(?=(?:[<>≤≥]=?\s*)?-?\d|${qualitative}\b)`, "i");

function splitLine(line: string) {
  const text = line.replace(serial, "");
  const at = (gap.exec(text) ?? inline.exec(text))?.index;
  if (!at) return;
  const name = text.slice(0, at).trim();
  if (
    !/\p{L}/u.test(name) ||
    /[<>≤≥=]$/.test(name) ||
    isPopulationRow(name) ||
    /\b(?:age|dob|date|method|reference|range|ckd[- ]epi)\s*:?$/i.test(name)
  )
    return;
  const body = text.slice(at).trim().replace(/^:\s*/, "");
  return { name, body, bareInteger: !gap.test(text) && /^\d+$/.test(body) };
}

function isTextResult(name: string, value: string) {
  return (
    textResult.test(value) ||
    (/^[\p{L} ./()-]+$/u.test(value) &&
      (findMarker(name)?.unit === "text" || findMarker(name, "urine")?.unit === "text"))
  );
}

function hasValue(line: string) {
  const fields = splitLine(line.replace(/\([^()]*\)/g, "").trim());
  return (
    fields &&
    !fields.bareInteger &&
    (resultStart.test(fields.body) || isTextResult(fields.name, fields.body.split(gap)[0]!))
  );
}

function isReportStructure(line: string) {
  return (
    /\b(?:panel|profile|function tests?)$/i.test(line) ||
    /^(?:end of (?:the )?report|page \d+)\b/i.test(line) ||
    /^(?:method(?:ology)?\s*:|\(?ise\b)|\buv\)?$/i.test(line)
  );
}

function joinedName(lines: string[], index: number, name: string) {
  let joined = name;
  for (const offset of [-1, 1]) {
    const part = lines[index + offset]?.trim();
    if (
      !part ||
      !/\p{L}/u.test(part) ||
      standaloneRange.test(part) ||
      hasValue(part) ||
      textResult.test(part) ||
      tableHeader(part) ||
      isReportStructure(part) ||
      /\d+[./-]\d+[./-]\d+/.test(part)
    )
      continue;
    if (hasValue(lines[index + 2 * offset] ?? "")) return;
    joined = offset < 0 ? part + " " + joined : joined + " " + part;
  }
  return joined;
}

type Columns = { result: number; previous: number; reference: number; unit: number };
function tableHeader(line: string): Columns | undefined {
  const result = line.search(/\b(?:result|ergebnis)\b/i);
  const previous = line.search(/\b(?:previous|prior|vorwert)\b/i);
  const reference = line.search(/\b(?:ref(?:erence)?|range|referenzbereich)\b/i);
  const unit = line.search(/\b(?:units?|einheit)\b/i);
  if (!/\b(?:test|analyte|investigation|parameter|untersuchung)\b/i.test(line) && result < 0)
    return;
  if (Math.max(result, previous, reference, unit) < 0) return;
  if (hasValue(line) || /(?:^|\s)[<>≤≥]?\d+(?:[.,]\d+)?(?=\s|$)/.test(line)) return;
  return { result, previous, reference, unit };
}

function inResultColumn({ result, previous, reference, unit }: Columns, position: number) {
  return (
    result >= 0 &&
    position >= result &&
    [previous, reference, unit].every((start) => start <= result || position < start)
  );
}

/** Preserve horizontal offsets so a blank result cannot shift history into its place. */
function currentBlock(raw: string, header: Columns | undefined) {
  if (!header || header.previous < 0) return raw;
  const end = Math.min(
    ...Object.values(header).filter((start) => start > header.previous),
    raw.length,
  );
  if (end <= header.previous || !/\s{2}$/.test(raw.slice(0, header.previous))) return raw;
  const old = raw.slice(header.previous, end).trim();
  if (!historicalValue.test(old)) return raw;
  return raw.slice(0, header.previous) + " ".repeat(end - header.previous) + raw.slice(end);
}

function needsRow(line: string, next: string) {
  const text = line.replace(serial, "").replace(/^(?:sr|s|serum|plasma)\.?\s+/i, "");
  const normalized = normalizeName(text);
  let prefix = "";
  for (const word of normalized.split(" ")) {
    prefix = prefix ? prefix + " " + word : word;
    if (!aliases.has(prefix)) continue;
    const rest = normalized.slice(prefix.length).trim();
    if (!gap.test(text) && text.endsWith(".") && /^[a-z]/.test(rest)) return false;
    return /\d/.test(rest) || /^\s*[<>≤≥]?\s*\d+(?:[.,]\d+)?\s*$/.test(next);
  }
  return false;
}

function blocks(line: string) {
  const boundary = / {4,}|\t+/g;
  for (const match of line.matchAll(boundary)) {
    const right = line.slice(match.index + match[0].length);
    const left = line.slice(0, match.index);
    const second = splitLine(right);
    if (
      second &&
      /\d/.test(left) &&
      needsRow(right, "") &&
      splitLine(left) &&
      !wholeUnit.test(unitKey(second.name))
    )
      return [left, right];
  }
  return [line];
}
const months =
  "january february march april may june july august september october november december".split(
    " ",
  );

const labels = {
  collectedAt: /(?:sample drawn|date taken|prélèvement|collected|collection|entnahme(?:datum)?)/,
  reportedAt:
    /(?:report(?: date| print time| released)|reporting time|reported|befunddatum|édité le)/,
};

function dateOrder(document: string) {
  const orders = new Set<string>();
  for (const d of document.matchAll(/\b(\d{1,2})([./-])(\d{1,2})\2\d{4}\b/g)) {
    const a = Number(d[1]),
      b = Number(d[3]);
    if (a > 12 && a <= 31 && b >= 1 && b <= 12) orders.add("day");
    if (b > 12 && b <= 31 && a >= 1 && a <= 12) orders.add("month");
  }
  return orders.size > 1 ? "conflict" : orders.values().next().value;
}

function dateMatches(pages: readonly string[], field: DateField, iso: string, ambiguous: boolean) {
  if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return false;
  const [year, month, day] = iso.split("-").map(Number) as [number, number, number];
  if (!month || month > 12 || !day || day > new Date(Date.UTC(year, month, 0)).getUTCDate())
    return false;
  let order = dateOrder(pages.join("\n"));
  const pattern = new RegExp(
    String.raw`(?:^[ \t]*| {2,}|\t)(?:(?:date(?: of)?|sample|specimen|final) )?${labels[field].source}(?: (?:date(?: & time)?|time|at|on))?[ \t]*:?[ \t]*(?=\d|[a-z]+ +\d)`,
    "gim",
  );
  let found = false;
  for (const [i, page] of pages.entries()) {
    for (const label of page.matchAll(pattern)) {
      const raw = page.slice(label.index + label[0].length);
      if (/^\d{1,2}:\d{2}\b/.test(raw)) continue;
      if (!matches(raw)) return false;
      if (i < 2) found = true;
    }
  }
  return found;

  function matches(raw: string) {
    if (/^\d{4}-\d\d-\d\d(?:\b|T\d\d:\d\d)/.test(raw)) return raw.startsWith(iso);
    const names = [months[month - 1]!, months[month - 1]!.slice(0, 3)];
    const named = /^([a-z]+)\s+(\d{1,2}),?\s+(\d{4})\b/i.exec(raw);
    if (named)
      return (
        names.includes(named[1]!.toLowerCase()) &&
        Number(named[2]) === day &&
        Number(named[3]) === year
      );
    const d = /^(\d{1,2})([./ -])([a-z]+|\d{1,2})\2(\d{4})\b/i.exec(raw);
    if (!d || Number(d[4]) !== year) return false;
    const a = Number(d[1]),
      b = Number(d[3]);
    if (Number.isNaN(b)) return day === a && names.includes(d[3]!.toLowerCase());
    if (d[2] === ".") return a === day && b === month;
    if (a === b) return a === day && b === month;
    if (!order && ambiguous) order = a === day ? "day" : "month";
    return (
      (order === "day" && a === day && b === month) ||
      (order === "month" && a === month && b === day)
    );
  }
}

function hasLab(page: string, lab: string) {
  const excluded = /^(?:requested by|referred by|(?:ref )?doctor|patient(?: name)?|name|client)\b/i;
  return page.split("\n").some((line) => {
    const text = line.trim();
    if (excluded.test(fold(text))) return false;
    if ((" " + fold(text) + " ").startsWith(" " + lab + " ")) return true;
    const fields = text.split(gap);
    return fields.some(
      (field, i) => fold(field) === lab && !excluded.test(fold(fields[i - 1] ?? "")),
    );
  });
}

/** Adjacent results can occupy separate rows in one table. Distant readings may belong to different visits. */
function conflictingResults(groups: Map<string, Result[]>, ambiguousPoint: boolean) {
  const conflicts = new Set<Result>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const plain = group.filter((r) => !comparator.test(r.value));
    const numeric = plain.some((r) => resultStart.test(r.value));
    const canonical = (r: Result) => decimal(r.value, ambiguousPoint) ?? r.value;
    for (const result of group) {
      if (comparator.test(result.value)) {
        if (numeric) conflicts.add(result);
        continue;
      }
      const { page, line } = result.source;
      if (
        plain.some(
          (other) =>
            (other.source.page !== page || Math.abs(other.source.line - line) !== 1) &&
            canonical(other) !== canonical(result),
        )
      )
        conflicts.add(result);
    }
  }
  return conflicts;
}

/** Reuse the same evidence across alternative reads while keeping ownership local to each read. */
export function preparePrintedCheck(pages: readonly string[]) {
  const byName = new Map<string, Entry>();
  const required: Line[] = [];
  const groups = new Map<string, Result[]>();
  const unsupported = pages.some((page) => devanagari.test(page));
  let point = false;
  const comma = pages.some((page) =>
    /(?:^|[^\d,])(?:\d+,\d{1,2}|0,\d+|\d+,\d{4,})(?![\d,])/.test(page),
  );
  pages.forEach((page, p) => {
    const lines = page.split(/\r?\n/);
    let header: Columns | undefined;
    lines.forEach((raw, i) => {
      const heading = tableHeader(raw);
      if (heading) {
        header = heading;
        return;
      }
      const text = currentBlock(raw, header);
      const parts = blocks(text.trim());
      for (const block of parts) {
        const source = { page: p + 1, line: i + 1 };
        if (needsRow(parts.length === 1 ? raw.trim() : block, lines[i + 1] ?? ""))
          required.push(source);
        const fields = splitLine(block);
        if (!fields || fields.bareInteger || unsupported) continue;
        const name = joinedName(lines, i, fields.name);
        if (!name) continue;
        const id = source.page + ":" + key(name);
        const aligned =
          !!header &&
          inResultColumn(header, text.indexOf(block) + block.length - fields.body.length);
        const entry: Entry =
          header && header.previous >= 0 && !aligned
            ? { results: [], failure: "L2" }
            : parse(fields.name, fields.body, source, lines, header, aligned);
        for (const result of entry.results) {
          if (
            /^[-<>]?(?:\d+\.\d{1,2}|0\.\d+)$/.test(result.value) ||
            (result.ranges.length && /(?:^|[^\d.])0\.\d/.test(fields.body)) ||
            result.ranges.some((r) => /(?:^|[^\d.])0\.\d/.test(r))
          )
            point = true;
          const group = key(name) + "|" + (result.units[0] ?? "");
          const prior = groups.get(group) ?? [];
          prior.push(result);
          groups.set(group, prior);
        }
        const known = byName.get(id);
        if (known) known.results.push(...entry.results);
        else byName.set(id, entry);
      }
    });
  });
  const ambiguousPoint = !point || comma;
  const conflicts = conflictingResults(groups, ambiguousPoint);
  return (read: PrintedRead) => {
    const rejectedRows: { index: number; reason: "text_mismatch"; rule: RowRule }[] = [];
    const rejectedDates: { field: DateField; reason: "text_mismatch"; rule: "L6" }[] = [];
    const used = new Set<Result>();
    const claims = new Map<string, number>();
    const covered = new Set<Line>();
    /** A conflicting first claim must not let a later duplicate reuse a single printed slot. */
    function check([name, value, unit, range, page]: PrintedRow): RowRule | undefined {
      const id = page + ":" + key(name);
      const entry = byName.get(id);
      if (!entry) return "L1";
      const candidates = entry.results;
      const count = (claims.get(id) ?? 0) + 1;
      claims.set(id, count);
      if (!candidates.length) return entry.failure;
      if (count > candidates.length) return "L5";
      const matching = candidates.filter((c) => sameValue(c, value, ambiguousPoint));
      if (!matching.length) return "L2";
      const withUnit = matching.filter((c) =>
        unit === null ? !c.dual : c.units.includes(unitKey(unit)),
      );
      if (!withUnit.length) return matching.every((c) => c.dual) ? "L5" : "L3";
      const withRange = withUnit.filter(
        (c) => range === null || c.ranges.includes(rangeKey(range)),
      );
      if (!withRange.length) return "L4";
      const owner = withRange.find((c) => !used.has(c) && !conflicts.has(c));
      if (!owner) return "L5";
      used.add(owner);
      covered.add(owner.source);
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
          (read.collectedAt && read.reportedAt && read.reportedAt < read.collectedAt) ||
          !dateMatches(pages, field, date, !!read.dateAmbiguous))
      )
        rejectedDates.push({ field, reason: "text_mismatch", rule: "L6" });
    }
    const misses = required
      .filter((l) => !covered.has(l))
      .map((l) => ({ ...l, rule: "R2" as const, reason: "low_coverage" as const }));
    const lab = fold(read.labName ?? "");
    const labNameRemoved =
      read.labName != null && (!lab || unsupported || !hasLab(pages[0] ?? "", lab));
    return { rejectedRows, rejectedDates, misses, labNameRemoved };
  };
}

export function checkPrinted(pages: readonly string[], read: PrintedRead) {
  return preparePrintedCheck(pages)(read);
}
