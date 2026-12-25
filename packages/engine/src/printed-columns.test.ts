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
  ["Metric", "Index", "Benchmark", "Scale"],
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

test("separate headings cannot justify conflicting readings without collection times", () => {
  const rows: PrintedRow[] = [row, ["Urea", 37, "mg/dL", null, 1]];
  const page = (first: string, last: string) =>
    [
      line("Metric", "Value", "Unit", "Collected"),
      line("Urea", "28", "mg/dL", first),
      "",
      "Annual Summary",
      line("Metric", "Value", "Unit", "Collected"),
      line("Urea", "37", "mg/dL", last),
    ].join("\n");
  for (const times of [
    ["", ""],
    ["07:30", ""],
    ["07:30", "07:30"],
  ] as const)
    expect(checkPrinted([page(times[0], times[1])], { rows }).rejectedRows).toHaveLength(2);
  expect(checkPrinted([page("07:30", "11:15")], { rows }).rejectedRows).toEqual([]);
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
