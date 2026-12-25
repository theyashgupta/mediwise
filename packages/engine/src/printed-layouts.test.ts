import { expect, test } from "vitest";
import { preparePrintedCheck, type PrintedRead, type PrintedRow } from "./printed-check.js";

type Metadata = Omit<PrintedRead, "rows">;
type LayoutRow = { class: string; panel: string | null; row: PrintedRow };
type Layout = Required<Metadata> & {
  note: string;
  pages: string[][];
  rows: LayoutRow[];
  wrongRows: (LayoutRow & { why: string; replaces: number | null })[];
  wrongReads: (Metadata & { class: string; why: string })[];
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
    wrong: 0,
    wrongAccepted: 0,
    trueReads: 0,
    trueReadsAccepted: 0,
  };
}

test("the printed check accepts the recorded rows and report fields for each layout", () => {
  const table: Record<string, ReturnType<typeof counts>> = {};
  const acceptedWrong: string[] = [];
  const rejectedTrue: string[] = [];
  let reports = 0;
  for (const path of Object.keys(files).sort()) {
    const file = path
      .split("/")
      .at(-1)!
      .replace(/\.json$/, "");
    const layout: Layout = JSON.parse(files[path]!);
    const check = preparePrintedCheck(layout.pages.map((page) => page.join("\n")));
    const rows = layout.rows.map((item) => item.row);
    const { collectedAt, reportedAt, dateAmbiguous, labName } = layout;
    const truth = { collectedAt, reportedAt, dateAmbiguous, labName, rows };
    const result = check(truth);
    if (!result.rejectedRows.length && !result.misses.length && !result.rejectedDates.length)
      reports++;

    for (const [index, item] of layout.rows.entries()) {
      const stats = (table[item.class] ??= counts());
      stats.trueRows++;
      if (result.rejectedRows.some((r) => r.index === index))
        rejectedTrue.push(`${file} [${index}] ${item.row[0]}`);
      else stats.trueAccepted++;
    }

    const reportClass = layout.rows.find((item) => item.class !== "plain")!.class;
    const fields = table[reportClass]!;
    for (const field of ["collectedAt", "reportedAt", "labName"] as const) {
      if (truth[field] === null) continue;
      fields.trueReads++;
      const rejected =
        field === "labName"
          ? result.labNameRemoved
          : result.rejectedDates.some((d) => d.field === field);
      if (!rejected) fields.trueReadsAccepted++;
    }

    function record(item: { class: string; why: string }, accepted: boolean) {
      const stats = (table[item.class] ??= counts());
      stats.wrong++;
      if (accepted) {
        stats.wrongAccepted++;
        acceptedWrong.push(file + " / " + item.why);
      }
    }

    for (const item of layout.wrongRows) {
      const { row, replaces } = item;
      const alone = check({ rows: [row] });
      const changed = replaces === null ? [...rows, row] : rows.with(replaces, row);
      const together = check({ ...truth, rows: changed });
      record(
        item,
        !alone.rejectedRows.length ||
          !together.rejectedRows.some((r) => r.index === (replaces ?? rows.length)),
      );
    }
    for (const item of layout.wrongReads) {
      const changed = check({ ...truth, ...item });
      const rejected = changed.rejectedDates.some(
        (d) => d.field in item || "dateAmbiguous" in item,
      );
      record(item, !rejected && !("labName" in item && changed.labNameRemoved));
    }
  }
  console.table(table);
  expect(table).toEqual({
    plain: {
      trueRows: 493,
      trueAccepted: 398,
      wrong: 0,
      wrongAccepted: 0,
      trueReads: 0,
      trueReadsAccepted: 0,
    },
    comparisons: {
      trueRows: 26,
      trueAccepted: 25,
      wrong: 27,
      wrongAccepted: 4,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
    dates: {
      trueRows: 25,
      trueAccepted: 0,
      wrong: 20,
      wrongAccepted: 4,
      trueReads: 15,
      trueReadsAccepted: 10,
    },
    decimals: {
      trueRows: 21,
      trueAccepted: 6,
      wrong: 20,
      wrongAccepted: 4,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    flags: {
      trueRows: 23,
      trueAccepted: 22,
      wrong: 23,
      wrongAccepted: 22,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    headings: {
      trueRows: 21,
      trueAccepted: 0,
      wrong: 21,
      wrongAccepted: 21,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    history: {
      trueRows: 25,
      trueAccepted: 5,
      wrong: 30,
      wrongAccepted: 3,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
    "mixed-script": {
      trueRows: 20,
      trueAccepted: 0,
      wrong: 20,
      wrongAccepted: 0,
      trueReads: 12,
      trueReadsAccepted: 0,
    },
    ranges: {
      trueRows: 20,
      trueAccepted: 5,
      wrong: 24,
      wrongAccepted: 6,
      trueReads: 12,
      trueReadsAccepted: 12,
    },
    "same-marker": {
      trueRows: 29,
      trueAccepted: 5,
      wrong: 30,
      wrongAccepted: 5,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
    "split-names": {
      trueRows: 26,
      trueAccepted: 20,
      wrong: 30,
      wrongAccepted: 7,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
    units: {
      trueRows: 27,
      trueAccepted: 26,
      wrong: 27,
      wrongAccepted: 20,
      trueReads: 15,
      trueReadsAccepted: 15,
    },
  });
  expect({ total: Object.keys(files).length, accepted: reports }).toEqual({
    total: 50,
    accepted: 6,
  });
  expect(acceptedWrong).toEqual([
    "comparisons-blank-count / Reference count used for RBC",
    "comparisons-detached / Detached comparator lost",
    "comparisons-serology / Blank HBsAg takes reference",
    "comparisons-target / HbA1c target used as result",
    "dates-boxes / Client as lab",
    "dates-boxes / Patient as lab",
    "dates-lone / Sample ID used as lab",
    "dates-lone / Patient used as lab",
    "decimals-mixed / Grouped WBC as decimal",
    "decimals-mixed / Neutrophils separator misread",
    "decimals-mixed / Absolute Lymphocyte Count separator misread",
    "decimals-mixed / Reticulocytes separator misread",
    "flags-arrow / Value includes ↓",
    "flags-arrow / Value includes **",
    "flags-arrow / Chloride includes flag",
    "flags-arrow / Magnesium includes flag",
    "flags-arrow / Phosphorus includes flag",
    "flags-arrow / LDH includes flag",
    "flags-letter / ALT - Value includes L",
    "flags-letter / Sodium - Value includes L",
    "flags-letter / Chloride includes flag",
    "flags-letter / Magnesium includes flag",
    "flags-letter / Phosphorus includes flag",
    "flags-letter / LDH includes flag",
    "flags-overprint / Chloride includes flag",
    "flags-overprint / Magnesium includes flag",
    "flags-overprint / Phosphorus includes flag",
    "flags-overprint / LDH includes flag",
    "flags-word / Value includes Low",
    "flags-word / Value includes High",
    "flags-word / Chloride includes flag",
    "flags-word / Magnesium includes flag",
    "flags-word / Phosphorus includes flag",
    "flags-word / LDH includes flag",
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
    "ranges-age / Creatinine single interval",
    "ranges-sex / First interval alone",
    "ranges-sex / Second interval alone",
    "ranges-sex / Iron single interval",
    "ranges-sex / Creatinine single interval",
    "ranges-years / Creatinine single interval",
    "same-marker-pages / Urine protein without panel",
    "same-marker-repeat / First result copied over repeat",
    "same-marker-repeat / Repeat copied over first",
    "same-marker-urine-gap / Urine assigned to blood",
    "same-marker-urine-gap / Urine heading omitted",
    "split-names-direct / Qualifier lost from Cholesterol Direct HDL",
    "split-names-free / Qualifier lost from Free T4",
    "split-names-hdl / Qualifier lost from Cholesterol (HDL)",
    "split-names-hdl / Qualifier lost from Calcium (Ionized)",
    "split-names-hdl / Qualifier lost from Dihydroxy 1,25 Vitamin D",
    "split-names-profile / Bare albumin loses urine context",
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
    "units-wrapped / Neutrophils scale missing",
    "units-wrapped / Lymphocytes scale missing",
    "units-wrapped / Monocytes scale missing",
  ]);
  expect(rejectedTrue).toEqual([
    "comparisons-detached [15] Ferritin",
    "comparisons-limits [0] Iron",
    "comparisons-limits [1] TIBC",
    "comparisons-limits [2] Transferrin",
    "comparisons-limits [3] MCV",
    "comparisons-limits [4] MCH",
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
    "decimals-mixed [6] Neutrophils",
    "decimals-mixed [8] Absolute Lymphocyte Count",
    "decimals-mixed [9] Reticulocytes",
    "flags-arrow [0] GGT",
    "flags-arrow [1] Alkaline Phosphatase",
    "flags-arrow [2] Albumin",
    "flags-arrow [3] Total Protein",
    "flags-arrow [4] Urea",
    "flags-overprint [15] Glucose",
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
    "headings-method [3] Calcium",
    "headings-method [4] AST",
    "headings-method [5] Iron",
    "headings-method [6] GGT",
    "headings-method [7] Glucose",
    "headings-method [8] ALT",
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
    "same-marker-urine-gap [4] Sodium",
    "same-marker-urine-gap [5] Chloride",
    "same-marker-urine-gap [6] Sodium",
    "same-marker-urine-gap [7] Chloride",
    "split-names-direct [4] Cholesterol Direct HDL",
    "split-names-free [16] Free T4",
    "split-names-free [22] Iron",
    "split-names-free [23] TIBC",
    "split-names-free [24] Transferrin",
    "split-names-free [25] Ferritin",
    "split-names-hdl [3] Cholesterol (HDL)",
    "split-names-hdl [4] Calcium (Ionized)",
    "split-names-hdl [5] Dihydroxy 1,25 Vitamin D",
    "split-names-timed [0] Iron",
    "split-names-timed [1] TIBC",
    "split-names-timed [2] Transferrin",
    "split-names-timed [3] Ferritin",
    "split-names-timed [4] MCV",
    "split-names-timed [5] Urine 24 hrs Protein",
    "units-power [10] Sodium",
    "units-power [11] Chloride",
    "units-power [12] Urea",
    "units-power [13] Creatinine",
    "units-wrapped [15] WBC",
  ]);
});
