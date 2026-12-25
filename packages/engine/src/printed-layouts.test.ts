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
        if (!rejected(check(rows.with(index, { ...item, row })), index)) stats.permitted++;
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
  expect(table).toEqual({
    plain: {
      trueRows: 619,
      trueAccepted: 524,
      permitted: 1039,
      wrong: 0,
      wrongAccepted: 0,
      rejectedProven: 0,
      rejectedBlind: 0,
      noR2: 99,
      trueReads: 0,
      trueReadsAccepted: 0,
    },
    "column-order": {
      trueRows: 29,
      trueAccepted: 4,
      permitted: 8,
      wrong: 28,
      wrongAccepted: 0,
      rejectedProven: 2,
      rejectedBlind: 26,
      noR2: 25,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    comparisons: {
      trueRows: 26,
      trueAccepted: 25,
      permitted: 40,
      wrong: 27,
      wrongAccepted: 4,
      rejectedProven: 23,
      rejectedBlind: 0,
      noR2: 14,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
    dates: {
      trueRows: 40,
      trueAccepted: 0,
      permitted: 0,
      wrong: 32,
      wrongAccepted: 11,
      rejectedProven: 0,
      rejectedBlind: 0,
      noR2: 40,
      trueReads: 29,
      trueReadsAccepted: 19,
    },
    decimals: {
      trueRows: 21,
      trueAccepted: 9,
      permitted: 18,
      wrong: 20,
      wrongAccepted: 1,
      rejectedProven: 8,
      rejectedBlind: 11,
      noR2: 12,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    flags: {
      trueRows: 27,
      trueAccepted: 22,
      permitted: 66,
      wrong: 17,
      wrongAccepted: 16,
      rejectedProven: 0,
      rejectedBlind: 1,
      noR2: 5,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    headings: {
      trueRows: 27,
      trueAccepted: 0,
      permitted: 0,
      wrong: 23,
      wrongAccepted: 21,
      rejectedProven: 0,
      rejectedBlind: 2,
      noR2: 27,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    history: {
      trueRows: 28,
      trueAccepted: 8,
      permitted: 11,
      wrong: 31,
      wrongAccepted: 4,
      rejectedProven: 5,
      rejectedBlind: 22,
      noR2: 20,
      trueReads: 18,
      trueReadsAccepted: 18,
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
      trueAccepted: 5,
      permitted: 10,
      wrong: 29,
      wrongAccepted: 6,
      rejectedProven: 0,
      rejectedBlind: 23,
      noR2: 16,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    "reference-tables": {
      trueRows: 20,
      trueAccepted: 20,
      permitted: 33,
      wrong: 16,
      wrongAccepted: 15,
      rejectedProven: 0,
      rejectedBlind: 1,
      noR2: 4,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    "same-marker": {
      trueRows: 35,
      trueAccepted: 9,
      permitted: 12,
      wrong: 38,
      wrongAccepted: 8,
      rejectedProven: 4,
      rejectedBlind: 26,
      noR2: 29,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
    "split-names": {
      trueRows: 37,
      trueAccepted: 23,
      permitted: 26,
      wrong: 36,
      wrongAccepted: 9,
      rejectedProven: 23,
      rejectedBlind: 4,
      noR2: 15,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
    "text-results": {
      trueRows: 22,
      trueAccepted: 0,
      permitted: 0,
      wrong: 22,
      wrongAccepted: 0,
      rejectedProven: 0,
      rejectedBlind: 22,
      noR2: 22,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    units: {
      trueRows: 30,
      trueAccepted: 28,
      permitted: 34,
      wrong: 24,
      wrongAccepted: 17,
      rejectedProven: 6,
      rejectedBlind: 1,
      noR2: 3,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
  });
  expect(acceptedWrong).toEqual([
    "comparisons-blank-count / Reference count used for RBC",
    "comparisons-detached / Detached comparator lost",
    "comparisons-serology / Blank HBsAg takes reference",
    "comparisons-target / HbA1c target used as result",
    "dates-archive / Old date in sentence",
    "dates-boxes / Client as lab",
    "dates-boxes / Patient as lab",
    "dates-boxes / Laboratory Investigation Report as lab",
    "dates-boxes / Care Plus Package as lab",
    "dates-boxes / Lipid Profile as lab",
    "dates-boxes / Sunrise as lab",
    "dates-lone / Month first with ambiguity",
    "dates-lone / Sample ID used as lab",
    "dates-lone / Patient used as lab",
    "dates-report / Report month first with ambiguity",
    "decimals-mixed / Grouped WBC as decimal",
    "flags-arrow / Value includes ↓",
    "flags-arrow / Chloride flag reversed",
    "flags-arrow / Phosphorus flag reversed",
    "flags-arrow / LDH flag reversed",
    "flags-letter / ALT - Value includes L",
    "flags-letter / Chloride flag reversed",
    "flags-letter / Phosphorus flag reversed",
    "flags-letter / LDH flag reversed",
    "flags-overprint / Chloride flag reversed",
    "flags-overprint / Phosphorus flag reversed",
    "flags-overprint / LDH flag reversed",
    "flags-word / Value includes Low",
    "flags-word / Value includes High",
    "flags-word / Chloride flag reversed",
    "flags-word / Phosphorus flag reversed",
    "flags-word / LDH flag reversed",
    "headings-department / Calcium includes Minerals",
    "headings-department / AST includes Hepatic Enzymes",
    "headings-department / Iron includes Iron Studies",
    "headings-department / GGT includes Liver Enzymes",
    "headings-department / Section included in name",
    "headings-footer / Calcium includes Arsenazo III",
    "headings-footer / AST includes IFCC",
    "headings-footer / Iron includes Ferrozine",
    "headings-footer / GGT includes Kinetic",
    "headings-footer / Trailing text included in name",
    "headings-lft / Calcium includes Minerals",
    "headings-lft / AST includes Hepatic Enzymes",
    "headings-lft / Iron includes Iron Studies",
    "headings-lft / GGT includes Liver Enzymes",
    "headings-lft / Section included in name",
    "headings-method / Calcium includes Arsenazo III",
    "headings-method / AST includes IFCC",
    "headings-method / Iron includes Ferrozine",
    "headings-method / GGT includes Kinetic",
    "headings-method / Glucose Hexokinase - Trailing text included in name",
    "headings-method / ALT Electronically authorised - Trailing text included in name",
    "history-archive / Old creatinine fills blank",
    "history-baseline / Old creatinine fills blank",
    "history-dated / Old creatinine fills blank",
    "history-section / Previous section as current",
    "ranges-age / Creatinine single interval",
    "ranges-sex / First interval alone",
    "ranges-sex / Second interval alone",
    "ranges-sex / Iron single interval",
    "ranges-sex / Creatinine single interval",
    "ranges-years / Creatinine single interval",
    "reference-tables-blanks / Uric Acid limit in blank result",
    "reference-tables-blanks / CRP limit in blank result",
    "reference-tables-blanks / ESR limit in blank result",
    "reference-tables-blanks / HbA1c limit in blank result",
    "reference-tables-controls / Control time",
    "reference-tables-controls / Pooled control",
    "reference-tables-controls / Cutoff as result",
    "reference-tables-controls / Positive control",
    "reference-tables-goals / Triglyceride goal",
    "reference-tables-goals / Non HDL goal",
    "reference-tables-goals / Fasting target",
    "reference-tables-goals / Postprandial target",
    "reference-tables-status / Insufficiency status threshold",
    "reference-tables-status / Vitamin D Toxicity status threshold",
    "reference-tables-status / Vitamin D status threshold",
    "same-marker-pages / Urine protein without panel",
    "same-marker-paired / Protein specimen dropped",
    "same-marker-paired / Protein assigned to blood",
    "same-marker-repeat / Repeat copied over first",
    "same-marker-urine-gap / Urine assigned to blood",
    "same-marker-urine-gap / Urine heading omitted",
    "same-marker-urine-gap / Calcium specimen dropped",
    "same-marker-urine-gap / Calcium assigned to blood",
    "split-names-direct / Unresolved cholesterol fraction",
    "split-names-free / Qualifier lost from Free T4",
    "split-names-hdl / Qualifier lost from Cholesterol (HDL)",
    "split-names-hdl / Ionized qualifier dropped",
    "split-names-hdl / Qualifier lost from Dihydroxy 1,25 Vitamin D",
    "split-names-profile / Bare albumin loses urine context",
    "split-names-profile / Bare Direct",
    "split-names-profile / Bare Indirect",
    "split-names-timed / Qualifier lost from Urine 24 hrs Protein",
    "units-lakhs / Platelet Count - Scale dropped",
    "units-lakhs / RBC Count - Scale dropped",
    "units-lakhs / Neutrophils scale missing",
    "units-lakhs / Lymphocytes scale missing",
    "units-lakhs / Monocytes scale missing",
    "units-micro / Scale dropped",
    "units-micro / Neutrophils scale missing",
    "units-micro / Lymphocytes scale missing",
    "units-micro / Monocytes scale missing",
    "units-power / Scale dropped",
    "units-power / Neutrophils scale missing",
    "units-power / Lymphocytes scale missing",
    "units-power / Monocytes scale missing",
    "units-words / Scale dropped",
    "units-words / Neutrophils scale missing",
    "units-words / Lymphocytes scale missing",
    "units-words / Monocytes scale missing",
  ]);
  expect(rejectedTrue).toEqual([
    "column-order-flag [4] Glucose",
    "column-order-flag [5] Urea",
    "column-order-flag [8] Calcium",
    "column-order-method [4] Glucose",
    "column-order-method [5] Urea",
    "column-order-method [6] Creatinine",
    "column-order-method [7] Albumin",
    "column-order-method [8] Calcium",
    "column-order-method [9] Prothrombin Time",
    "column-order-reference [4] Glucose",
    "column-order-reference [5] Urea",
    "column-order-reference [6] Creatinine",
    "column-order-reference [7] Albumin",
    "column-order-reference [8] Calcium",
    "column-order-reference [9] Neutrophils",
    "column-order-reference [10] Neutrophils",
    "column-order-reference [11] Lymphocytes",
    "column-order-reference [12] Lymphocytes",
    "column-order-reference [13] Monocytes",
    "column-order-reference [14] Monocytes",
    "column-order-unit [4] Glucose",
    "column-order-unit [5] Urea",
    "column-order-unit [6] Creatinine",
    "column-order-unit [7] Albumin",
    "column-order-unit [8] Calcium",
    "comparisons-detached [15] Ferritin",
    "comparisons-limits [0] Iron",
    "comparisons-limits [1] TIBC",
    "comparisons-limits [2] Transferrin",
    "comparisons-limits [3] MCV",
    "comparisons-limits [4] MCH",
    "dates-abbreviation [4] Urea",
    "dates-abbreviation [5] Creatinine",
    "dates-abbreviation [6] Albumin",
    "dates-ambiguous [4] Urea",
    "dates-ambiguous [5] Creatinine",
    "dates-ambiguous [6] Albumin",
    "dates-archive [5] Urea",
    "dates-archive [6] Creatinine",
    "dates-archive [7] Sodium",
    "dates-archive [8] Potassium",
    "dates-archive [9] Chloride",
    "dates-archive [10] Iron",
    "dates-archive [11] TIBC",
    "dates-archive [12] Transferrin",
    "dates-archive [13] Ferritin",
    "dates-boxes [3] Urea",
    "dates-boxes [4] Creatinine",
    "dates-boxes [5] Sodium",
    "dates-boxes [6] Potassium",
    "dates-boxes [7] Chloride",
    "dates-columns [4] Urea",
    "dates-columns [5] Creatinine",
    "dates-columns [6] Albumin",
    "dates-compact [4] Urea",
    "dates-compact [5] Creatinine",
    "dates-compact [6] Albumin",
    "dates-lone [4] Urea",
    "dates-lone [5] Creatinine",
    "dates-lone [6] Sodium",
    "dates-lone [7] Potassium",
    "dates-lone [8] Chloride",
    "dates-prose [0] Iron",
    "dates-prose [1] TIBC",
    "dates-prose [2] Transferrin",
    "dates-prose [3] Ferritin",
    "dates-prose [4] MCV",
    "dates-prose [5] Urea",
    "dates-prose [6] Creatinine",
    "dates-prose [7] Sodium",
    "dates-prose [8] Potassium",
    "dates-prose [9] Chloride",
    "dates-report [3] Urea",
    "dates-report [4] Creatinine",
    "dates-report [5] Sodium",
    "dates-report [6] Potassium",
    "dates-report [7] Chloride",
    "dates-short [4] Urea",
    "dates-short [5] Creatinine",
    "dates-short [6] Albumin",
    "decimals-comma [4] Lymphocytes",
    "decimals-comma [5] Neutrophils",
    "decimals-comma [6] Total Leucocyte Count",
    "decimals-comma [8] Reticulocytes",
    "decimals-fraction [16] TSH",
    "decimals-fraction [17] Free T4",
    "decimals-fraction [18] Free T3",
    "decimals-fraction [21] AST",
    "decimals-fraction [22] ALT",
    "decimals-fraction [23] GGT",
    "decimals-fraction [24] Alkaline Phosphatase",
    "decimals-indian [4] Neutrophils",
    "decimals-indian [5] Total Leucocyte Count",
    "decimals-indian [6] Absolute Lymphocyte Count",
    "decimals-indian [7] Reticulocytes",
    "decimals-mixed [4] WBC",
    "flags-arrow [0] GGT",
    "flags-arrow [1] Alkaline Phosphatase",
    "flags-arrow [2] Albumin",
    "flags-arrow [3] Total Protein",
    "flags-arrow [4] Urea",
    "flags-overprint [15] Glucose",
    "flags-overprint [24] Sodium",
    "flags-overprint [25] Potassium",
    "flags-overprint [26] Glucose Fasting",
    "flags-overprint [27] Calcium",
    "flags-word [11] Total Cholesterol",
    "flags-word [12] HDL Cholesterol",
    "flags-word [13] LDL Cholesterol",
    "flags-word [14] Triglycerides",
    "headings-department [3] Calcium",
    "headings-department [4] AST",
    "headings-department [5] Iron",
    "headings-department [6] GGT",
    "headings-department [7] Urea",
    "headings-footer [4] Calcium",
    "headings-footer [5] AST",
    "headings-footer [6] Iron",
    "headings-footer [7] GGT",
    "headings-footer [12] TSH",
    "headings-lft [0] Total Cholesterol",
    "headings-lft [1] HDL Cholesterol",
    "headings-lft [2] LDL Cholesterol",
    "headings-lft [3] Triglycerides",
    "headings-lft [4] Apo A1",
    "headings-lft [5] Calcium",
    "headings-lft [6] AST",
    "headings-lft [7] Iron",
    "headings-lft [8] GGT",
    "headings-lft [9] Albumin",
    "headings-lft [14] Glucose Fasting",
    "headings-lft [15] Urea",
    "headings-lft [16] Creatinine",
    "headings-lft [17] Uric Acid",
    "headings-method [3] Calcium",
    "headings-method [4] AST",
    "headings-method [5] Iron",
    "headings-method [6] GGT",
    "headings-method [7] Glucose",
    "headings-method [8] ALT",
    "headings-method [13] Glucose",
    "headings-method [14] Urea",
    "history-archive [4] Urea",
    "history-archive [5] Sodium",
    "history-archive [6] Potassium",
    "history-archive [7] Chloride",
    "history-archive [8] Bicarbonate",
    "history-baseline [5] Urea",
    "history-baseline [6] Sodium",
    "history-baseline [7] Potassium",
    "history-baseline [8] Chloride",
    "history-baseline [9] Bicarbonate",
    "history-baseline [10] Vitamin B12",
    "history-baseline [11] Folate",
    "history-baseline [12] 25 Hydroxy Vitamin D",
    "history-baseline [13] Total Cholesterol",
    "history-dated [3] Urea",
    "history-dated [4] Sodium",
    "history-dated [5] Potassium",
    "history-dated [6] Chloride",
    "history-dated [7] Bicarbonate",
    "history-stacked [11] AST",
    "history-stacked [12] ALT",
    "history-stacked [13] GGT",
    "history-stacked [14] Alkaline Phosphatase",
    "history-stacked [15] Albumin",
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
    "ranges-age [15] ALP",
    "ranges-age [16] Iron",
    "ranges-age [18] Calcium",
    "ranges-age [19] Albumin",
    "ranges-inline [0] Phosphorus",
    "ranges-inline [1] Magnesium",
    "ranges-inline [2] Zinc",
    "ranges-inline [3] Vitamin B12",
    "ranges-inline [4] Folate",
    "ranges-inline [5] Ferritin",
    "ranges-inline [6] Iron",
    "ranges-inline [7] Creatinine",
    "ranges-inline [8] Calcium",
    "ranges-inline [9] Albumin",
    "ranges-sex [6] Calcium",
    "ranges-sex [7] Albumin",
    "ranges-sex [12] LDL Cholesterol",
    "ranges-years [4] TSH",
    "ranges-years [5] Iron",
    "ranges-years [7] Calcium",
    "ranges-years [8] Albumin",
    "same-marker-pages [17] Sodium",
    "same-marker-pages [18] Chloride",
    "same-marker-pages [19] Sodium",
    "same-marker-pages [20] Chloride",
    "same-marker-paired [3] Creatinine",
    "same-marker-paired [4] Creatinine",
    "same-marker-paired [5] Sodium",
    "same-marker-paired [6] Chloride",
    "same-marker-paired [7] Sodium",
    "same-marker-paired [8] Chloride",
    "same-marker-repeat [6] Sodium",
    "same-marker-repeat [7] Chloride",
    "same-marker-repeat [8] Sodium",
    "same-marker-repeat [9] Chloride",
    "same-marker-serial [0] MCV",
    "same-marker-serial [1] MCH",
    "same-marker-serial [2] MCHC",
    "same-marker-serial [3] RDW",
    "same-marker-serial [4] Calcium",
    "same-marker-serial [5] Glucose",
    "same-marker-serial [6] Glucose",
    "same-marker-serial [7] Sodium",
    "same-marker-serial [8] Chloride",
    "same-marker-serial [9] Sodium",
    "same-marker-serial [10] Chloride",
    "same-marker-serial [15] Lymphocytes",
    "same-marker-serial [16] Lymphocytes",
    "same-marker-urine-gap [4] Sodium",
    "same-marker-urine-gap [5] Chloride",
    "same-marker-urine-gap [6] Sodium",
    "same-marker-urine-gap [7] Chloride",
    "split-names-direct [12] Glycosylated Haemoglobin (HbA1c)",
    "split-names-direct [13] Anti Thyroid Peroxidase Antibody (Anti TPO)",
    "split-names-free [16] Free T4",
    "split-names-free [22] Iron",
    "split-names-free [23] TIBC",
    "split-names-free [24] Transferrin",
    "split-names-free [25] Ferritin",
    "split-names-hdl [3] Cholesterol (HDL)",
    "split-names-hdl [4] Calcium (ISE Ionized)",
    "split-names-hdl [5] Dihydroxy 1,25 Vitamin D",
    "split-names-hdl [13] Glycosylated Haemoglobin (HbA1c)",
    "split-names-hdl [14] Anti Thyroid Peroxidase Antibody (Anti TPO)",
    "split-names-profile [13] Bilirubin Direct",
    "split-names-profile [14] Bilirubin Indirect",
    "split-names-timed [0] Iron",
    "split-names-timed [1] TIBC",
    "split-names-timed [2] Transferrin",
    "split-names-timed [3] Ferritin",
    "split-names-timed [4] MCV",
    "split-names-timed [5] Urine 24 hrs Protein",
    "split-names-timed [14] eGFR (CKD-EPI 2021)",
    "split-names-timed [15] Glycosylated Haemoglobin (HbA1c)",
    "split-names-timed [16] Anti Thyroid Peroxidase Antibody (Anti TPO)",
    "text-results-blood [4] Malaria Parasite",
    "text-results-blood [5] Blood Group",
    "text-results-blood [6] Rh Factor",
    "text-results-blood [7] Peripheral Smear RBC",
    "text-results-blood [8] Peripheral Smear WBC",
    "text-results-blood [9] Peripheral Smear Platelets",
    "text-results-microscopy [4] Epithelial Cells",
    "text-results-microscopy [5] RBC",
    "text-results-microscopy [6] Crystals",
    "text-results-microscopy [7] Yeast Cells",
    "text-results-microscopy [8] Mucus",
    "text-results-serology [4] ABO Group",
    "text-results-serology [5] S. Typhi O",
    "text-results-serology [6] S. Typhi H",
    "text-results-serology [7] S. Paratyphi AH",
    "text-results-serology [8] S. Paratyphi BH",
    "text-results-urine [4] Protein",
    "text-results-urine [5] Ketones",
    "text-results-urine [6] Bacteria",
    "text-results-urine [7] Casts",
    "text-results-urine [8] Appearance",
    "text-results-urine [9] Pus Cells",
    "units-power [10] Sodium",
    "units-power [11] Chloride",
    "units-power [12] Urea",
    "units-power [13] Creatinine",
    "units-wrapped [15] WBC",
    "units-wrapped [25] Glucose Fasting",
  ]);
  expect(rejectedFields).toEqual([
    "dates-abbreviation / collectedAt",
    "dates-archive / collectedAt",
    "dates-archive / reportedAt",
    "dates-columns / collectedAt",
    "dates-columns / reportedAt",
    "dates-compact / collectedAt",
    "dates-compact / reportedAt",
    "dates-lone / collectedAt",
    "dates-report / reportedAt",
    "dates-short / collectedAt",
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
  ]);
  expect({ total: layouts.length, accepted: reports }).toEqual({ total: 68, accepted: 6 });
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
  expect({ mutants, accepted }).toEqual({ mutants: 21160, accepted: 0 });
}, 60000);
