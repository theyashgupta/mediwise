const labels = {
  result:
    /^(?:result|ergebnis|current(?: result)?|today|observed(?: value)?|present visit|patient(?: value)?|finding|reading|(?:your )?value|test (?:value|result))$/i,
  previous:
    /^(?:(?:previous|prior|past|baseline|last|earlier|history|historical|old|former)(?: (?:(?:test |observed )?value|result|visit|reading))?|vorwert(?: \d+[./-]\d+[./-]\d+)?)$/i,
  reference:
    /^(?:(?:bio(?:logical)? )?ref(?:erence)?(?: (?:int|interval|range|value)(?:\/comments)?)?|range|referenzbereich|normal (?:value|limit|range)|usual limit|expected (?:value|range)|desirable)$/i,
  unit: /^(?:unit|einheit|uom)$/i,
  method: /^(?:method(?:ology)?|technique)$/i,
  flag: /^(?:flag|indicator|mark)$/i,
  time: /^(?:time|collected|collection(?: time)?|sample time)$/i,
  control: /^(?:control|goal|target|cut[ -]?off|comparator)(?: (?:result|value))?$/i,
};
type Role = keyof typeof labels | "absolute" | "name";
type Column = { role: Role; start: number; end: number };
export type Columns = {
  cols: Column[];
  compact?: boolean;
  right?: Columns;
};
const roles = Object.keys(labels) as (keyof typeof labels)[];
export const cellsOf = (line: string) => [...line.matchAll(/\S+(?: \S+)*/g)];

/** A cell must overlap one label, or fit entirely on one side of the gap between labels. */
export function columnIndex(
  cols: readonly { start: number; end: number }[],
  start: number,
  end: number,
) {
  const overlaps = cols.flatMap((c, i) => (start < c.end && end > c.start ? [i] : []));
  if (overlaps.length) return overlaps.length === 1 ? overlaps[0]! : -1;
  if (!cols.length || end <= cols[0]!.start || start >= cols[cols.length - 1]!.end) return -1;
  return cols.findIndex(
    (c, i) =>
      (!i || start >= (cols[i - 1]!.end + c.start) / 2) &&
      (i === cols.length - 1 || end <= (c.end + cols[i + 1]!.start) / 2),
  );
}

function normalizeLabel(label: string) {
  return label
    .toLowerCase()
    .replace(/\./g, " ")
    .trim()
    .replace(/ +/g, " ")
    .replace(/\b(result|value|range|interval|unit|limit|remark)(?:s\b|\(s\))/g, "$1");
}

function roleOf(label: string) {
  const normalized = normalizeLabel(label);
  return roles.find((r) => labels[r].test(normalized) || labels[r].test(label));
}

function columns(cells: RegExpMatchArray[]): Columns {
  const cols: Column[] = [];
  const dates = cells.slice(1).filter((c) => /^\d\d?[./-]\d\d?[./-]\d{4}$/.test(c[0]));
  if (dates.length && !dates.some((c) => Number.parseInt(c[0], 10) > 12)) return { cols: [] };
  const stamp = (s: string) => {
    const [day, month, year] = s.split(/[./-]/).map(Number);
    const date = Date.UTC(year!, month! - 1, day!);
    return new Date(date).getUTCMonth() === month! - 1 ? date : NaN;
  };
  const titles = cells.map((c) => c[0].toLowerCase());
  const percent = titles.indexOf("%");
  const differential =
    /^(?:differential(?: count)?|dlc)$/i.test(cells[0]![0]) &&
    percent === 1 &&
    titles.indexOf("absolute", percent + 1) === 2;
  for (const [i, c] of cells.entries()) {
    let role: Role | undefined = i === 0 ? "name" : roleOf(c[0]);
    if (differential && (i === 1 || i === 2)) role = i === 1 ? "result" : "absolute";
    if (dates.length === 2 && dates.includes(c)) {
      const other = dates.find((d) => d !== c)!;
      if (!Number.isFinite(stamp(c[0]))) return { cols: [] };
      if (stamp(c[0]) !== stamp(other[0]))
        role = stamp(c[0]) > stamp(other[0]) ? "result" : "previous";
    }
    if (!role || cols.some((col) => col.role === role)) return { cols: [] };
    cols.push({ role, start: c.index!, end: c.index! + c[0].length });
  }
  return { cols };
}

