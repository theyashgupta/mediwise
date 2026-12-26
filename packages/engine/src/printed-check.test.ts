import { expect, test } from "vitest";
import {
  checkPrinted,
  preparePrintedCheck,
  type PrintedRead,
  type PrintedRow,
} from "./printed-check.js";

type Marker = {
  name: string;
  value: string | number;
  unit: string | null;
  range: string | null;
  page?: number;
};
type Truth = { markers: Marker[]; collectedAt: string | null; reportedAt: string | null };
const samples = [
  "intl-au-hba1c-dual",
  "intl-de-decimal-comma",
  "intl-us-quest-style",
  "sample-2024",
  "sample-2025",
];
declare global {
  interface ImportMeta {
    glob(
      pattern: string[],
      options: { eager: true; query: "?raw"; import: "default" },
    ): Record<string, string>;
  }
}
const files = import.meta.glob(
  [
    "../fixtures/printed-check/*.txt",
    "../../../apps/api/fixtures/printed/*.json",
    "../../../docs/research/medgemma-2-results/**/medgemma-*-{text,image}-*.json",
  ],
  { eager: true, query: "?raw", import: "default" },
);

function pagesFor(sample: string) {
  return sample === "intl-uk-nhs-app-style"
    ? []
    : files[`../fixtures/printed-check/${sample}.txt`]!.split("\f").slice(0, -1);
}
function tuple(m: Marker, page: number): PrintedRow {
  return [m.name, m.value, m.unit, m.range, page];
}
const reports = samples.map((sample) => {
  const pages = pagesFor(sample);
  const truth: Truth = JSON.parse(files[`../../../apps/api/fixtures/printed/${sample}.json`]!);
  const rows = truth.markers.map((m, i) =>
    tuple(m, pages.length === 1 || i < 39 ? 1 : i < 81 ? 2 : 3),
  );
  return {
    sample,
    pages,
    rows,
    collectedAt: truth.collectedAt,
    reportedAt: truth.reportedAt,
    labName: sample === "sample-2024" ? "Sunrise Diagnostics" : undefined,
  };
});

test("all 264 printed results and dates pass with no missed lines", () => {
  expect(reports.flatMap((r) => r.rows)).toHaveLength(264);
  for (const report of reports) {
    expect
      .soft(checkPrinted(report.pages, report), report.sample)
      .toEqual({ rejectedRows: [], rejectedDates: [], misses: [], labNameRemoved: false });
  }
});

