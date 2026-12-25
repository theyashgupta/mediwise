const labels = {
  result:
    /^(?:results?|ergebnis|current(?: result)?|today|observed(?: value)?|present visit|patient(?: value)?|finding|reading|(?:your )?value(?:s|\(s\))?)$/i,
  previous:
    /^(?:(?:previous|prior|past|baseline|last|earlier|history|historical|old|former)(?: (?:result|value|visit|reading))?|vorwert(?: \d+[./-]\d+[./-]\d+)?)$/i,
  reference:
    /^(?:(?:bio(?:logical)? )?ref(?:erence)?(?: (?:interval|range|values?)(?:\/comments)?)?|range|referenzbereich|normal(?: (?:values?|limits?))?|usual limits?|expected values?|desirable)$/i,
  unit: /^(?:units?|einheit)$/i,
  method: /^(?:method(?:ology)?|technique)$/i,
  flag: /^(?:flag|indicator|mark)$/i,
  time: /^(?:time|collected|collection(?: time)?|sample time)$/i,
  control: /^(?:control|goal|target|cut[ -]?off|comparator)(?: (?:result|value))?$/i,
};
type Role = keyof typeof labels | "absolute" | "name";
type Column = { role: Role; start: number; end: number };
export type Columns = { cols: Column[]; compact?: boolean; right?: Columns };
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

function columns(cells: RegExpMatchArray[]): Columns {
  const cols: Column[] = [];
  const dates = cells.slice(1).filter((c) => /^\d\d?[./-]\d\d?[./-]\d{4}$/.test(c[0]));
  const stamp = (s: string) => {
    const [day, month, year] = s.split(/[./-]/).map(Number);
    return Date.UTC(year!, month! - 1, day!);
  };
  const titles = cells.map((c) => c[0].toLowerCase());
  const percent = titles.indexOf("%");
  const differential =
    /^(?:differential(?: count)?|dlc)$/i.test(cells[0]![0]) &&
    percent === 1 &&
    titles.indexOf("absolute", percent + 1) === 2;
  for (const [i, c] of cells.entries()) {
    let role: Role | undefined = i === 0 ? "name" : roles.find((r) => labels[r].test(c[0]));
    if (differential && (i === 1 || i === 2)) role = i === 1 ? "result" : "absolute";
    if (dates.length === 2 && dates.includes(c)) {
      const other = dates.find((d) => d !== c)!;
      if (stamp(c[0]) !== stamp(other[0]))
        role = stamp(c[0]) > stamp(other[0]) ? "result" : "previous";
    }
    if (!role || cols.some((col) => col.role === role)) return { cols: [] };
    cols.push({ role, start: c.index!, end: c.index! + c[0].length });
  }
  return { cols };
}

export function tableHeader(line: string): Columns | undefined {
  if (line.includes(":") || /[.!?]\s*$/.test(line)) return;
  const cells = cellsOf(line);
  if (cells.length === 1 && /^\s*test (?:result reference|reference result)\s*$/i.test(line))
    return { ...columns([...line.matchAll(/\S+/g)]), compact: true };
  if (cells.length < 2 || !/\p{L}/u.test(cells[0]![0])) return;
  const rest = cells.slice(1);
  if (
    rest.some((c) => /^(?:reported|report date|received)$/i.test(c[0])) &&
    rest.some((c) => /^(?:collected|collection)$/i.test(c[0]))
  )
    return;
  const known = rest.some((c) => roles.some((r) => labels[r].test(c[0])));
  if (
    cells.length === 2 &&
    /^normal$/i.test(rest[0]![0]) &&
    !/^(?:analyte|test|investigation|parameter)$/i.test(cells[0]![0])
  )
    return;
  if (
    !known &&
    !(rest[0]![0] === "%" && /^(?:differential(?: count)?|dlc)$/i.test(cells[0]![0])) &&
    !/^(?:test(?: name)?|parameter|investigation|analyte)$/i.test(cells[0]![0])
  )
    return;
  if (/^\s*[<>≤≥]?\d+(?:[.,]\d+)?(?:\s|$)/.test(rest[0]![0])) return;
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