export function tableHeader(line: string, underHeader = false): Columns | undefined {
  const candidate = tableLine(line, underHeader);
  return candidate === "blocked" ? undefined : candidate;
}

/** Readings mistaken for headings in older reports can only veto a claim. */
export function tableLine(line: string, underHeader = false): Columns | "blocked" | undefined {
  const cells = cellsOf(line);
  if (cells.length === 1 && /^\s*test (?:result reference|reference result)\s*$/i.test(line))
    return { ...columns([...line.matchAll(/\S+/g)]), compact: true };
  if (cells.length < 2) {
    if (underHeader && cells.length && (roleOf(cells[0]![0]) || /^visit$/i.test(cells[0]![0])))
      return { cols: [] };
    return;
  }
  const first = cells[0]![0];
  const secondCell = cells[1]![0];
  if (
    secondCell.toLowerCase() === "present" &&
    !/^(?:test(?: name)?|parameter|investigation|analyte)$/i.test(first)
  )
    return "blocked";
  if (cells.slice(2).some((cell) => cell[0].toLowerCase() === "present")) return { cols: [] };
  const roleWord =
    /\b(?:results?|values?|units?|reference|ref|ranges?|previous|current|observed|prior|control|target|goal|remarks?|visit|uom|flag|method|baseline|reading|collected|collection|time)\b/i;
  const continuation =
    roleOf(first) ||
    /^(?:visit|present|results?|values?|previous|control|units?|reference|range)\b/i.test(first);
  if (
    !continuation &&
    !/^(?:test(?: name)?|parameter|investigation|analyte)$/i.test(first) &&
    !cells
      .slice(1)
      .some((c) => roleOf(c[0]) || roleWord.test(c[0]) || /^\d\d?[./-]\d\d?[./-]\d{4}$/.test(c[0]))
  )
    return;
  if (
    !first.endsWith(":") &&
    /^[<>≤≥]?\d/.test(secondCell) &&
    !/^\d\d?[./-]\d\d?[./-]\d{4}$/.test(secondCell)
  )
    return "blocked";
  if (!/\p{L}/u.test(first) || continuation) return { cols: [] };
  const second = cells.findIndex(
    (c, i) => i > 1 && c[0].toLowerCase() === cells[0]![0].toLowerCase(),
  );
  if (second > 0) {
    const left = columns(cells.slice(0, second));
    const right = columns(cells.slice(second));
    if (!left.cols.length || !right.cols.length) return { cols: [] };
    return { ...left, right };
  }
  return columns(cells);
}

export function resultBlock(header: Columns, body: string, offset: number) {
  const { cols } = header;
  if (!cols.some((c) => c.role === "result")) return;
  const cells: Partial<Record<Role, string>> = {};
  for (const [i, cell] of cellsOf(body).entries()) {
    const start = offset + cell.index;
    const column =
      cols[header.compact ? i + 1 : columnIndex(cols, start, start + cell[0].length)]?.role;
    if (!column || column === "name" || cells[column]) return;
    cells[column] = cell[0];
  }
  const { result, unit, reference, flag, method, time, absolute } = cells;
  if (!result || (!reference && (header.compact || /^\d+\s*-\s*\d+$/.test(result)))) return;
  if (unit && /^\d+(?:[.,]\d+)?$/.test(unit)) return;
  if (method && !/^[\p{L}][\p{L}0-9+./() -]*$/u.test(method)) return;
  if (
    time &&
    !/^(?:\d{1,2}[./-](?:[a-z]+|\d{1,2})[./-]\d{2,4} )?(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?: [ap]m)?$/i.test(
      time,
    )
  )
    return;
  if (flag && !/^(?:high|low|hh?|ll?|\*+|↑|↓)$/i.test(flag)) return;
  if (cols.some((c) => c.role === "absolute")) {
    if (!absolute || !unit) return;
    return { body: result + " %  " + absolute + " " + unit, time };
  }
  return { body: [result, flag, unit, reference].filter(Boolean).join("  "), time };
}