type Mismatch = {
  field: string;
  model?: {
    rawName: string;
    value: string | number;
    pageIndex: number;
    unit?: string;
    referenceText?: string;
  };
};
type Run = {
  rows: {
    sample: string;
    requests: { raw: string }[];
    mismatches: Mismatch[];
    validFinal: boolean;
  }[];
};
function answer(raw: string) {
  const data: { panels?: { rows: (PrintedRow | Marker)[] }[]; error?: unknown } = JSON.parse(
    raw.replace(/^```(?:json)?|```\s*$/g, ""),
  );
  if (data.error) return [];
  return data.panels!.flatMap((p) =>
    p.rows.map((row) => ("name" in row ? tuple(row, row.page!) : row)),
  );
}
function sameModel(row: PrintedRow, m: Mismatch) {
  const model = m.model;
  if (!model || model.rawName !== row[0].trim() || model.pageIndex !== Math.max(0, row[4] - 1))
    return false;
  const value = String(row[1])
    .replace(",", ".")
    .replace(/\s*[HL*↑↓]$/, "");
  return (
    (String(model.value) === String(row[1]) || Number(model.value) === Number(value)) &&
    (model.unit ?? "") === (row[2]?.trim() ?? "") &&
    (model.referenceText ?? "") === (row[3]?.trim() ?? "")
  );
}
const aliasReason = "The scorer accepts an eGFR alias that differs from the printed name.";
const pageReason = "The image answer cites page 1 for a result on page 2 or 3.";
const repeatedPageErrors = [
  39, 40, 41, 42, 44, 45, 46, 48, 49, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66,
  67, 68, 69, 70, 71, 72, 73, 74, 75, 77, 78, 79, 80, 81, 82, 83, 85, 86, 87, 88, 89, 90, 91, 92,
  93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 107, 108,
];
const replayExceptions = [
  { id: "26b-image-schema-off/intl-us-quest-style", indices: [4], reason: aliasReason },
  { id: "26b-text-schema-off/intl-us-quest-style", indices: [4], reason: aliasReason },
  { id: "26b-text-schema-off/sample-2024", indices: [47, 48], reason: aliasReason },
  { id: "26b-text-schema-off/sample-2025", indices: [47, 48], reason: aliasReason },
  {
    id: "e4b-image-schema-off/intl-de-decimal-comma",
    indices: [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
    reason: "The previous result occupies the page field.",
  },
  {
    id: "26b-image-schema-off/sample-2024",
    indices: [
      41, 43, 44, 45, 46, 47, 48, 50, 51, 52, 53, 55, 56, 57, 58, 59, 60, 61, 62, 63, 65, 66, 67,
      68, 70, 73, 74, 76, 77, 78, 79, 81, 82, 83, 85, 86, 87, 89, 90, 93, 94, 95, 96, 98, 99, 101,
    ],
    reason: pageReason,
  },
  { id: "e4b-image-schema-off/sample-2025", indices: [39], reason: pageReason },
  {
    id: "e4b-image-schema-off-header/sample-2024",
    indices: [
      39, 40, 42, 44, 45, 46, 48, 49, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66,
      67, 68, 69, 70, 71, 72, 73, 74, 75, 77, 78, 79, 80, 81, 82, 84, 85, 86, 87, 88, 89, 90, 91,
      92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 106, 107,
    ],
    reason: pageReason,
  },
  {
    id: "e4b-image-schema-off-header/sample-2025",
    indices: [
      39, 40, 41, 42, 44, 45, 46, 48, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 66,
      67, 68, 69, 70, 71, 72, 73, 74, 75, 77, 78, 79, 80, 81, 82, 83, 85, 86, 87, 88, 89, 90, 91,
      92, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105, 106, 107, 108,
    ],
    reason: pageReason,
  },
  ...[1, 2, 3].map((n) => ({
    id: `e4b-image-schema-off-temp0-${n}/sample-2024`,
    indices: repeatedPageErrors,
    reason: pageReason,
  })),
];

test("stored MedGemma text and image answers reject every invented and wrong value", () => {
  const root = "../../../docs/research/medgemma-2-results/";
  const exceptions: Record<string, number[]> = {};
  let total = 0,
    bad = 0;
  for (const [path, content] of Object.entries(files)) {
    if (!path.startsWith(root)) continue;
    const name = path.split("/").at(-1)!;
    const run: Run = JSON.parse(content);
    for (const { sample, requests, mismatches, validFinal } of run.rows) {
      const pages = pagesFor(sample);
      for (const { raw } of requests) {
        const rows = answer(raw);
        total += rows.length;
        const { rejectedRows } = checkPrinted(pages, { rows });
        const failures = new Map(rejectedRows.map((r) => [r.index, r.rule]));
        if (!pages.length)
          expect(rejectedRows).toEqual(
            rows.map((_, index) => ({ index, rule: "L1", reason: "text_mismatch" })),
          );
        if (!validFinal && rows.length) {
          const truth = reports.find((r) => r.sample === sample)!;
          rows.forEach((row, i) => expect(failures.has(i)).toBe(!trueRow(row, truth.rows)));
        }
        const mismatched = new Set<number>();
        for (const m of mismatches.filter((m) =>
          ["invented", "value", "unit", "range"].includes(m.field),
        )) {
          const i = rows.findIndex((row) => sameModel(row, m));
          expect.soft(i, JSON.stringify(m)).toBeGreaterThanOrEqual(0);
          mismatched.add(i);
          if (["value", "invented"].includes(m.field)) {
            bad++;
            expect.soft(failures.has(i), JSON.stringify(m)).toBe(true);
          }
        }
        if (validFinal && pages.length)
          for (const [i, rule] of failures) {
            if (mismatched.has(i)) continue;
            expect(rule).toBe("L1");
            const run = name
              .replace(/^medgemma-medgemma2_/, "")
              .replace("-q4_K_M", "")
              .replace(".json", "");
            const id = run + "/" + sample;
            (exceptions[id] ??= []).push(i);
          }
      }
    }
  }
  expect({ total, bad }).toEqual({ total: 3548, bad: 155 });
  expect(exceptions).toEqual(
    Object.fromEntries(replayExceptions.map(({ id, indices }) => [id, indices])),
  );
});

function* mutations(rows: PrintedRow[], index: number, swap: number): Generator<PrintedRow> {
  const [name, value, unit, range, page] = rows[index]!;
  const next = rows[(index + 1) % rows.length]!;
  const replace = (v: PrintedRow[1]): PrintedRow => [name, v, unit, range, page];
  const raw = String(value);
  for (const [i, d] of [...raw].entries()) {
    if (!/\d/.test(d)) continue;
    for (const step of [-1, 1]) {
      yield replace(raw.slice(0, i) + ((Number(d) + step + 10) % 10) + raw.slice(i + 1));
    }
  }
  if (/^\d+([.,]\d+)?$/.test(raw)) {
    const n = Number(raw.replace(",", "."));
    yield replace(n * 10);
    yield replace(n / 10);
  }
  for (const other of rows) yield replace(other[1]);
  for (const n of range?.match(/\d+(?:[.,]\d+)?/g) ?? []) yield replace(n);
  yield ["Unprinted " + name, value, unit, range, page];
  yield [name, value, rows[swap]![2], range, page];
  yield [name, value, "zz/L", range, page];
  yield [next[0], value, unit, range, page];
  yield [name, value, next[2], range, page];
  yield [name, value, unit, next[3], page];
  if (range)
    yield [name, value, unit, range.replace(/\d/, (d) => String((Number(d) + 1) % 10)), page];
  yield [name, value, unit, range, page + 1];
}

/** Omitted fields make no assertion under L3 and L4. */
function trueRow([name, value, unit, range, page]: PrintedRow, rows: PrintedRow[]) {
  const canonical = (v: string | number) => {
    const raw = String(v).replace(",", ".").toLowerCase();
    return /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw;
  };
  return rows.some(
    ([n, v, u, r, p]) =>
      name === n &&
      page === p &&
      canonical(v) === canonical(value) &&
      (unit === null || unit.toLowerCase() === u?.toLowerCase()) &&
      (range === null || range.replace(/\s/g, "") === r?.replace(/\s/g, "")),
  );
}

test("every single-row mutation fails when the read ends at the changed row", () => {
  let seed = 251,
    count = 0;
  const passed: PrintedRow[] = [];
  for (const { rows, pages } of reports) {
    const check = preparePrintedCheck(pages);
    for (let i = 0; i < rows.length; i++) {
      const earlier = rows.slice(0, i);

      /**
       * Keep earlier claims because check assigns printed results in row order.
       *
       * @remarks
       * Later rows with the same name and page can trigger the `ordered` check.
       * These mutations must fail even without that extra check.
       */
      function checkMutation(row: PrintedRow) {
        count++;
        const result = check({ rows: [...earlier, row] });
        if (!result.rejectedRows.some((r) => r.index === i)) passed.push(row);
      }

      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      for (const row of mutations(rows, i, seed % rows.length)) {
        if (trueRow(row, rows)) continue;
        if (row[1] !== rows[i]![1]) {
          const bare: PrintedRow = [row[0], row[1], null, null, row[4]];
          if (!trueRow(bare, rows)) checkMutation(bare);
        }
        checkMutation(row);
      }
    }
  }
  expect({ count, passed }).toEqual({ count: 53915, passed: [] });
}, 60000);

function rule(
  text: string,
  value: string | number,
  unit: string | null = null,
  range: string | null = null,
  name = "Urea",
) {
  return checkPrinted([text], { rows: [[name, value, unit, range, 1]] }).rejectedRows[0]?.rule;
}

test("L1 matches a complete name including its wrapped prefix", () => {
  for (const name of ["HDL Cholesterol", "Cholesterol/HDL ratio", "HDL\nCholesterol"]) {
    expect(rule(name + "  6", 6, null, null, "Cholesterol")).toBe("L1");
  }
  expect(rule("Urea Nitrogen  6", 6)).toBe("L1");
  expect(rule("HDL\nCholesterol   6", 6, null, null, "ｈｄｌ-cholesterol")).toBeUndefined();
  expect(rule("Urea  6", 6, null, null, "Urea Nitrogen")).toBe("L1");
});

test("L2 compares whole values, preserves inequalities and ignores flags", () => {
  for (const flag of ["H", "L", "*", "↑", "↓"])
    expect(rule("Urea  5" + flag + "  mg/L", 5)).toBeUndefined();
  for (const value of ["15", "5.2", "<5", "> 5", "≤5", "5.\n2", "5\n.2"]) {
    expect(rule("Urea  " + value, 5)).toBe("L2");
  }
  expect(rule("Urea >  90", 90)).toBe("L1");
  expect(rule("Urea  5  mg/L  3-7  6", 5)).toBe("L5");
  expect(rule("Urea 5 mg/L 3-8 7", 7)).toBe("L5");
  expect(rule("Urea  5  mg/L  3-7  6", 5, "mg/L")).toBe("L5");
  expect(rule("Urea  > 90", 90)).toBe("L2");
  expect(rule("Urea  > 90", "> 90")).toBeUndefined();
  expect(rule("Urea  Non Reactive", "NON reactive")).toBeUndefined();
  expect(rule("Urea  Non Reactive", "Reactive")).toBe("L2");
  expect(rule("Urea  Non\n    Reactive", "Non Reactive")).toBe("L2");
});

test("L3 requires a whole unit and treats micro signs alike", () => {
  for (const u of ["ug/L", "µg/l", "μG/L", null]) expect(rule("Urea 5 µg/L", 5, u)).toBeUndefined();
  for (const u of ["g/L", "µg", "mg/L", "L"]) expect(rule("Urea 5 µg/L", 5, u)).toBe("L3");
});

test("L4 keeps the comparator and order and follows only range continuations", () => {
  const text = "Urea  5  mg/L\n  Male: 3 - 8\n  Female: 2 - 7\nIron  6  mg/L  < 9";
  for (const range of ["3-8", "2 to 7", null]) expect(rule(text, 5, "mg/L", range)).toBeUndefined();
  for (const range of ["8-3", "3-7", "<9"]) expect(rule(text, 5, null, range)).toBe("L4");
  expect(rule("Urea  5  mg/L  3 -\n     8", 5, "mg/L", "3-8")).toBeUndefined();
  expect(rule("Urea 5 mg/L >= 3", 5, null, "> 3")).toBe("L4");
  expect(rule("Urea 5 mg/L > OR = 3", 5, null, "≥3")).toBeUndefined();
});

test("L5 assigns a token once and disambiguates multiple results by adjacent unit", () => {
  const row: PrintedRow = ["Urea", 5, "mg/L", null, 1];
  const rows = [row, row];
  expect(checkPrinted(["Urea 5 mg/L"], { rows }).rejectedRows).toEqual([
    { index: 1, rule: "L5", reason: "text_mismatch" },
  ]);
  expect(checkPrinted(["Urea 5 mg/L\nUrea 5 mg/L"], { rows }).rejectedRows).toEqual([]);
  expect(rule("Urea 4 5 mg/L", 4, "mg/L")).toBe("L5");
  expect(rule("Urea 4 5 mg/L", 5)).toBe("L5");
  expect(rule("Urea 4 5 mg/L", 5, "mg/L")).toBe("L5");
  expect(rule("Urea 4 mg/L 5", 4)).toBe("L5");
  expect(rule("Urea 4 mg/L 5", 4, "mg/L")).toBe("L5");
});

test("L6 dates require their own labels on pages one or two and ambiguity disclosure", () => {
  const page = "Collected: 03/04/2025  Reported: 2025-04-14";
  const read = { rows: [], collectedAt: "2025-04-03", reportedAt: "2025-04-14" };
  expect(checkPrinted(["", page], read).rejectedDates).toEqual([
    { field: "collectedAt", reason: "text_mismatch", rule: "L6" },
  ]);
  expect(checkPrinted([page], { ...read, dateAmbiguous: true }).rejectedDates).toEqual([]);
  const both = ["collectedAt", "reportedAt"].map((field) => ({
    field,
    rule: "L6",
    reason: "text_mismatch",
  }));
  expect(checkPrinted(["", "", page], read).rejectedDates).toEqual(both);
  expect(
    checkPrinted(["DOB: 03/04/2025\nCollected: 2025-04-14"], { ...read, dateAmbiguous: true })
      .rejectedDates,
  ).toEqual(both);
  expect(
    checkPrinted(["Reported: 2025-02-30"], { rows: [], reportedAt: "2025-02-30" }).rejectedDates,
  ).toEqual(both.slice(1));
});

test("L7 removes a missing lab name without rejecting rows", () => {
  const read = { rows: [], labName: "Example Lab" };
  expect(checkPrinted(["Example Labs", "Example Lab"], read)).toEqual({
    labNameRemoved: true,
    rejectedDates: [],
    rejectedRows: [],
    misses: [],
  });
  expect(checkPrinted(["EXAMPLE  LAB"], read).labNameRemoved).toBe(false);
});

test("R2 reports the page and line of each uncovered catalog alias with a number", () => {
  const text = "Urea  5\nUrea  5\nUnknown 9\nUrea\nHDL Cholesterol  6";
  expect(checkPrinted([text], { rows: [["Urea", 5, null, null, 1]] }).misses).toEqual(
    [2, 5].map((line) => ({ page: 1, line, rule: "R2", reason: "low_coverage" })),
  );
});

test("decimal commas and grouping distinguish ambiguous three-digit fractions", () => {
  for (const [raw, n] of [
    ["1,2", 1.2],
    ["0,125", 0.125],
    ["1,50,000", 150000],
    ["1,234,567", 1234567],
  ] as const) {
    expect(rule("Urea " + raw, n)).toBeUndefined();
  }
  for (const n of [1200, 1.2]) {
    expect(rule("Urea 1,200", n)).toBe("L2");
    expect(rule("Iron 2,5\nUrea 1.200", n)).toBe("L2");
  }
  expect(rule("Urea 1,200", "1,200")).toBeUndefined();
});

test("multipliers and superscript exponents cannot supply or silently rescale the result", () => {
  for (const unit of ["x 10^3", "x10^3/uL", "10^9/L", "×10³/µL", "10⁹/L", "x 1000/µL"]) {
    const text = "Urea 1.2 " + unit;
    for (const n of [3, 9, 10, 1000, 1200]) expect(rule(text, n)).toBe("L2");
    expect(rule(text, 1.2)).toBeUndefined();
    expect(rule(text, 1.2, unit)).toBeUndefined();
    expect(rule(text, 1.2, "/µL")).toBe("L3");
  }
  expect(rule("Urea  10 ^ 3 /µL", 10)).toBe("L2");
});

test("range bounds, dates, ages, method numbers and unit digits never back a value", () => {
  for (const [line, n] of [
    ["Urea 4.0 - 6.0", 4],
    ["Urea 5 mg/L 4-6", 6],
    ["Urea 5 mg/L 4-6", 4],
    ["Urea 03/04/2025", 3],
    ["Urea 25 years", 25],
    ["Urea 5 mg/L Age 25 years", 25],
    ["Urea 5 age 25 years", 25],
    ["Urea 5 mg/L CKD-EPI 2021 mg/L", 2021],
    ["Urea 5 1.73 m2", 1.73],
    ["Urea  1.73m2", 1.73],
    ["Urea  1.73 m²", 1.73],
    ["Urea 5 mL/min/1.73m2", 2],
    ["Urea  CKD-EPI 2021", 2021],
  ] as const) {
    expect.soft(rule(line, n), line).toBe("L2");
  }
});

test("Devanagari digits and mixed Hindi pages cannot back a read", () => {
  expect(rule("Urea ५", 5)).toBe("L1");
  expect(rule("जाँच\nUrea 5", 5)).toBe("L1");
  expect(
    checkPrinted(["Example Lab\nCollected: 2025-03-12\nUrea 5", "जाँच"], {
      rows: [["Urea", 5, null, null, 1]],
      collectedAt: "2025-03-12",
      labName: "Example Lab",
    }),
  ).toMatchObject({
    rejectedRows: [{ index: 0, rule: "L1" }],
    rejectedDates: [{ field: "collectedAt", rule: "L6" }],
    labNameRemoved: true,
  });
});

test("L5 rejects unpaired or repeated measurements even if the read supplies a unit", () => {
  for (const [line, name, u, a, b] of [
    ["HbA1c   8.4   6.1   %   4.0 - 5.6", "HbA1c", "%", 8.4, 6.1],
    ["Urea 30 28 mg/dL", "Urea", "mg/dL", 30, 28],
    ["Urea 4 5 mg/L", "Urea", "mg/L", 4, 5],
    ["Urea 4 mg/L 5 mg/L", "Urea", "mg/L", 4, 5],
  ] as const)
    for (const n of [a, b])
      for (const unit of [u, null]) expect(rule(line, n, unit, null, name)).toBe("L5");
  expect(rule("Urea 4 x10E3/uL 5 10*3/uL", 4, "x10E3/uL")).toBe("L5");
  const text = "HbA1c 6.6 % 49 mmol/mol";
  expect(
    checkPrinted([text], {
      rows: [
        ["HbA1c", 6.6, "%", null, 1],
        ["HbA1c", 49, "mmol/mol", null, 1],
      ],
    }).rejectedRows,
  ).toEqual([]);
  expect(rule(text, 49, null, null, "HbA1c")).toBe("L5");
});

test("L1 distinguishes Neutrophils % from Neutrophils #", () => {
  for (const [a, b] of [
    ["%", "#"],
    ["#", "%"],
  ] as const) {
    expect(rule("Neutrophils " + a + "  35", 35, null, null, "Neutrophils " + b)).toBe("L1");
    expect(rule("Neutrophils " + a + "  35", 35, null, null, "Neutrophils " + a)).toBeUndefined();
  }
});

test("L1 requires text-only qualifiers before or after the printed result", () => {
  for (const [text, partial, full, value] of [
    ["Cholesterol 45 mg/dL > 40\n(HDL)", "Cholesterol", "Cholesterol (HDL)", 45],
    ["HDL   Direct\nCholesterol 45 mg/dL > 40", "Cholesterol", "HDL Direct Cholesterol", 45],
    ["Reverse\nT3  30  ng/dL", "T3", "Reverse T3", 30],
    ["Urinary\nSodium  120  mmol/L", "Sodium", "Urinary Sodium", 120],
    ["Fetal\nHemoglobin  12  g/dL", "Hemoglobin", "Fetal Hemoglobin", 12],
  ] as const) {
    expect(rule(text, value, null, null, partial), text).toBe("L1");
    expect(rule(text, value, null, null, full), text).toBeUndefined();
  }
});

test("L2 rejects comments, targets, historical prose and trailing comparators", () => {
  for (const [text, name, value] of [
    ["HbA1c  7.0  Good control", "HbA1c", 7],
    ["HbA1c 7.0 % is the goal for most adults.", "HbA1c", 7],
    ["HbA1c < 5.7 % Non-diabetic", "HbA1c", "<5.7"],
    ["Creatinine 1.1 on previous report dated 10/01/2024", "Creatinine", 1.1],
    ["Urea 90 +", "Urea", 90],
    ["Urea 90 >", "Urea", 90],
    ["Urea 90 and above", "Urea", 90],
  ] as const)
    expect(rule(text, value, null, null, name), text).toBe("L2");
});

test("L1 retains digits in the name column", () => {
  const line = "CA 125   12.5   U/mL   < 35";
  for (const n of [125, 12.5]) expect(rule(line, n, null, null, "CA")).toBe("L1");
  expect(rule(line, 12.5, "U/mL", "<35", "CA 125")).toBeUndefined();
  expect(rule("CA 125   Negative", 125, null, null, "CA")).toBe("L1");
  expect(rule("CA 125   Negative", "Negative", null, null, "CA 125")).toBeUndefined();
  expect(rule("Vitamin B 12   620   pg/mL", 620, "pg/mL", null, "Vitamin B 12")).toBeUndefined();
});

test("L2 requires document evidence for decimal points before three digits", () => {
  expect(rule("Urea 6.500", 6.5)).toBe("L2");
  expect(rule("Urea 6.500", 6500)).toBe("L2");
  expect(rule("Urea 6 250", 6)).toBe("L5");
  expect(rule("Urea 6 250", 6250)).toBe("L5");
  expect(rule("Urea 6 1000", 6)).toBe("L5");
  expect(rule("Urea 6 250", 250)).toBe("L5");
  const read = { rows: [["Urea", 6.5, null, null, 1] as PrintedRow] };
  expect(checkPrinted(["Urea 6.500", "Iron 7.25"], read).rejectedRows).toEqual([]);
  expect(checkPrinted(["Urea 6.500", "Iron 7.25\nSodium 3,5"], read).rejectedRows).toEqual([
    { index: 0, rule: "L2", reason: "text_mismatch" },
  ]);
});

test("L2 rejects a blank result with a range or a detached exponent", () => {
  expect(rule("Urea   10-50   mg/dL", "10-50")).toBe("L2");
  for (const unit of ["", " /hpf", " /lpf"])
    expect(rule("Urea  1-2" + unit, "1-2")).toBeUndefined();
  for (const text of ["9\nUrea 10 /L", "Urea 10 /L\n12"]) expect(rule(text, 10)).toBe("L2");
});

test("L2 through L4 accept complete fields with flags, attached units and labelled ranges", () => {
  for (const unit of ["x10E3/uL", "10*3/uL"])
    expect(rule("Urea  3  " + unit, 3, unit)).toBeUndefined();
  for (const flag of ["H", "High", "L"])
    for (const tail of [flag + " mg/L", "mg/L " + flag])
      expect(rule("Urea  5 " + tail, 5, "mg/L")).toBeUndefined();
  for (const range of ["(10 - 50)", "Upto 40", "Desirable : < 200"])
    expect(rule("Urea  30  mg/dL  " + range, 30, "mg/dL", range)).toBeUndefined();
  expect(rule("Urea 60%", 60, "%")).toBeUndefined();
  expect(rule("Urea 30mg/dL", 30, "mg/dL")).toBeUndefined();
  expect(rule("Urea  :  30", 30)).toBeUndefined();
  expect(rule("Urea  < 0.01", "<0.01")).toBeUndefined();
  expect(rule("Urea  >90", "> 90")).toBeUndefined();
  expect(rule("1. Urea  30", 30)).toBeUndefined();
  expect(
    rule("Urea  Non Reactive    Non Reactive", "Non Reactive", null, "Non Reactive"),
  ).toBeUndefined();
  expect(
    rule("Urea 5 mg/L\nMale: 3 - 8\nFemale: 2 - 7", 5, "mg/L", "Male: 3 - 8, Female: 2 - 7"),
  ).toBeUndefined();
});

test("L6 recognises printed date labels at line and column starts, including ISO times", () => {
  for (const label of [
    "Collection Time :",
    "Date taken",
    "Prélèvement",
    "Collected Date & Time",
    "Entnahmedatum",
    "Sample Drawn",
  ]) {
    expect(
      checkPrinted([label + " 2025-03-12T08:00"], { rows: [], collectedAt: "2025-03-12" })
        .rejectedDates,
      label,
    ).toEqual([]);
  }
  for (const label of ["Report Print Time :", "Reporting Time", "Report Released", "Édité le"]) {
    expect(
      checkPrinted(["Status: final   " + label + " 2025-03-12T08:00"], {
        rows: [],
        reportedAt: "2025-03-12",
      }).rejectedDates,
      label,
    ).toEqual([]);
  }
  expect(
    checkPrinted(["Previously reported on 2025-03-12"], { rows: [], reportedAt: "2025-03-12" })
      .rejectedDates,
  ).toEqual([{ field: "reportedAt", reason: "text_mismatch", rule: "L6" }]);
});

test("L6 uses date order elsewhere on the page and rejects both reversed dates", () => {
  for (const [other, correct, wrong] of [
    ["23/03/2025", "2025-03-04", "2025-04-03"],
    ["03/23/2025", "2025-04-03", "2025-03-04"],
  ] as const) {
    const pages = ["DOB: " + other + "\nCollected: 04/03/2025"];
    expect(checkPrinted(pages, { rows: [], collectedAt: correct }).rejectedDates).toEqual([]);
    expect(
      checkPrinted(pages, { rows: [], collectedAt: wrong, dateAmbiguous: true }).rejectedDates,
    ).toEqual([{ field: "collectedAt", reason: "text_mismatch", rule: "L6" }]);
  }
  expect(
    checkPrinted(["Collected: 2025-03-12\nReported: 2025-03-11"], {
      rows: [],
      collectedAt: "2025-03-12",
      reportedAt: "2025-03-11",
    }).rejectedDates,
  ).toEqual(
    ["collectedAt", "reportedAt"].map((field) => ({ field, reason: "text_mismatch", rule: "L6" })),
  );
});

test("L7 excludes labelled identities and names embedded in longer fields", () => {
  const read = { rows: [], labName: "Example Lab" };
  for (const label of ["Requested by", "Referred by", "Doctor", "Patient", "Name", "Client"]) {
    for (const text of [label + ": Example Lab", "Order 1     " + label + ":    Example Lab"])
      expect(checkPrinted([text], read).labNameRemoved, text).toBe(true);
  }
  expect(checkPrinted(["The Example Lab Centre"], read).labNameRemoved).toBe(true);
  expect(checkPrinted(["Other field     Example Lab"], read).labNameRemoved).toBe(false);
  expect(checkPrinted(["Example Lab - Central"], read).labNameRemoved).toBe(false);
});

test("R2 tracks serials, specimen prefixes, split values and both column blocks independently", () => {
  const miss = { page: 1, line: 1, rule: "R2", reason: "low_coverage" };
  for (const text of [
    "1. Creatinine 4.2",
    "Sr. Potassium 7.1",
    "S. Potassium 7.1",
    "Creatinine\n4.2",
  ])
    expect(checkPrinted([text], { rows: [] }).misses, text).toEqual([miss]);
  const pages = ["Urea 30 mg/dL 10-50        Creatinine 4.2 mg/dL 0.5-1.2"];
  const rows: PrintedRow[] = [
    ["Urea", 30, "mg/dL", "10-50", 1],
    ["Creatinine", 4.2, "mg/dL", "0.5-1.2", 1],
  ];
  expect(checkPrinted(pages, { rows: [] }).misses).toEqual([miss, miss]);
  for (const row of rows) expect(checkPrinted(pages, { rows: [row] }).misses).toEqual([miss]);
  expect(checkPrinted(pages, { rows })).toEqual({
    rejectedRows: [],
    rejectedDates: [],
    misses: [],
    labNameRemoved: false,
  });
});

test("document conflicts, column headings and neighbouring lines decide which readings have printed evidence", () => {
  type Case = [
    text: string,
    read: PrintedRead,
    expected: "pass" | "L1" | "L2" | "L3" | "L4" | "L5" | "L6",
  ];
  const row = (
    name: string,
    value: string | number,
    unit: string | null = null,
    range: string | null = null,
    page = 1,
  ): PrintedRead => ({ rows: [[name, value, unit, range, page]] });
  const reported = (reportedAt: string): PrintedRead => ({ rows: [], reportedAt });
  const collected = (collectedAt: string): PrintedRead => ({ rows: [], collectedAt });
  const current = "Creatinine 2.1 mg/dL 0.7 - 1.3";
  const old = "Creatinine 1.1 mg/dL";
  const history = current + "\n\nPrevious results (10/01/2024)\n" + old;
  const limit = "HbA1c 8.4 % 4.0 - 5.6\nHbA1c < 5.7 %";
  const dates = "Reported: 14-Mar-2025\nSummary of earlier report\nReported: 10-Jan-2024";
  const serology = "HBsAg   Non Reactive   Reactive";
  const titre = "Anti Hbs Titre  <2.0  mIU/mL";
  const columns = "Test            Result      Previous    Unit";
  const cases: Case[] = [
    [limit, row("HbA1c", "<5.7", "%"), "L2"],
    [limit, row("HbA1c", 8.4, "%"), "pass"],
    ["HbA1c 8.4 %\nHbA1c <5.7 % 4-6", row("HbA1c", "<5.7", "%"), "L5"],
    [history, row("Creatinine", 2.1, "mg/dL"), "L5"],
    [history, row("Creatinine", 1.1), "L5"],
    [current + "\fCreatinine 1.1 mg/dl", row("Creatinine", 1.1, "mg/dL", null, 2), "L5"],
    [
      current + "\n" + old,
      {
        rows: [
          ["Creatinine", 2.1, "mg/dL", null, 1],
          ["Creatinine", 1.1, "mg/dL", null, 1],
        ],
      },
      "pass",
    ],
    [current + "\n\nCreatinine 2.10 mg/dL", row("Creatinine", 2.1), "pass"],
    [dates, reported("2025-03-14"), "L6"],
    [
      "Reported: 04/03/2025\nReported: 03/04/2025",
      { ...reported("2025-03-04"), dateAmbiguous: true },
      "L6",
    ],
    [" Date of Collection : 14-Mar-2025", collected("2025-03-14"), "pass"],
    [dates, reported("2024-01-10"), "L6"],
    ["Collected: 14-Mar-2025\fSample Collected On : 10-Jan-2024", collected("2025-03-14"), "L6"],
    ["Reported: 14-Mar-2025\fDate Reported: 2025-03-14", reported("2025-03-14"), "pass"],
    ["VLDL\nCholesterol 45 mg/dL", row("Cholesterol", 45), "L1"],
    ["VLDL\nCholesterol 45 mg/dL", row("VLDL Cholesterol", 45), "pass"],
    ["CA 125          Calcium    9.5    mg/dL", row("CA", 125), "L1"],
    ["CA 125          Calcium    9.5    mg/dL", row("Calcium", 9.5, "mg/dL"), "pass"],
    [serology, row("HBsAg", "Reactive"), "L2"],
    [serology, row("HBsAg", "Non Reactive"), "L2"],
    ["Test Reference Result\n" + serology, row("HBsAg", "Reactive", null, "Non Reactive"), "pass"],
    ["Test Reference Result\n" + serology, row("HBsAg", "Non Reactive"), "L2"],
    ["Test Result Reference\n" + serology, row("HBsAg", "Non Reactive", null, "Reactive"), "pass"],
    [titre, row("Anti Hbs Titre", "<2.0", "mIU/mL"), "L2"],
    [
      "Test      Result   Reference   Unit\nUrea               <5          mg/L",
      row("Urea", "<5", "mg/L"),
      "L2",
    ],
    [
      "Test      Result   Unit\nUrea      30       mg/L\nUrea      <5       mg/l",
      row("Urea", "<5", "mg/L"),
      "L5",
    ],
    ["Test            Result   Unit\n" + titre, row("Anti Hbs Titre", "<2.0", "mIU/mL"), "pass"],
    [
      "Test            Result   Unit\nTest            Reference   Unit\n" + titre,
      row("Anti Hbs Titre", "<2.0", "mIU/mL"),
      "L2",
    ],
    ["Cholesterol <200 mg/dL", row("Cholesterol", "<200", "mg/dL"), "L2"],
    ["Cholesterol <200 mg/dL 100 - 210", row("Cholesterol", "<200", "mg/dL"), "pass"],
    ["Cholesterol <200", row("Cholesterol", "<200"), "pass"],
    ["DOB: 23/03/2001\fCollected: 04/03/2025", collected("2025-03-04"), "pass"],
    ["DOB: 03/23/2001\fCollected: 04/03/2025", collected("2025-04-03"), "pass"],
    [
      "DOB: 03/23/2001\fCollected: 04/03/2025",
      { ...collected("2025-03-04"), dateAmbiguous: true },
      "L6",
    ],
    ["Collected: 04.03.2025", collected("2025-03-04"), "pass"],
    ["Collected: 04.03.2025", { ...collected("2025-04-03"), dateAmbiguous: true }, "L6"],
    ["TSH 2.345 uIU/mL 0.350 - 4.940", row("TSH", 2.345, "uIU/mL", "0.350 - 4.940"), "pass"],
    ["TSH 2.345 uIU/mL\nIron 0.350 mg/dL", row("TSH", 2.345), "pass"],
    [
      "Urea 30.5 mg/dL 10 - 50\n25 Hydroxy Vitamin D 11.8 ng/mL",
      row("Urea", 30.5, "mg/dL", "10 - 50"),
      "pass",
    ],
    ["Urea 30.5 mg/dL 10 - 50\n25", row("Urea", 30.5), "L2"],
    ["Urea 30.5 unknown", row("Urea", 30.5), "L2"],
  ];
  for (const [name, qualifier] of [
    ["Sodium", "24 Hour Urine"],
    ["Sodium", "Urine:"],
    ["Vitamin D", "1,25-Dihydroxy"],
    ["T4", "Free"],
    ["Cholesterol", "Total"],
    ["Bilirubin", "Indirect"],
    ["Cholesterol", "LDL"],
    ["Hemoglobin", "Fetal"],
    ["T3", "Reverse"],
    ["Sodium", "Urinary"],
    ["Cholesterol", "(HDL)"],
  ] as const) {
    const page = qualifier + "\n" + name + "  4.2  mg/L";
    cases.push([page, row(name, 4.2), "L1"], [page, row(qualifier + " " + name, 4.2), "pass"]);
  }
  for (const [name, part] of [
    ["Cholesterol", "HDL"],
    ["Bilirubin", "Direct"],
    ["T4", "Free"],
  ] as const) {
    const page = name + " 180 mg/dL < 200\n" + part + "\n" + name + " 45 mg/dL > 40";
    cases.push(
      [page, row(name, 180), "L1"],
      [page, row(name, 45), "L1"],
      [page, row(part + " " + name, 45), "L1"],
      [page, row(name + " " + part, 180), "L1"],
    );
  }
  for (const neighbour of ["LIVER FUNCTION TEST", "Urease UV", "End of report"]) {
    cases.push(
      [neighbour + "\nUrea 30 mg/dL", row("Urea", 30), "pass"],
      ["Urea 30 mg/dL\n" + neighbour, row("Urea", 30), "pass"],
    );
  }
  for (const oldValue of ["28", "28 L", "<5"]) {
    const suffix = oldValue.padEnd(12) + "mg/dL";
    cases.push(
      [
        columns + "\n\n" + "Urea".padEnd(28) + suffix,
        row("Urea", oldValue === "<5" ? "<5" : 28, "mg/dL"),
        "L2",
      ],
      [
        columns + "\n" + "Urea".padEnd(16) + "30".padEnd(12) + suffix,
        row("Urea", 30, "mg/dL"),
        "pass",
      ],
    );
  }
  for (const label of [
    "Date Collected:",
    "Sample Collected On :",
    "Date of Collection :",
    "Specimen Collected:",
    "Sample Collection Date :",
  ])
    cases.push([label + " 14-Mar-2025", collected("2025-03-14"), "pass"]);
  for (const label of ["Date Reported:", "Final Report Date:"])
    cases.push([label + " 14-Mar-2025", reported("2025-03-14"), "pass"]);
  for (const unit of [
    "mg %",
    "mL/min/1.73 m²",
    "mm/1st hr",
    "/cu.mm",
    "lakhs/cu.mm",
    "mg/24 hrs",
    "mg/g Cr",
    "gm%",
    "secs",
    "µg/mL FEU",
    "mg/dL (calc)",
  ])
    cases.push(["Urea 30 " + unit, row("Urea", 30, unit), "pass"]);
  for (const [text, read, expected] of cases) {
    const result = checkPrinted(text.split("\f"), read);
    expect
      .soft(
        [...result.rejectedRows, ...result.rejectedDates].map((r) => r.rule),
        JSON.stringify({ text, read }),
      )
      .toEqual(expected === "pass" ? [] : [expected]);
  }
});

test.each([
  ["CA 125\nAntigen 29.5 U/mL", "Antigen", 29.5, "CA 125 Antigen"],
  ["Corpuscular\nHemoglobin 29.5 pg", "Hemoglobin", 29.5, "Corpuscular Hemoglobin"],
  ["Creatinine 90 mL/min\nClearance", "Creatinine", 90, "Creatinine Clearance"],
  ["TSH 1.2 IU/L\nReceptor Antibody", "TSH", 1.2, "TSH Receptor Antibody"],
  ["Testosterone 30 ng/dL\nBioavailable", "Testosterone", 30, "Testosterone Bioavailable"],
  ["Corrected\nCalcium 9.5 mg/dL", "Calcium", 9.5, "Corrected Calcium"],
  ["Spot\nSodium 135 mmol/L", "Sodium", 135, "Spot Sodium"],
  ["Pleural Fluid\nAlbumin 3.5 g/dL", "Albumin", 3.5, "Pleural Fluid Albumin"],
  ["Hemoglobin 0.8 %\nF", "Hemoglobin", 0.8, "Hemoglobin F"],
  ["Cholesterol 45 mg/dL\nHDL (Ref. 2)", "Cholesterol", 45, "Cholesterol HDL (Ref. 2)"],
] as const)("L1 requires the complete wrapped name in %s", (text, short, value, full) => {
  expect(rule(text, value, null, null, short)).toBe("L1");
  expect(rule(text, value, null, null, full)).toBeUndefined();
});

test.each([
  ["LIVER FUNCTION TEST\nAlbumin 3.5 g/dL", "Albumin", 3.5],
  ["Urea 30 mg/dL\nUrease UV", "Urea", 30],
  ["Albumin 3.5 g/dL\nEnd of report", "Albumin", 3.5],
  ["Sodium 135 mmol/L\n(ISE Direct)", "Sodium", 135],
  ["Method: ISE Indirect\nSodium 135 mmol/L", "Sodium", 135],
  ["Corrected\n\nCalcium 9.5 mg/dL", "Calcium", 9.5],
] as const)(
  "L1 keeps the short name when no name fragment touches the row in %s",
  (text, name, value) => {
    expect(rule(text, value, null, null, name)).toBeUndefined();
  },
);

test("R2 still requires coverage when a result line contains header words", () => {
  for (const text of [
    "Potassium 7.1 mmol/L 3.5 - 5.1 Result rechecked",
    "Potassium 7.1 mmol/L 3.5 - 5.1    Result rechecked",
  ])
    expect(checkPrinted([text], { rows: [] }).misses).toEqual([
      { page: 1, line: 1, rule: "R2", reason: "low_coverage" },
    ]);
});

test("L1 never treats a bare name and integer as a measurement", () => {
  for (const text of ["CA 125", "CA 125\nMethod: CLIA"])
    expect(rule(text, 125, null, null, "CA")).toBe("L1");
  expect(rule("Cholesterol 45\nHDL (Ref. 2)", 45, null, null, "Cholesterol")).toBe("L1");
});

test("L6 ignores a separate time without letting it supply a date", () => {
  const read = { rows: [], collectedAt: "2025-03-12" };
  expect(
    checkPrinted(["Collection Date : 12-Mar-2025    Collection Time : 09:40 AM"], read)
      .rejectedDates,
  ).toEqual([]);
  expect(checkPrinted(["Collection Time : 09:40 AM"], read).rejectedDates).toEqual([
    { field: "collectedAt", rule: "L6", reason: "text_mismatch" },
  ]);
});

test("L3 accepts counts per cubic millimetre", () => {
  for (const unit of ["/mm3", "cells/mm³", "mill/mm3"])
    expect(rule("WBC  4500  " + unit, 4500, unit, null, "WBC")).toBeUndefined();
});
