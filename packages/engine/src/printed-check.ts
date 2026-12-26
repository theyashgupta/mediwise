import { derived, findMarker, markers, normalizeName } from "./catalog/index.js";
import { dateMatches, hasLab } from "./printed-metadata.js";
import { cellsOf, type Columns, tableHeader, tableLine, resultBlock } from "./printed-columns.js";
import {
  isAnnotation,
  isReportStructure,
  isMethod,
  isHistory,
  isPanel,
  nonResultSection,
  specimen,
} from "./printed-sections.js";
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
  panels?: readonly (string | null)[];
  collectedAt?: string | null;
  reportedAt?: string | null;
  dateAmbiguous?: boolean;
  labName?: string | null;
};

type RowRule = "L1" | "L2" | "L3" | "L4" | "L5";
type DateField = "collectedAt" | "reportedAt";
type Line = {
  page: number;
  line: number;
  specimen: string;
  historical: boolean;
  collectionDate?: string;
  grouped: boolean;
};
type Result = {
  source: Line;
  value: string;
  flag?: string;
  units: string[];
  ranges: string[];
  scaled?: boolean;
  dual: boolean;
};
type Entry = { results: Result[]; failure: "L2" | "L5" };

const textKey = (s: string) => s.normalize("NFKC").toLowerCase().trim();
const fold = (s: string) => textKey(s).replace(/\s+/g, " ");
const key = (s: string) => fold(s).replace(/[^\p{L}\p{N}%#+/]/gu, "");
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
const population = String.raw`(?:male|female|men|women|child(?:ren)?|adults?|infants?|neonates?|elderly|[<>]?\s*\d+(?:\s*[-–]\s*\d+)?\s*(?:years?|yrs?|months?|days?)|(?:near )?optimal|borderline(?: high)?|(?:very )?(?:high|low)(?: risk)?|normal|desirable|ref(?:erence)?(?: range)?)`;
const singleRange = String.raw`(?:${population}\s*:?\s*)?(?:\(\s*${interval}\s*\)|${interval}|${limit}(?::\d+)?)`;
const reference = String.raw`${singleRange}(?:,\s+${singleRange})*`;
const qualitative = String.raw`(?:non[ -]?reactive|reactive|negative|positive|absent|present|normal|trace|nil|few|occasional|rare|many|not (?:seen|detected|present)|detected|(?:slightly )?(?:turbid|cloudy)|clear|present \(\++\)|\d\+|\d+:\d+)`;
const flag = String.raw`(?:high|low|hh?|ll?|\*+|↑|↓)`;
const flaggedValue = new RegExp(String.raw`^(?:(${flag})\s*)?(${number})(?:\s*(${flag}))?$`);
const leadingFlag = new RegExp(String.raw`^(${flag})\s*(?=\d)`, "i");
const trailingFlag = new RegExp(`(?:^| )(${flag})(?: |$)`);
const scaleUnit = /^(?:lakhs?|lacs?|thousands?|millions?|x?10\^[36]|x1000)(?:\/|$)/;
const multiplier = String.raw`(?:10\^\d+|x1000)`;
const denominator = String.raw`(?:[a-z]+(?:\.[a-z]+)*[23]?|\d+(?:\.\d+)?(?:st|nd|rd|th)? ?[a-z]+\d*)`;
const quotient = String.raw`(?:[a-z]+|${multiplier})?(?:/${denominator})+(?: (?:[a-z]{2,3}|creatinine|\([a-z]{2,8}\)))??`;
const unit = String.raw`(?:${quotient}|${multiplier}|(?:[a-z]+ ?)?%|ph|ratio|fl|pg|mmhg|bpm|kg|cm|mm|seconds?|secs?)`;
const standaloneValue = new RegExp("^" + measured + "$");
const resultStart = new RegExp(`^${measured}`);
const textResult = new RegExp(`^${qualitative}$`, "i");
const wholeUnit = new RegExp(`^${unit}$`, "i");
const comparator = /^[<>≤≥]/;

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

function printedNumber(
  value: string,
  unit: string | undefined,
  range: string | undefined,
  grouped: boolean,
) {
  if (!/^\d{1,3}[.,]\d{3}$/.test(value)) return value;
  if (
    unit &&
    /^(?:cells?)?\/(?:cumm|cu\.mm|mm3|ul)$/.test(unit) &&
    range &&
    (/^\d{3,}\s*[-–]\s*\d{4,}$/.test(range) ||
      (value.includes(",") &&
        /^\d{1,3}(?:,\d{2,3})+,\d{3}\s*[-–]\s*\d{1,3}(?:,\d{2,3})+,\d{3}$/.test(range)))
  )
    return value.replace(/[.,]/, "");
  if (!grouped && value.includes(",") && range && /\d,\d{1,2}\b/.test(range))
    return decimal(value.replace(",", ".")) ?? value;
  return value;
}

function sameValue(result: Result, value: PrintedRow[1], ambiguousPoint: boolean) {
  const printed = result.value;
  if (
    typeof value === "number" &&
    printed === String(value) &&
    !(ambiguousPoint && /\.\d{3}$/.test(printed))
  )
    return true;
  if (typeof value === "string" && textKey(value).replace(/^([<>])\s+/, "$1") === printed)
    return true;
  const canonical = decimal(printed, ambiguousPoint);
  const claimed = flaggedValue.exec(textKey(String(value)));
  if (claimed?.[1] && claimed[3]) return false;
  const mark = claimed?.[1] ?? claimed?.[3];
  if (mark && mark !== result.flag) return false;
  return canonical !== undefined && canonical === decimal(claimed?.[2] ?? String(value));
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
): Entry {
  const invalid: Entry = { results: [], failure: "L2" };
  const conflict: Entry = { results: [], failure: "L5" };
  const next = lines[source.line]?.trim() ?? "";
  const previous = lines[source.line - 2]?.trim() ?? "";
  if (/^(?:[<>]=?|[≤≥])$/.test(previous)) {
    if (!/^\d/.test(body)) return invalid;
    body = previous + body;
  }
  const continuation = next.replace(/^\((.*)\)$/, "$1");
  if (wholeUnit.test(unitKey(continuation)) && !/\s{2}/.test(next)) {
    const [first, ...rest] = body.split(gap);
    if (rest.length === 0 || (rest.length === 1 && standaloneRange.test(rest[0]!)))
      body = [first, continuation, ...rest].join("  ");
  }
  if (/^\d{1,2}$/.test(previous) && /^10\s*\//.test(body)) return invalid;
  if (/\d\s*[-–—]$/.test(body) && /^-?\d+([.,]\d+)?$/.test(next)) body += " " + next;
  else if (/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(next)) return invalid;
  if (
    header?.cols.some((c) => c.role === "unit") &&
    !header.cols.some((c) => c.role === "previous" || c.role === "control")
  ) {
    body = body.replace(/^(\d+(?:[.,]\d+)?) \1(?=\s{2,})/, "$1");
  }
  if (
    /^(?:blood group|abo(?: group)?)$/i.test(name) &&
    /^(?:ab?|b|o)\s+(?:positive|negative)$/i.test(body)
  )
    body = fold(body);
  const cells = body.split(gap);
  if (
    textResult.test(cells[0]!) &&
    textResult.test(cells[1] ?? "") &&
    fold(cells[0]!) !== fold(cells[1]!)
  ) {
    if (!header?.cols.some((c) => c.role === "reference")) return invalid;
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
        dual: dual[i + 1] !== "%" || !header?.cols.some((c) => c.role === "absolute"),
      })),
    };
  }
  const prefix = leadingFlag.exec(body);
  if (prefix) body = body.slice(prefix[0].length);
  const [cell] = body.split(gap);
  const count = /^\d+\s*-\s*\d+(?=\s|$)/.exec(body);
  if (count && /\s/.test(count[0]) && !header) return invalid;
  const numeric = textResult.test(cell!) ? null : resultStart.exec(body);
  const value = count?.[0] ?? numeric?.[0] ?? cell!;
  if (source.grouped && /,/.test(value) && !/^\d{1,3}(?:,\d{2,3})*,\d{3}$/.test(value))
    return invalid;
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
  if (count && header && !range) return invalid;
  const ranges = rangeLines(lines, source.line - 1);
  if (range) ranges.unshift(range);
  if (comparator.test(value) && printedUnit && !ranges.length && !header) return invalid;
  const bare = ranges.map((r) =>
    r
      .replace(/^(?:male|female|men|women|normal|desirable|ref(?:erence)?(?: range)?)\s*:?\s*/i, "")
      .replace(/^\((.*)\)$/, "$1"),
  );
  if (ranges.length > 1) {
    const joined = ranges.join(", ");
    ranges.length = 0;
    ranges.push(joined);
    if (!header) ranges.push(...bare, bare.join(", "));
  } else ranges.push(...bare);
  if (range && ranges[0] === range) {
    for (const u of units) ranges.push(range + " " + u);
    if (annotation) ranges.push(range + annotation);
  }
  return {
    failure: "L2",
    results: [
      {
        source,
        value: printedNumber(
          textKey(value).replace(/^([<>])\s+/, "$1"),
          printedUnit,
          range,
          source.grouped,
        ),
        flag: prefix?.[1]?.toLowerCase() ?? trailingFlag.exec(rest)?.[1],
        scaled:
          !!printedUnit &&
          scaleUnit.test(printedUnit) &&
          (!!header || gap.test(body) || /count|cytes|phils|platelet|\b[wr]bc\b/i.test(name)),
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
  const overflow = /\)\s(?=[<>≤≥]?\d+(?:[.,]\d+)?\s{2,})/.exec(text);
  const at =
    overflow && !gap.test(text.slice(0, overflow.index))
      ? overflow.index + 1
      : (gap.exec(text) ?? inline.exec(text))?.index;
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
    (/^(?:abo|blood|rh)\b/i.test(name) &&
      /^(?:a|b|ab|o)(?: (?:positive|negative))?$/i.test(value)) ||
    (/^peripheral smear\b/i.test(name) && /^[\p{L} .,()-]+$/u.test(value)) ||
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

function joinedName(lines: string[], index: number, name: string) {
  const fraction = /^(?:total|direct|indirect|free|conjugated|unconjugated|bound)$/i;
  if (fraction.test(name)) {
    const indent = lines[index]!.search(/\S/);
    if (indent <= 0) return;
    for (let i = index - 1; i >= Math.max(0, index - 8); i--) {
      const prev = lines[i]!;
      if (!prev.trim()) return;
      if (prev.search(/\S/) < indent) {
        if (
          !isReportStructure(prev.trim()) &&
          !tableHeader(prev) &&
          !hasValue(prev) &&
          !fraction.test(prev.trim())
        )
          return prev.trim() + " " + name;
        return;
      }
      if (prev.search(/\S/) !== indent || !fraction.test(splitLine(prev.trim())?.name ?? ""))
        return;
    }
    return;
  }
  let joined = name;
  for (const offset of [-1, 1]) {
    let part = lines[index + offset]?.trim();
    if (
      offset < 0 &&
      part === "" &&
      fraction.test(lines[index - 2]?.trim() ?? "") &&
      !hasValue(lines[index - 3] ?? "")
    )
      return;
    if (
      part &&
      /^method(?:ology)?\s*:/i.test(part) &&
      /\b(?:hdl|ldl|vldl|ionized|free|total)\b/i.test(part)
    )
      return;
    const qualifier =
      part &&
      (/^\(ise\s+ioni[sz]ed\)$/i.test(part) ||
        /^(?:urine \d+\s*h(?:ours?|rs?)?|dihydroxy \d+,\d+)$/i.test(part));
    part = part?.replace(/^(\([^)]+\))\s+(?:enzymatic|kinetic|colorimetric|assay|uv)\b.*$/i, "$1");
    if (
      !part ||
      !/\p{L}/u.test(part) ||
      standaloneRange.test(part) ||
      wholeUnit.test(unitKey(part.replace(/^\((.*)\)$/, "$1"))) ||
      (!qualifier && (hasValue(part) || (gap.test(part) && /\d/.test(part)))) ||
      textResult.test(part) ||
      tableHeader(part)?.cols.length ||
      (!qualifier && isReportStructure(part)) ||
      /\d+[./-]\d+[./-]\d+/.test(part)
    )
      continue;
    if (tableHeader(part) || hasValue(lines[index + 2 * offset] ?? "")) return;
    if (
      !qualifier &&
      !/^(?:\([^)]+\)|(?:hdl|ldl|vldl)(?:\s+direct| \(ref\. \d+\))?|reverse|fetal|corrected|bioavailable|spot(?: urine)?|urinary|urine:?|24[ -]?hour urine|pleural fluid|1,25[- ]dihydroxy|corpuscular|clearance|receptor antibody|capacity \([a-z]+\)|ca \d+|f)$/i.test(
        part,
      ) &&
      !fraction.test(part)
    )
      return;
    joined = offset < 0 ? part + " " + joined : joined + " " + part;
  }
  return joined;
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
/** Adjacent results can occupy separate rows in one table. Distant readings may belong to different visits. */
function conflictingResults(
  groups: Map<string, Result[]>,
  ambiguousPoint: boolean,
  bySpecimen = false,
) {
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
            (!bySpecimen || other.source.specimen === result.source.specimen) &&
            (other.source.page !== page ||
              Math.abs(other.source.line - line) !== 1 ||
              other.source.collectionDate !== result.source.collectionDate) &&
            canonical(other) !== canonical(result),
        )
      )
        conflicts.add(result);
    }
  }
  return conflicts;
}

