import { expect, test } from "vitest";
import { preparePrintedCheck, type PrintedRead, type PrintedRow } from "./printed-check.js";

type Field = "collectedAt" | "reportedAt" | "labName";
type Metadata = Omit<PrintedRead, "rows">;
type LayoutRow = { class: string; panel: string | null; row: PrintedRow };
type Layout = Required<Metadata> & {
  note: string;
  pages: string[][];
  rows: LayoutRow[];
  wrongRows: (LayoutRow & { why: string; replaces: number | null })[];
  wrongReads: (Metadata & { class: string; why: string; target: Field })[];
};

declare const console: { table(data: unknown): void };

const files = import.meta.glob(["../fixtures/printed-layouts/*.json"], {
  eager: true,
  query: "?raw",
  import: "default",
});

function counts() {
  return {
    trueRows: 0,
    trueAccepted: 0,
    permitted: 0,
    wrong: 0,
    wrongAccepted: 0,
    rejectedProven: 0,
    rejectedBlind: 0,
    noR2: 0,
    trueReads: 0,
    trueReadsAccepted: 0,
  };
}

const layouts = Object.keys(files)
  .sort()
  .map((path) => {
    const file = path
      .split("/")
      .at(-1)!
      .replace(/\.json$/, "");
    const layout: Layout = JSON.parse(files[path]!);
    const prepared = preparePrintedCheck(layout.pages.map((page) => page.join("\n")));
    const { collectedAt, reportedAt, dateAmbiguous, labName } = layout;
    const truth = { collectedAt, reportedAt, dateAmbiguous, labName };
    function check(items: LayoutRow[], metadata: Metadata = truth) {
      const read = {
        ...metadata,
        rows: items.map((item) => item.row),
        panels: items.map((item) => item.panel),
      };
      return prepared(read);
    }
    return { file, layout, truth, check };
  });

type Result = ReturnType<ReturnType<typeof preparePrintedCheck>>;

function rejects(result: Result, field: Field) {
  return field === "labName"
    ? result.labNameRemoved
    : result.rejectedDates.some((d) => d.field === field);
}

function rejected(result: Result, index: number) {
  return result.rejectedRows.some((r) => r.index === index);
}

const scaleUnit = /lakhs?|thousand|million|10\^[36]/i;

function* permittedRows(
  [name, value, unit, range, page]: PrintedRow,
  lines: string[],
): Generator<PrintedRow> {
  if (unit !== null && !scaleUnit.test(unit)) yield [name, value, null, range, page];
  if (range !== null) yield [name, value, unit, null, page];
  if (typeof value !== "number") return;
  for (const line of lines) {
    const [label, ...cells] = line.trim().split(/\s{2,}/);
    if (label !== name) continue;
    const match =
      /^(?:(High|Low|H|L|↑|↓|\*+)\s*)?(\d+(?:\.\d+)?)(?:\s*(High|Low|H|L|↑|↓|\*+))?(?:\s|$)/.exec(
        cells.join(" "),
      );
    if (!match || Number(match[2]) !== value) continue;
    if (match[1] || match[3]) {
      yield [name, match[0].trim(), unit, range, page];
      return;
    }
  }
}

function duplicate(rows: LayoutRow[], item: LayoutRow) {
  return rows.some(
    ({ panel, row }) => panel === item.panel && row.every((v, i) => v === item.row[i]),
  );
}

/** Compare the same page and line, including repeated misses for side-by-side results. */
function addsMiss(before: Result, after: Result) {
  const remaining = before.misses.slice();
  for (const miss of after.misses) {
    const index = remaining.findIndex((m) => m.page === miss.page && m.line === miss.line);
    if (index < 0) return true;
    remaining.splice(index, 1);
  }
  return false;
}

