import { expect, test } from "vitest";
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