/** Bound the cache to the report so alternative reads can reuse normalized fields. */
function normalizer(normalize: (s: string) => string) {
  const values = new Map<string, string>();
  return (s: string) => {
    const known = values.get(s);
    if (known !== undefined) return known;
    const result = normalize(s);
    if (values.size < 1024) values.set(s, result);
    return result;
  };
}

/** A replacement table must not inherit column positions from the last one. */
function unknownHeader(line: string, smear: boolean) {
  if (!gap.test(line.trim()) || isAnnotation(line) || hasValue(line) || /[.!?]$/.test(line)) return;
  const cells = cellsOf(line);
  if (
    cells.length === 2 &&
    (/^(?:non|direct)$/i.test(cells[1]![0]) ||
      (smear && /^(?:rbc|wbc|platelets)$/i.test(cells[0]![0])))
  )
    return;
  if (
    cells.length >= 2 &&
    cells.every((c) => /^[\p{L}][\p{L}\d .()/-]*$/u.test(c[0])) &&
    !/\d/.test(cells[0]![0])
  )
    return { cols: [] };
}

function indexPages(pages: readonly string[]) {
  const unreadable = new Set<string>();
  const byName = new Map<string, Entry>();
  const required: Line[] = [];
  const observed = new Map<Line, string>();
  const groups = new Map<string, Result[]>();
  const unsupported = pages.some((page) => devanagari.test(page));
  let point = false;
  const comma = pages.some((page) =>
    /(?:^|[^\d,])(?:\d+,\d{1,2}|0,\d+|\d+,\d{4,})(?![\d,])/.test(page),
  );
  pages.forEach((page, p) => {
    const lines = page.split(/\r?\n/);
    let header: Columns | undefined;
    let excluded = false;
    let historical = false;
    const grouped =
      /\b\d{1,3}(?:(?:,\d{2,3})+,\d{3}\b|,\d{3}\s+(?:cells?)?\/(?:cumm|cu\.mm|mm3|ul)\b)/i.test(
        page,
      );
    let sample = specimen(null);
    let smear = false;
    lines.forEach((raw, i) => {
      const line = raw.trim();
      const candidate = tableLine(raw, !!header);
      const invalidated = candidate === "blocked";
      const heading: Columns | undefined = invalidated
        ? undefined
        : (candidate ?? unknownHeader(raw, smear));
      if (invalidated) header = { cols: [] };
      const requiresRow =
        invalidated ||
        needsRow(line, lines[i + 1] ?? "") ||
        (header?.cols.length === 0 &&
          !heading &&
          cellsOf(line)
            .slice(1)
            .some((cell) => standaloneValue.test(cell[0])));
      const recordUnreadable = () => {
        const fields = splitLine(line);
        if (fields && hasValue(line)) unreadable.add(key(fields.name));
        if (requiresRow && !historical && !excluded)
          required.push({ page: p + 1, line: i + 1, specimen: sample, historical, grouped });
      };
      if (!heading && isAnnotation(line) && !hasValue(line)) return recordUnreadable();
      if (isHistory(line)) {
        historical = true;
        if (heading) header = heading;
        return;
      }
      if (
        !heading &&
        /^(?:(?:positive|negative|assay) control|control(?: value| sample)?|normal pool|cut[ -]?off)\b/i.test(
          line,
        ) &&
        hasValue(line)
      )
        return;
      if (
        (/\bquality control\b/i.test(line) || (!heading && nonResultSection(line))) &&
        !hasValue(line)
      ) {
        excluded = true;
        return;
      }
      if (
        isPanel(line, excluded || historical) ||
        (/^24[ -]?h(?:rs?|ours?)? urine$/i.test(line) && tableHeader(lines[i + 1] ?? ""))
      ) {
        excluded = false;
        historical = false;
        sample = specimen(line);
        smear = /^peripheral (?:blood )?smear$/i.test(line);
      }
      if (
        excluded ||
        (!heading &&
          isMethod(line) &&
          !(hasValue(line) && /^(?:calculated|enzymatic|kinetic) [a-z]/i.test(line)))
      )
        return recordUnreadable();
      if (heading) {
        header = heading;
        if (!requiresRow) return;
      }
      const boundary = header?.right?.cols[0]?.start;
      if (
        boundary !== undefined &&
        cellsOf(raw).some((c) => c.index < boundary && c.index + c[0].length > boundary)
      )
        return recordUnreadable();
      const parts =
        boundary === undefined
          ? header
            ? [line]
            : blocks(line)
          : [raw.slice(0, boundary).trim(), raw.slice(boundary).trim()];
      for (const [part, block] of parts.entries()) {
        if (!block) continue;
        const columns = part ? header?.right : header;
        const fields = splitLine(block);
        const mapped =
          fields && columns
            ? resultBlock(
                columns,
                fields.body,
                raw.indexOf(block, part ? boundary : 0) + block.length - fields.body.length,
              )
            : undefined;
        const body = columns ? mapped?.body : fields?.body;
        const source: Line = {
          page: p + 1,
          line: i + 1,
          specimen: sample,
          historical,
          grouped,
          collectionDate: mapped?.time?.match(/^\d{1,2}[./-]\S+/)?.[0],
        };
        if (!historical && (parts.length === 1 ? requiresRow : needsRow(block, lines[i + 1] ?? "")))
          required.push(source);
        if (!fields || fields.bareInteger || unsupported) continue;
        const name =
          smear && !/^peripheral smear/i.test(fields.name)
            ? "Peripheral Smear " + fields.name
            : joinedName(lines, i, fields.name);
        if (!name) {
          if (
            hasValue(block) &&
            (columns ||
              [lines[i - 1], lines[i + 1]].some(
                (part) => part && gap.test(part.trim()) && !hasValue(part),
              ))
          ) {
            unreadable.add(key(fields.name));
          }
          continue;
        }
        const id = source.page + ":" + key(name);
        const entry: Entry = body
          ? parse(name, body, source, lines, columns)
          : { results: [], failure: "L2" };
        if (!historical && entry.results.length) observed.set(source, key(name));
        if (columns && !entry.results.length && hasValue(block)) {
          unreadable.add(key(name));
          const value = fields.body.split(gap)[0]!;
          if (
            !historical &&
            !fields.name.endsWith(":") &&
            (standaloneValue.test(value) || textResult.test(value))
          )
            observed.set(source, key(name));
        }
        for (const result of entry.results) {
          if (
            /^[-<>]?(?:\d+\.\d{1,2}|0\.\d+)$/.test(result.value) ||
            (result.ranges.length && /(?:^|[^\d.])0\.\d/.test(fields.body)) ||
            result.ranges.some((r) => /(?:^|[^\d.])0\.\d/.test(r))
          )
            point = true;
          const keys = [key(name) + "|" + (result.units[0] ?? "")];
          if (source.collectionDate) keys.push(key(name));
          for (const group of keys) {
            const prior = groups.get(group) ?? [];
            prior.push(result);
            groups.set(group, prior);
          }
        }
        if (/^eGFR$/i.test(name)) {
          const note = (lines[i + 1]?.trim() || lines[i + 2]?.trim()) ?? "";
          const equations = [
            ...note.matchAll(/\b(?:CKD[- ]EPI(?: (?:2009|2021))?|MDRD|Cockcroft[- ]Gault)\b/gi),
          ];
          const equation = equations[0];
          if (
            equations.length === 1 &&
            equation &&
            /\begfr is calculated (?:with|using|by)\b/i.test(note)
          )
            byName.set(source.page + ":" + key(name + " " + equation[0]), entry);
        }
        const known = byName.get(id);
        if (known) known.results.push(...entry.results);
        else byName.set(id, entry);
      }
    });
  });
  const tracked = new Set(required);
  for (const [source, name] of observed) {
    if (unreadable.has(name) && !tracked.has(source)) required.push(source);
  }
  const ambiguousPoint = !point || comma;
  const conflicts = conflictingResults(groups, ambiguousPoint);
  const specimenConflicts = conflictingResults(groups, ambiguousPoint, true);
  return {
    byName,
    required,
    unsupported,
    ambiguousPoint,
    conflicts,
    specimenConflicts,
    unreadable,
  };
}

