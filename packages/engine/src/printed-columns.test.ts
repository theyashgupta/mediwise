import { expect, test } from "vitest";
import { tableHeader } from "./printed-columns.js";
import { checkPrinted, type PrintedRow } from "./printed-check.js";

const row: PrintedRow = ["Urea", 28, "mg/dL", null, 1];
const line = (...cells: string[]) =>
  cells
    .map((c) => c.padEnd(18))
    .join("")
    .trimEnd();

test.each([
  "Last visit",
  "Control",
  "Target",
  "Reference",
  "Method",
  "Previous result",
  "Flag",
  "Units",
])("a blank result cannot borrow the %s column", (column) => {
  const pages = [line("Test", "Result", column) + "\n" + line("Urea", "", "28")];
  expect(checkPrinted(pages, { rows: [["Urea", 28, null, null, 1]] }).rejectedRows).toHaveLength(1);
});

test("a reference-only header provides no measurement column", () => {
  expect(
    checkPrinted([line("Test", "Reference", "Unit") + "\n" + line("Urea", "28", "mg/dL")], {
      rows: [row],
    }).rejectedRows,
  ).toHaveLength(1);
});

test("a previous result header before the current result does not assign the old value", () => {
  const pages = [
    line("Test", "Previous Result", "Current Result", "Unit") +
      "\n" +
      line("Urea", "31", "28", "mg/dL"),
  ];
  expect(checkPrinted(pages, { rows: [row] }).rejectedRows).toEqual([]);
  expect(checkPrinted(pages, { rows: [["Urea", 31, "mg/dL", null, 1]] }).rejectedRows).toHaveLength(
    1,
  );
});

test("unit and range columns cannot rescue a value placed under a goal", () => {
  const pages = [
    line("Investigation", "Target", "Current", "Units", "Reference") +
      "\n" +
      line("Urea", "35", "28", "mg/dL", "17 - 43"),
  ];
  expect(checkPrinted(pages, { rows: [row] }).rejectedRows).toEqual([]);
  expect(checkPrinted(pages, { rows: [["Urea", 35, null, null, 1]] }).rejectedRows).toHaveLength(1);
});

test.each(["Previous Result", "Control Result", "Method", "Goal", "Flag"])(
  "%s alone is not a result column",
  (column) => {
    const page = line("Test", column) + "\n" + line("Urea", "          28");
    expect(checkPrinted([page], { rows: [["Urea", 28, null, null, 1]] }).rejectedRows).toHaveLength(
      1,
    );
  },
);

test("right-aligned previous values cannot fill an empty current column", () => {
  const page =
    line("Test", "Previous Result", "Current Result", "Unit") +
    "\n" +
    line("Urea", "          28", "", "mg/dL");
  expect(checkPrinted([page], { rows: [row] }).rejectedRows).toHaveLength(1);
});

test.each([
  ["Item", "Result", "Benchmark", "Unit"],
  ["Item", "Reading", "External", "Unit"],
  ["Attribute", "Value", "Level 2", "Unit"],
])("an unknown column blocks the whole table under %s", (...labels) => {
  const page = [
    line("Test", "Result", "Unit"),
    line(...labels),
    line("Urea", "28", "", "mg/dL"),
  ].join("\n");
  expect(checkPrinted([page], { rows: [row] }).rejectedRows).toHaveLength(1);
});

test("an unsplit cell spanning the result and control labels backs neither", () => {
  const page = "Metric            Result  Control\nUrea              28 mg/dL H";
  expect(checkPrinted([page], { rows: [row] }).rejectedRows).toHaveLength(1);
});

test("a numeric range needs its own printed reference column", () => {
  const rows: PrintedRow[] = [["Leucocytes", "3 - 6", "/hpf", null, 1]];
  const data = line("Leucocytes", "3 - 6", "/hpf");
  const header = line("Metric", "Value", "Unit");
  expect(checkPrinted([header + "\n" + data], { rows }).rejectedRows).toHaveLength(1);
  expect(
    checkPrinted([header.padEnd(54) + "Reference\n" + data.padEnd(54) + "0 - 4"], { rows })
      .rejectedRows,
  ).toEqual([]);
});

const repeated = (first: string, second: string, subtitle?: string) => {
  const heading = line("Test", "Collected", "Result", "Unit", "Reference Range");
  return [
    heading,
    line("Haemoglobin", first, "10.1", "g/dL", "12 - 15"),
    ...(subtitle ? ["", subtitle, heading] : []),
    line("Haemoglobin", second, "12.4", "g/dL", "12 - 15"),
  ].join("\n");
};

