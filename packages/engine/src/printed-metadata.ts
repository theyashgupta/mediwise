import { cellsOf, columnIndex } from "./printed-columns.js";

type DateField = "collectedAt" | "reportedAt";
const months =
  "january february march april may june july august september october november december".split(
    " ",
  );

const labels = {
  collectedAt: /(?:drawn|coll\.|date taken|prélèvement|collected|collection|entnahme(?:datum)?)/,
  reportedAt:
    /(?:report(?: issued| date| print time| released)|reporting time|reported|befunddatum|édité le)/,
};

function dateOrder(document: string) {
  const orders = new Set<string>();
  for (const line of document.split(/\r?\n/, 4)) {
    if (
      !line.trim() ||
      /\b(?:patient|sample|doctor|collected|reported|test|result)\b|:/i.test(line)
    )
      break;
    if (/(?:,\s*(?:USA|United States)|\b[A-Z]{2} \d{5}(?:-\d{4})?)$/.test(line.trim()))
      orders.add("month");
    if (
      /(?:,\s*India(?:\s*[- ]?\d{6})?$|^\s*India\s*$|\bNABL accredited\b|\+91[ -]\d{5})/i.test(
        line.trim(),
      )
    )
      orders.add("day");
  }
  for (const d of document.matchAll(/\b(\d{1,2})([./-])(\d{1,2})\2(?:\d{4}|\d{2})\b/g)) {
    const a = Number(d[1]),
      b = Number(d[3]);
    if (a > 12 && a <= 31 && b >= 1 && b <= 12) orders.add("day");
    if (b > 12 && b <= 31 && a >= 1 && a <= 12) orders.add("month");
  }
  return orders.size > 1 ? "conflict" : orders.values().next().value;
}

export function dateMatches(
  pages: readonly string[],
  field: DateField,
  iso: string,
  ambiguous: boolean,
) {
  if (!/^\d{4}-\d\d-\d\d$/.test(iso)) return false;
  const [year, month, day] = iso.split("-").map(Number) as [number, number, number];
  if (!month || month > 12 || !day || day > new Date(Date.UTC(year, month, 0)).getUTCDate())
    return false;
  let order = dateOrder(pages.join("\n"));
  const pattern = new RegExp(
    String.raw`(?:^[ \t]*|(?<! ) {2,}|\t)(?:(?:date(?: of)?|sample|specimen|final) )?${labels[field].source}(?: (?:date(?: & time)?|time|at|on))?[ \t]*:?[ \t]*(?=\d|[a-z]+ +\d)`,
    "gim",
  );
  const heading = new RegExp(`^${labels[field].source}(?: date| time)?$`, "i");
  let found = false;
  for (const [i, page] of pages.entries()) {
    const lines = page.split(/\r?\n/);
    for (const [j, line] of lines.entries()) {
      const cells = cellsOf(line);
      const spans = cells.map((c) => ({ start: c.index, end: c.index + c[0].length }));
      if (cells.length <= 16 && cells.some((c) => heading.test(c[0]))) {
        const belowLine = lines[j + 1] ?? "";
        const values = [
          ...belowLine.matchAll(/\S+(?: (?!\d\d?[./-](?:\d\d?|[a-z]+)[./-]\d{2,4}\b)\S+)*/gi),
        ];
        for (const [index, cell] of cells.entries()) {
          if (!heading.test(cell[0])) continue;
          const below = values.filter(
            (c) => columnIndex(spans, c.index, c.index + c[0].length) === index,
          );
          if (below.length !== 1 || !/^\d/.test(below[0]![0]) || /^\d{1,2}:/.test(below[0]![0]))
            continue;
          if (!matches(below[0]![0])) return false;
          if (i < 2) found = true;
        }
      }
      for (const label of line.matchAll(pattern)) {
        const raw = line.slice(label.index + label[0].length).split(/ {2,}|\t/)[0]!;
        if (/\b(?:previous(?:ly)?|prior|last|earlier|archiv\w*|history|old|past)\b/i.test(raw))
          continue;
        if (/^\d{1,2}:\d{2}\b/.test(raw)) continue;
        if (!matches(raw)) return false;
        if (i < 2) found = true;
      }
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
    const compact = /^(\d{1,2})([a-z]+)(\d{4})\b/i.exec(raw);
    if (compact)
      return (
        day === Number(compact[1]) &&
        names.includes(compact[2]!.toLowerCase()) &&
        Number(compact[3]) === year
      );
    const d = /^(\d{1,2})([./ -])([a-z]+|\d{1,2})\2(\d{4}|\d{2})\b/i.exec(raw);
    if (!d || (d[4]!.length === 2 ? 2000 : 0) + Number(d[4]) !== year) return false;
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

export function hasLab(page: string, lab: string) {
  const lines = page
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const line =
    lines[
      /^(?:test report|laboratory (?:report|findings)|page \d+ of \d+)$/i.test(lines[0] ?? "")
        ? 1
        : 0
    ];
  if (
    !line ||
    line.includes(":") ||
    /(?:^|\s{2,})(?:dr\.?|referring|sending facility|requested by|referred by|(?:ref )?doctor|patient(?: name)?|name|client|sample|specimen|registration|package|report)\b/i.test(
      line,
    )
  )
    return false;
  const normalize = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  if (/\b(?:profile|panel|report|package|investigations?|results?)$/i.test(lab)) return false;
  if (
    /^(?:labs?|laborator(?:y|ies)|diagnostics?|pathology|hospital|clinic|medical cent(?:er|re))$/i.test(
      lab,
    )
  )
    return false;
  if (
    !/\b(?:labs?|laborator(?:y|ies)|diagnostics?|pathology|hospital|clinic|medical cent(?:er|re))\b/i.test(
      lab,
    )
  )
    return false;
  if (normalize(line) === lab) return true;
  return line
    .split(/ {2,}|\t+/)
    .some((part) => normalize(part) === lab || normalize(part).startsWith(lab + " - "));
}