/** Reuse the same evidence across alternative reads while keeping ownership local to each read. */
export function preparePrintedCheck(pages: readonly string[]) {
  const {
    byName,
    required,
    unsupported,
    ambiguousPoint,
    conflicts,
    specimenConflicts,
    unreadable,
  } = indexPages(pages);
  const claimName = normalizer(key);
  const claimUnit = normalizer(unitKey);
  const claimRange = normalizer(rangeKey);
  const metadata = new Map<string, boolean>();
  function cached(key: string, compute: () => boolean) {
    if (!metadata.has(key)) metadata.set(key, compute());
    return metadata.get(key)!;
  }
  return (read: PrintedRead) => {
    const rejectedRows: { index: number; reason: "text_mismatch"; rule: RowRule }[] = [];
    const rejectedDates: { field: DateField; reason: "text_mismatch"; rule: "L6" }[] = [];
    const used = new Set<Result>();
    const claims = new Map<string, number>();
    const covered = new Set<Line>();
    /** A conflicting first claim must not let a later duplicate reuse a single printed slot. */
    function check(
      [name, value, unit, range, page]: PrintedRow,
      index: number,
    ): RowRule | undefined {
      const normalized = claimName(name);
      const id = page + ":" + normalized;
      const entry = byName.get(id);
      if (!entry) return "L1";
      const panel = read.panels?.[index];
      if (read.panels && panel === undefined) return "L1";
      const candidates =
        panel === undefined
          ? entry.results
          : entry.results.filter((r) => r.source.specimen === specimen(panel));
      const claimId = panel === undefined ? id : id + "|" + specimen(panel);
      const count = (claims.get(claimId) ?? 0) + 1;
      claims.set(claimId, count);
      if (!candidates.length) return entry.failure;
      if (count > candidates.length) return "L5";
      const matching = candidates.filter((c) => sameValue(c, value, ambiguousPoint));
      if (!matching.length) return "L2";
      const withUnit = matching.filter((c) =>
        unit === null ? !c.dual && !c.scaled : c.units.includes(claimUnit(unit)),
      );
      if (!withUnit.length) return matching.every((c) => c.dual) ? "L5" : "L3";
      const withRange = withUnit.filter(
        (c) => range === null || c.ranges.includes(claimRange(range)),
      );
      if (!withRange.length) return "L4";
      const ordered =
        candidates.length > 1 &&
        candidates.some((c) => c.value !== candidates[0]!.value) &&
        read.rows.filter(
          (r, i) =>
            r[4] === page &&
            claimName(r[0]) === normalized &&
            (panel === undefined || specimen(read.panels![i]!) === specimen(panel)),
        ).length === candidates.length;
      if (ordered && !withRange.includes(candidates[count - 1]!)) return "L5";
      const blocked = read.panels ? specimenConflicts : conflicts;
      const owner = withRange.find((c) => !c.source.historical && !used.has(c) && !blocked.has(c));
      if (!owner) return "L5";
      used.add(owner);
      if (unreadable.has(normalized)) return "L5";
      covered.add(owner.source);
    }
    read.rows.forEach((row, index) => {
      const rule = check(row, index);
      if (rule) rejectedRows.push({ index, reason: "text_mismatch", rule });
    });
    const unambiguous = (field: DateField, date: string) =>
      cached(field + date + false, () => dateMatches(pages, field, date, false));
    const disclosed = !!(
      read.dateAmbiguous &&
      read.collectedAt &&
      read.reportedAt &&
      (unambiguous("collectedAt", read.collectedAt) || unambiguous("reportedAt", read.reportedAt))
    );
    for (const field of ["collectedAt", "reportedAt"] as const) {
      const date = read[field];
      if (
        date != null &&
        (unsupported ||
          (read.collectedAt && read.reportedAt && read.reportedAt < read.collectedAt) ||
          !cached(field + date + disclosed, () => dateMatches(pages, field, date, disclosed)))
      )
        rejectedDates.push({ field, reason: "text_mismatch", rule: "L6" });
    }
    const misses = required
      .filter((l) => !covered.has(l))
      .map(({ page, line }) => ({
        page,
        line,
        rule: "R2" as const,
        reason: "low_coverage" as const,
      }));
    const lab = fold(read.labName ?? "");
    const labNameRemoved =
      read.labName != null &&
      (!lab || unsupported || !cached("lab:" + lab, () => hasLab(pages[0] ?? "", lab)));
    return { rejectedRows, rejectedDates, misses, labNameRemoved };
  };
}

export function checkPrinted(pages: readonly string[], read: PrintedRead) {
  return preparePrintedCheck(pages)(read);
}
