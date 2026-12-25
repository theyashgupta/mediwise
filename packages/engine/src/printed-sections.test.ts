import { expect, test } from "vitest";
import { checkPrinted, type PrintedRow } from "./printed-check.js";

const protein: PrintedRow = ["Protein", 28, "mg/dL", null, 1];

test.each([
  ["Urine Routine & Microscopy", "Urinalysis"],
  ["24-hour urine chemistry", "24 hr urine"],
  ["Cerebrospinal fluid", "CSF Examination"],
  ["Pleural fluid analysis", "Body fluids"],
])("the specimen survives blank lines below %s", (heading, panel) => {
  const pages = [heading + "\n\nProtein        28     mg/dL"];
  expect(checkPrinted(pages, { rows: [protein], panels: [panel] }).rejectedRows).toEqual([]);
  for (const other of [null, "Serum", panel === "24 hr urine" ? "Urine" : "24 hour urine"]) {
    expect(checkPrinted(pages, { rows: [protein], panels: [other] }).rejectedRows).toHaveLength(1);
  }
  expect(checkPrinted(pages, { rows: [protein] }).rejectedRows).toEqual([]);
});

test.each([
  "Therapeutic targets (age 60+)",
  "Reference values for adults",
  "Past results",
  "Interpretation",
  "Assay controls",
  "Historical data",
  "Classification by risk",
])("%s cannot supply a current result", (heading) => {
  const pages = [heading + "\n\nTest           Result    Unit\nProtein        28        mg/dL"];
  expect(checkPrinted(pages, { rows: [protein] }).rejectedRows).toHaveLength(1);
  expect(checkPrinted(pages, { rows: [] }).misses).toEqual([]);
});

test("a method label cannot serve as a result name", () => {
  const pages = [
    "Test           Result    Unit\nMethod         48        mg/dL\nHexokinase     39        mg/dL",
  ];
  const rows: PrintedRow[] = [
    ["Method", 48, "mg/dL", null, 1],
    ["Hexokinase", 39, "mg/dL", null, 1],
  ];
  expect(checkPrinted(pages, { rows }).rejectedRows).toHaveLength(2);
});

test.each(["Control", "Positive Control", "Normal pool", "Assay control", "Cut-off"])(
  "%s is not a patient measurement",
  (label) => {
    const page = label + "     28     seconds";
    expect(
      checkPrinted([page], { rows: [[label, 28, "seconds", null, 1]] }).rejectedRows,
    ).toHaveLength(1);
  },
);

test.each(["A/G", "A+G"])("the operator in %s is part of its name", (name) => {
  expect(
    checkPrinted([name + "     2.1"], { rows: [["AG", 2.1, null, null, 1]] }).rejectedRows,
  ).toHaveLength(1);
});