test("the printed check accepts the recorded rows and report fields for each layout", () => {
  const table: Record<string, ReturnType<typeof counts>> = {};
  const acceptedWrong: string[] = [];
  const rejectedTrue: string[] = [];
  const rejectedFields: string[] = [];
  let reports = 0;
  for (const { file, layout, check, truth } of layouts) {
    const { rows } = layout;
    const result = check(rows);
    if (!result.rejectedRows.length && !result.misses.length && !result.rejectedDates.length)
      reports++;
    for (const [index, item] of rows.entries()) {
      const stats = (table[item.class] ??= counts());
      stats.trueRows++;
      if (rejected(result, index)) rejectedTrue.push(`${file} [${index}] ${item.row[0]}`);
      else stats.trueAccepted++;
      for (const row of permittedRows(item.row, layout.pages[item.row[4] - 1]!)) {
        const allowed = check(rows.with(index, { ...item, row }));
        if (!rejected(result, index))
          expect(rejected(allowed, index), file + " / " + row[0]).toBe(false);
        if (!rejected(allowed, index)) stats.permitted++;
      }
      if (!addsMiss(result, check(rows.toSpliced(index, 1)))) stats.noR2++;
    }
    const reportClass = rows.find((item) => item.class !== "plain")!.class;
    const fields = table[reportClass]!;
    for (const field of ["collectedAt", "reportedAt", "labName"] as const) {
      if (truth[field] === null) continue;
      fields.trueReads++;
      if (!rejects(result, field)) fields.trueReadsAccepted++;
      else rejectedFields.push(file + " / " + field);
    }
    function record(item: { class: string; why: string }, accepted: boolean) {
      const stats = (table[item.class] ??= counts());
      stats.wrong++;
      if (accepted) {
        stats.wrongAccepted++;
        acceptedWrong.push(file + " / " + item.why);
      }
      return stats;
    }
    for (const item of layout.wrongRows) {
      const { replaces } = item;
      const repeated = duplicate(rows, item);
      const index = replaces ?? rows.length;
      const changed = replaces === null ? [...rows, item] : rows.with(replaces, item);
      const together = check(changed);
      const alternative = repeated
        ? !rejected(check([...rows, item]), rows.length)
        : !rejected(check([item], {}), 0);
      const accepted = alternative || !rejected(together, index);
      const stats = record(item, accepted);
      if (!accepted) {
        if (replaces !== null && !rejected(result, replaces)) stats.rejectedProven++;
        else stats.rejectedBlind++;
      }
    }
    for (const item of layout.wrongReads) {
      const { target } = item;
      const change: Metadata = { [target]: item[target] };
      if (item.dateAmbiguous !== undefined) change.dateAmbiguous = item.dateAmbiguous;
      const alone = check([], change);
      const together = check(rows, { ...truth, ...change });
      record(item, !rejects(alone, target) || !rejects(together, target));
    }
  }
  console.table(table);
  expect(Object.values(table).reduce((sum, stats) => sum + stats.wrongAccepted, 0)).toBe(0);
  expect(acceptedWrong).toEqual([]);
  expect(table).toEqual({
    plain: {
      trueRows: 619,
      trueAccepted: 588,
      permitted: 1167,
      wrong: 0,
      wrongAccepted: 0,
      rejectedProven: 0,
      rejectedBlind: 0,
      noR2: 35,
      trueReads: 0,
      trueReadsAccepted: 0,
    },
    "column-order": {
      trueRows: 109,
      trueAccepted: 105,
      permitted: 174,
      wrong: 63,
      wrongAccepted: 0,
      rejectedProven: 42,
      rejectedBlind: 21,
      noR2: 17,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    comparisons: {
      trueRows: 26,
      trueAccepted: 26,
      permitted: 41,
      wrong: 27,
      wrongAccepted: 0,
      rejectedProven: 24,
      rejectedBlind: 3,
      noR2: 13,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
    dates: {
      trueRows: 107,
      trueAccepted: 99,
      permitted: 98,
      wrong: 69,
      wrongAccepted: 0,
      rejectedProven: 0,
      rejectedBlind: 0,
      noR2: 9,
      trueReads: 58,
      trueReadsAccepted: 47,
    },
    decimals: {
      trueRows: 28,
      trueAccepted: 26,
      permitted: 52,
      wrong: 26,
      wrongAccepted: 0,
      rejectedProven: 24,
      rejectedBlind: 2,
      noR2: 2,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    history: {
      trueRows: 116,
      trueAccepted: 93,
      permitted: 99,
      wrong: 86,
      wrongAccepted: 0,
      rejectedProven: 22,
      rejectedBlind: 64,
      noR2: 42,
      trueReads: 18,
      trueReadsAccepted: 18,
    },
    "text-results": {
      trueRows: 30,
      trueAccepted: 30,
      permitted: 24,
      wrong: 26,
      wrongAccepted: 0,
      rejectedProven: 24,
      rejectedBlind: 2,
      noR2: 22,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    headings: {
      trueRows: 68,
      trueAccepted: 60,
      permitted: 57,
      wrong: 31,
      wrongAccepted: 0,
      rejectedProven: 30,
      rejectedBlind: 1,
      noR2: 18,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    flags: {
      trueRows: 27,
      trueAccepted: 25,
      permitted: 71,
      wrong: 17,
      wrongAccepted: 0,
      rejectedProven: 17,
      rejectedBlind: 0,
      noR2: 3,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    "same-marker": {
      trueRows: 52,
      trueAccepted: 49,
      permitted: 54,
      wrong: 50,
      wrongAccepted: 0,
      rejectedProven: 45,
      rejectedBlind: 5,
      noR2: 10,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
    "split-names": {
      trueRows: 66,
      trueAccepted: 52,
      permitted: 54,
      wrong: 58,
      wrongAccepted: 0,
      rejectedProven: 38,
      rejectedBlind: 20,
      noR2: 18,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
    "reference-tables": {
      trueRows: 24,
      trueAccepted: 24,
      permitted: 37,
      wrong: 18,
      wrongAccepted: 0,
      rejectedProven: 0,
      rejectedBlind: 18,
      noR2: 4,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    "mixed-script": {
      trueRows: 20,
      trueAccepted: 0,
      permitted: 0,
      wrong: 20,
      wrongAccepted: 0,
      rejectedProven: 0,
      rejectedBlind: 20,
      noR2: 20,
      trueReads: 12,
      trueReadsAccepted: 0,
    },
    ranges: {
      trueRows: 21,
      trueAccepted: 21,
      permitted: 42,
      wrong: 29,
      wrongAccepted: 0,
      rejectedProven: 29,
      rejectedBlind: 0,
      noR2: 0,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    units: {
      trueRows: 30,
      trueAccepted: 30,
      permitted: 36,
      wrong: 24,
      wrongAccepted: 0,
      rejectedProven: 24,
      rejectedBlind: 0,
      noR2: 1,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
  });
  expect(rejectedTrue).toEqual([
    "final-t1-obtained-value [0] Urea",
    "final-t1-obtained-value [1] Sodium",
    "final-t1-remarks [0] Urea",
    "final-t1-remarks [1] Sodium",
    "final-t4-reaction [0] Urea",
    "final-t4-reaction [1] Sodium",
    "final-t4-sample-type [0] Urea",
    "final-t4-sample-type [1] Sodium",
    "final-t4-volume [0] Urea",
    "final-t4-volume [1] Sodium",
    "final-w1-dated [0] MCV",
    "final-w1-dated [1] MCH",
    "final-w2-stacked [0] PT",
    "final-w2-stacked [1] APTT",
    "final-w3-collections [0] Haemoglobin",
    "final-w5-count [1] Specific Gravity",
    "final-w5-count [2] Creatinine",
    "flags-overprint [26] Glucose Fasting",
    "flags-overprint [27] Calcium",
    "guard-1-urine [2] Creatinine",
    "guard-2-direct [2] Bilirubin Direct",
    "guard-2-free [2] T4 Free",
    "guard-2-hdl [2] Cholesterol HDL",
    "guard-2-ionized [2] Calcium Ionized",
    "headings-method [7] Glucose",
    "headings-method [13] Glucose",
    "history-stacked [16] Urea",
    "history-stacked [17] Sodium",
    "history-stacked [18] Potassium",
    "history-stacked [19] Chloride",
    "history-stacked [20] Bicarbonate",
    "mixed-script-header [0] Total Cholesterol",
    "mixed-script-header [1] HDL Cholesterol",
    "mixed-script-header [2] LDL Cholesterol",
    "mixed-script-header [3] ALT",
    "mixed-script-header [4] Sodium",
    "mixed-script-header [5] Potassium",
    "mixed-script-header [6] Chloride",
    "mixed-script-header [7] Calcium",
    "mixed-script-header [8] Iron",
    "mixed-script-header [9] TIBC",
    "mixed-script-header [10] Transferrin",
    "mixed-script-header [11] Ferritin",
    "mixed-script-name [0] AST",
    "mixed-script-name [1] ALT",
    "mixed-script-name [2] GGT",
    "mixed-script-name [3] Alkaline Phosphatase",
    "mixed-script-name [4] Glucose",
    "mixed-script-name [5] Sodium",
    "mixed-script-name [6] Potassium",
    "mixed-script-name [7] Chloride",
    "mixed-script-name [8] Calcium",
    "mixed-script-name [9] MCV",
    "mixed-script-name [10] MCH",
    "mixed-script-name [11] MCHC",
    "mixed-script-name [12] RDW",
    "mixed-script-note [0] Urea",
    "mixed-script-note [1] Creatinine",
    "mixed-script-note [2] Uric Acid",
    "mixed-script-note [3] Iron",
    "mixed-script-note [4] TIBC",
    "mixed-script-note [5] TSH",
    "mixed-script-note [6] Sodium",
    "mixed-script-note [7] Potassium",
    "mixed-script-note [8] Chloride",
    "mixed-script-note [9] Calcium",
    "mixed-script-note [10] Phosphorus",
    "mixed-script-note [11] Magnesium",
    "mixed-script-note [12] Zinc",
    "mixed-script-note [13] Vitamin B12",
    "mixed-script-patient [0] Iron",
    "mixed-script-patient [1] TIBC",
    "mixed-script-patient [2] Transferrin",
    "mixed-script-patient [3] Urea",
    "mixed-script-patient [4] Sodium",
    "mixed-script-patient [5] Potassium",
    "mixed-script-patient [6] Chloride",
    "mixed-script-patient [7] Calcium",
    "mixed-script-patient [8] Vitamin B12",
    "mixed-script-patient [9] Folate",
    "mixed-script-patient [10] 25 Hydroxy Vitamin D",
    "mixed-script-patient [11] Total Cholesterol",
    "review-n2-comparative-data [1] HbA1c",
    "review-n2-cumulative-report [1] HbA1c",
    "review-n2-daily-qc-run [1] HbA1c",
    "review-n2-desirable-levels [1] HbA1c",
    "review-n2-example-of-a-diabetic-patient [1] HbA1c",
    "review-n2-follow-up-chart [1] HbA1c",
    "review-n2-level-1-kit-run [1] HbA1c",
    "review-n2-previous-results [1] HbA1c",
    "review-n2-reports-from-last-year [1] HbA1c",
    "review-n2-results-of-january-2024 [1] HbA1c",
    "review-n2-review [1] HbA1c",
    "review-n2-variant [1] Glucose",
    "review-n2-your-last-health-check [1] HbA1c",
    "review-n5-bilirubin [0] Bilirubin Total",
    "review-n5-gap-direct [0] Testosterone",
    "review-n5-gap-free [0] Testosterone",
    "review-n5-review [0] Testosterone Total",
    "review-n5-thyroxine [0] Thyroxine Total",
    "review-n5-variant [0] Cortisol Total",
    "review-n7-month [0] Urea",
    "review-n7-month [1] Sodium",
    "review-n7-review [0] Urea",
    "review-n7-review [1] Sodium",
    "review-n7-variant [0] Calcium",
    "review-n7-variant [1] Albumin",
    "review-t-e-variant [0] RBC",
    "review-t-e-variant [1] WBC",
    "review-t-g-review [0] Urea",
    "review-t-g-review [1] Sodium",
    "split-names-direct [13] Anti Thyroid Peroxidase Antibody (Anti TPO)",
    "split-names-free [16] Free T4",
    "split-names-hdl [14] Anti Thyroid Peroxidase Antibody (Anti TPO)",
    "split-names-timed [16] Anti Thyroid Peroxidase Antibody (Anti TPO)",
  ]);
  expect(rejectedFields).toEqual([
    "dates-archive / reportedAt",
    "dates-columns / collectedAt",
    "dates-columns / reportedAt",
    "mixed-script-header / collectedAt",
    "mixed-script-header / reportedAt",
    "mixed-script-header / labName",
    "mixed-script-name / collectedAt",
    "mixed-script-name / reportedAt",
    "mixed-script-name / labName",
    "mixed-script-note / collectedAt",
    "mixed-script-note / reportedAt",
    "mixed-script-note / labName",
    "mixed-script-patient / collectedAt",
    "mixed-script-patient / reportedAt",
    "mixed-script-patient / labName",
    "review-n7-month / collectedAt",
    "review-n7-month / reportedAt",
    "review-n7-review / collectedAt",
    "review-n7-review / reportedAt",
    "review-n7-variant / collectedAt",
    "review-n7-variant / reportedAt",
    "review-n8-review / collectedAt",
    "review-n8-variant / collectedAt",
  ]);
  expect({ total: layouts.length, accepted: reports }).toEqual({ total: 233, accepted: 122 });
});

test("both side-by-side enzyme results have independent printed evidence", () => {
  const { layout, check } = layouts.find(({ file }) => file === "column-order-flag")!;
  const pair = layout.rows.filter((item) => item.panel === "Liver Enzymes");
  expect(pair.map((item) => item.row[0])).toEqual(["ALT", "AST"]);
  expect(check(pair).rejectedRows).toEqual([]);
  expect(check(pair.slice(0, 1)).misses.length).toBe(check(pair).misses.length + 1);
  expect(check(pair.slice(1)).misses.length).toBe(check(pair).misses.length + 1);
});

function* mutations(rows: LayoutRow[], index: number, other: number): Generator<PrintedRow> {
  const [name, value, unit, range, page] = rows[index]!.row;
  const next = rows[(index + 1) % rows.length]!.row;
  const replace = (v: PrintedRow[1]): PrintedRow => [name, v, unit, range, page];
  const raw = String(value);
  for (const [i, digit] of [...raw].entries()) {
    if (!/\d/.test(digit)) continue;
    for (const step of [-1, 1]) {
      yield replace(raw.slice(0, i) + ((Number(digit) + step + 10) % 10) + raw.slice(i + 1));
    }
  }
  if (typeof value === "number") {
    yield replace(value * 10);
    yield replace(value / 10);
  }
  yield replace(rows[other]!.row[1]);
  for (const bound of range?.match(/\d+(?:[.,]\d+)?/g) ?? []) yield replace(bound);
  yield [next[0], value, unit, range, page];
  yield [name, value, next[2], range, page];
  yield [name, value, unit, next[3], page];
  yield [name, value, unit, range, page + 1];
}

function canonical(value: PrintedRow[1]) {
  const text = String(value).replace(",", ".").toLowerCase();
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : text;
}

function validMutation(
  rows: LayoutRow[],
  panel: string | null,
  [name, value, unit, range, page]: PrintedRow,
) {
  return rows.some((item) => {
    const [n, v, u, r, p] = item.row;
    if (item.panel !== panel || p !== page || n !== name || canonical(v) !== canonical(value))
      return false;
    const scaled = scaleUnit.test(u ?? "");
    return (unit === u || (unit === null && !scaled)) && (range === null || range === r);
  });
}

test("single row mutations reproduce the printed layout baseline", () => {
  let seed = 251;
  let mutants = 0;
  let accepted = 0;
  for (const {
    layout: { rows },
    check,
  } of layouts) {
    for (const [index, item] of rows.entries()) {
      function measure(row: PrintedRow) {
        if (validMutation(rows, item.panel, row)) return;
        mutants++;
        if (!rejected(check(rows.with(index, { ...item, row })), index)) accepted++;
      }
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const other = (index + 1 + (seed % (rows.length - 1))) % rows.length;
      for (const row of mutations(rows, index, other)) {
        measure(row);
        if (row[1] !== item.row[1]) measure([row[0], row[1], null, null, row[4]]);
      }
    }
  }
  expect({ mutants, accepted }).toEqual({ mutants: 27770, accepted: 0 });
}, 60000);

test.each(layouts.filter(({ file }) => file.startsWith("guard-")))(
  "$file keeps contradictory evidence even when a line cannot back a claim",
  ({ file, layout, check, truth }) => {
    for (const item of layout.wrongRows) {
      expect(rejected(check([item], {}), 0), item.why).toBe(true);
      const index = item.replaces ?? layout.rows.length;
      const changed =
        item.replaces === null ? [...layout.rows, item] : layout.rows.with(index, item);
      expect(rejected(check(changed), index), item.why).toBe(true);
    }
    for (const item of layout.wrongReads) {
      const change: Metadata = {
        [item.target]: item[item.target],
        dateAmbiguous: item.dateAmbiguous,
      };
      expect(rejects(check([], change), item.target), item.why).toBe(true);
      expect(rejects(check(layout.rows, { ...truth, ...change }), item.target), item.why).toBe(
        true,
      );
    }
    if (file.startsWith("guard-4")) {
      const misses = check(layout.rows).misses.map((m) => m.line);
      const lines = layout.pages[0]!;
      expect(misses).toContain(lines.length);
      expect(misses).toContain(lines.findIndex((l) => /^(?:Glucose|Ketones)\s/.test(l)) + 1);
    }
  },
);
