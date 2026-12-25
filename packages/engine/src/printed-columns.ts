type Positions = {
  result: number;
  previous: number;
  reference: number;
  unit: number;
  method: number;
  flag: number;
  time: number;
  control: number;
  absolute: number;
};

export type Columns = Positions & { compact: boolean };

export function tableHeader(line: string): Columns | undefined {
  const differential = /\b(?:differential|dlc)\b.*%.*\babsolute\b/i.test(line);
  const label =
    /^\s*(?:test|analyte|investigation|parameter|untersuchung|measurement|assay|examination|constituent|description|name of (?:the )?test|particulars)\b/i.test(
      line,
    );
  const labels = line.replace(
    /\b(?:previous|prior|last|earlier|baseline|old|control|target|goal|historical)(?: (?:visit|test))? results?\b/gi,
    (match) => " ".repeat(match.length),
  );
  let result = differential
    ? line.indexOf("%")
    : labels.search(
        /\b(?:results?|ergebnis|current|today|observed(?: value)?|present visit|patient(?: value)?|finding|reading)\b/i,
      );
  if (!label && !differential && !/^\s*(?:name\s+)?result\b/i.test(line)) return;
  let previous = line.search(
    /\b(?:previous|prior|vorwert|baseline|last|earlier|history|historical|old)\b/i,
  );
  const dates = [...line.matchAll(/\b(\d\d?)[./-](\d\d?)[./-](\d{4})\b/g)];
  if (dates.length === 2 && result < 0) {
    const stamp = (m: RegExpMatchArray) => Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    dates.sort((a, b) => stamp(b) - stamp(a));
    result = dates[0]!.index!;
    previous = dates[1]!.index!;
  }
  const reference = line.search(
    /\b(?:(?:bio(?:logical)? )?ref(?:erence)?|range|referenzbereich|normal (?:values?|limits?))\b/i,
  );
  const unit = line.search(/\b(?:units?|einheit)\b/i);
  if (/(?:^|\s)[<>≤≥]?\d+(?:[.,]\d+)?(?=\s|$)/.test(line)) return;
  const positions: Positions = {
    result,
    previous,
    reference,
    unit,
    method: line.search(/\b(?:method(?:ology)?|technique)\b/i),
    flag: line.search(/\b(?:flag|indicator|mark)\b/i),
    time: line.search(/\b(?:time|collected|collection|date|sample time)\b/i),
    control: line.search(/\b(?:control|goal|target|cut[ -]?off)\b/i),
    absolute: differential ? line.search(/\babsolute\b/i) : -1,
  };
  if (Object.values(positions).every((position) => position < 0) && !dates.length) return;
  return { ...positions, compact: !/\s{2,}/.test(line.trim()) };
}

type Cell = keyof Positions;

function role(header: Columns, offset: number) {
  let best: Cell | undefined;
  for (const [name, start] of Object.entries(header)) {
    if (typeof start !== "number" || start < 0 || start > offset) continue;
    if (!best || start > header[best]) best = name as Cell;
  }
  return best;
}

/** Keep empty cells at their printed offsets. A prior value must never shift into a vacant result. */
export function resultBlock(header: Columns, body: string, offset: number, nameEnd: number) {
  if (header.result < 0) return;
  if (header.compact) {
    const cells = body.split(/\s{2,}/);
    if (cells.length !== 2 || header.reference < 0 || header.previous >= 0 || header.control >= 0)
      return;
    return (header.reference < header.result ? cells.reverse() : cells).join("  ");
  }
  const special =
    header.previous >= 0 ||
    header.method >= 0 ||
    header.control >= 0 ||
    header.time >= 0 ||
    header.flag >= 0 ||
    header.absolute >= 0;
  const resultFirst = [header.reference, header.unit].every(
    (start) => start < 0 || start > header.result,
  );
  if (!special && resultFirst) {
    const pushed = nameEnd >= header.result - 1 && /\s{2,}/.test(body);
    if (
      role(header, offset) === "result" ||
      pushed ||
      (offset < header.result && offset + 3 >= header.result)
    )
      return body;
    return;
  }
  const cells: Partial<Record<Cell, string>> = {};
  for (const cell of body.matchAll(/\S+(?: \S+)*/g)) {
    const column = role(header, offset + cell.index);
    if (!column || cells[column]) return;
    cells[column] = cell[0];
  }
  const { result, unit, reference, flag, method, time, absolute } = cells;
  if (!result) return;
  if (method && !/^[\p{L}][\p{L}0-9+./() -]*$/u.test(method)) return;
  if (
    time &&
    !/^(?:\d{1,2}[./-](?:[a-z]+|\d{1,2})[./-]\d{2,4} )?\d{1,2}:\d{2}(?::\d{2})?(?: [ap]m)?$/i.test(
      time,
    )
  )
    return;
  if (flag && !/^(?:high|low|hh?|ll?|\*+|↑|↓)$/i.test(flag)) return;
  if (header.absolute >= 0) {
    if (!absolute || !unit) return;
    return result + " %  " + absolute + " " + unit;
  }
  return [result, flag, unit, reference].filter(Boolean).join("  ");
}