test.each([
  ["different days, adjacent", repeated("01/02/2024 09:00", "03/02/2025 09:10"), false],
  [
    "different days, separate",
    repeated("01/02/2024 09:00", "03/02/2025 09:10", "Annual Summary"),
    false,
  ],
  ["one day, adjacent", repeated("03/02/2025 09:00", "03/02/2025 09:10"), true],
  ["time only, adjacent", repeated("07:30", "11:15"), true],
  ["time only, separate", repeated("07:30", "11:15", "Trend"), false],
  ["same time", repeated("07:30", "07:30", "Comparative Data"), false],
  ["one time missing", repeated("07:30", "", "Annual Summary"), false],
  ["no time", repeated("", "", "Daily QC Run"), false],
  ["unknown subtitle", repeated("", "", "Your Last Health Check"), false],
] as const)("duplicate readings with %s", (_, page, allowed) => {
  const rows: PrintedRow[] = [
    ["Haemoglobin", 10.1, "g/dL", null, 1],
    ["Haemoglobin", 12.4, "g/dL", null, 1],
  ];
  const check = (claims: PrintedRow[]) => checkPrinted([page], { rows: claims }).rejectedRows;
  expect(check(rows)).toHaveLength(allowed ? 0 : 2);
  for (const claim of rows) expect(check([claim])).toHaveLength(allowed ? 0 : 1);
  expect(check(rows.reverse())).toHaveLength(2);
});

test("a grouped count elsewhere rules out decimal commas", () => {
  const pages = ["Count    2,40,000    /cumm\nUrea     1,250     mg/dL    0,5 - 2,5"];
  expect(
    checkPrinted(pages, { rows: [["Urea", 1.25, "mg/dL", null, 1]] }).rejectedRows,
  ).toHaveLength(1);
});

test("a long sequence of incomplete differential labels needs no backtracking", () => {
  expect(tableHeader("dlc % ".repeat(2000))).toBeUndefined();
});

const priorHeader = line("Test", "Result", "Previous", "Unit");
const priorOnly = line("Urea", "", "28", "mg/dL");
const measurement = line("Urea", "28", "mg/dL");
const standard = line("Test", "Result", "Unit");
const stacked =
  line("Test Name", "Present", "Previous", "Reference") +
  "\n" +
  line("", "Value", "Value", "Range");
const cases: [string, string, boolean][] = [
  ...[
    "Bio. Ref. Interval",
    "Biological Ref. Range",
    "Bio.Ref.Interval",
    "Ref. Value",
    "Ref. Range",
    "Ref. Interval",
    "Normal Range",
    "Reference Ranges",
    "Biological Reference Intervals",
    "Expected Range",
    "Bio. Ref. Int.",
    "Reference Int.",
  ].map((label): [string, string, boolean] => [
    line("Test Name", "Result", "Unit", label),
    line("Urea", "28", "mg/dL", "17 - 43"),
    true,
  ]),
  ...["Observed Values", "Result(s)", "Value(s)", "Your Value", "Test Result", "Test Value"].map(
    (label): [string, string, boolean] => [line("Parameter", label, "Unit"), measurement, true],
  ),
  ...["Unit(s)", "UOM"].map((label): [string, string, boolean] => [
    line("Parameter", "Value", label),
    measurement,
    true,
  ]),
  ...[
    "Component",
    "S.No Investigation",
    "Sl. Test Name",
    "Tests",
    "Investigations",
    "Lab Parameter",
    "Biochemistry Test",
  ].map((label): [string, string, boolean] => [
    line(label, "Result", "Previous Result", "Unit"),
    priorOnly,
    false,
  ]),
  ...[
    "Previous",
    "Past Value",
    "Control",
    "Last Test Value",
    "Previous Observed Values",
    "Reference Range",
    "Expected Value",
    "Normal",
    "Desirable",
  ].map((label): [string, string, boolean] => [
    line("Test", "Result", label, "Unit"),
    priorOnly,
    false,
  ]),
  ...[
    "Urobilinogen    Normal    Normal",
    "Test Method : ECLIA",
    "Sample Status : Final",
    "Result verified on repeat",
  ].map((field): [string, string, boolean] => [standard + "\n" + field, measurement, true]),
  ...["Reaction    Acidic", "Volume    Adequate", "Sample Type    Serum"].map(
    (field): [string, string, boolean] => [standard + "\n" + field, measurement, false],
  ),
  [line("Parameter", "Obtained Value", "Unit"), measurement, false],
  [line("Test", "Result", "Reference Range", "Remarks"), measurement, false],
  [line("Test", "Obtained Value", "Reference Range"), measurement, false],
  [line("Test", "Result", "Unit", "Remarks"), line("Urea", "28", "mg/dL", "Checked"), false],
  [priorHeader + "    Bio. Ref. Int.", priorOnly, false],
  [priorHeader + "    Reference Int.", priorOnly, false],
  [
    standard +
      "\n" +
      line("Test", "Result (Date: 12/03/2025)", "Previous (Date: 10/01/2024)", "Unit"),
    measurement,
    false,
  ],
  [standard + "\n" + line("Test", "Result", "Unclear:"), measurement, false],
  [standard + "\n" + line("Test", "Result", "Unclear.") + "\n" + standard, measurement, true],
  [stacked, line("Urea", "", "28", "17 - 43"), false],
  [line("Test", "05/01/2025", "04/02/2025", "Units"), line("Urea", "16", "28", "mg/dL"), false],
  [line("Test", "05/01/2025", "24/02/2025", "Units"), line("Urea", "16", "28", "mg/dL"), true],
  [priorHeader, "Urea".padEnd(34) + "28".padEnd(20) + "mg/dL", false],
  [
    line("Test", "Result", "Previous", "Test", "Result", "Previous"),
    line("Urea", "", "28", "Sodium", "138", "136"),
    false,
  ],
];
test.each(cases)("header %s and data %s support the claim = %s", (header, data, allowed) => {
  const pages = [header + "\n" + data];
  const claim: PrintedRow = ["Urea", 28, data.includes("mg/dL") ? "mg/dL" : null, null, 1];
  expect(checkPrinted(pages, { rows: [claim] }).rejectedRows).toHaveLength(allowed ? 0 : 1);
  expect(
    checkPrinted(pages, { rows: [] }).misses.some((m) => m.line === pages[0]!.split("\n").length),
  ).toBe(true);
});

test("a standalone Present reading cannot become new evidence", () => {
  expect(tableHeader("Ketones  Present")).toBeUndefined();
  expect(tableHeader("Glucose  180  mg/dL  Ref 70-110")).toBeUndefined();
  const rows: PrintedRow[] = [["Ketones", "Present", null, null, 1]];
  const result = checkPrinted(["Ketones  Present"], { rows });
  expect(result.rejectedRows).toHaveLength(1);
  expect(result.misses.map((m) => m.line)).toEqual([1]);
});

test("R2 keeps all numeric rows beneath an unreadable two-line header", () => {
  const page = [
    stacked,
    line("INR", "", "3.4", "0.8 - 1.2"),
    line("PT", "13", "19", "11 - 15"),
    line("APTT", "31", "37", "25 - 35"),
  ].join("\n");
  const rows: PrintedRow[] = [
    ["INR", 3.4, null, null, 1],
    ["PT", 13, null, null, 1],
    ["APTT", 31, null, null, 1],
  ];
  for (const claims of [[], rows]) {
    const result = checkPrinted([page], { rows: claims });
    expect(result.rejectedRows).toHaveLength(claims.length);
    expect(result.misses.map((m) => m.line)).toEqual([3, 4, 5]);
  }
});

test("a history title survives a subtitle and a new header", () => {
  const page = [
    standard,
    measurement,
    "",
    "Previous Results",
    "Visit of January",
    standard,
    line("Iron", "92", "µg/dL"),
  ].join("\n");
  const result = checkPrinted([page], { rows: [row, ["Iron", 92, "µg/dL", null, 1]] });
  expect(result.rejectedRows.map((r) => r.index)).toEqual([1]);
});

test("a cell count on another line cannot establish integer grouping", () => {
  const page = [
    "WBC    7,500    /cumm    4000 - 11000",
    "Specific Gravity    1,020",
    "Creatinine    1,125    mg/dL    0.7 - 1.3",
  ].join("\n");
  const rows: PrintedRow[] = [
    ["WBC", 7500, "/cumm", null, 1],
    ["Specific Gravity", 1020, null, null, 1],
    ["Creatinine", 1125, "mg/dL", null, 1],
  ];
  expect(checkPrinted([page], { rows }).rejectedRows.map((r) => r.index)).toEqual([1, 2]);
});
