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

test.each(["Previous values", "Treatment goals", "Assay thresholds"])(
  "an unknown subtitle cannot end %s",
  (title) => {
    const pages = [
      title + "\nMorning round\nMarker         Value     Unit\nProtein        28        mg/dL",
    ];
    expect(checkPrinted(pages, { rows: [protein] }).rejectedRows).toHaveLength(1);
  },
);

test.each([
  "Specimen Status : Complete",
  "Result confirmed on repeat",
  "Interpretation: Within limits",
])("a field or sentence leaves the next result visible to R2 under %s", (annotation) => {
  const pages = [annotation + "\nTSH      8.21"];
  expect(checkPrinted(pages, { rows: [] }).misses).toHaveLength(1);
  expect(checkPrinted(pages, { rows: [["TSH", 8.21, null, null, 1]] }).rejectedRows).toEqual([]);
});

test("an intervening measurement breaks a family of fractions", () => {
  const pages = ["Bilirubin\n  Total     1.4\n  Albumin   3.2\n  Direct    0.5"];
  const rows: PrintedRow[] = [
    ["Bilirubin Total", 1.4, null, null, 1],
    ["Bilirubin Direct", 0.5, null, null, 1],
  ];
  expect(checkPrinted(pages, { rows }).rejectedRows.map((r) => r.index)).toEqual([1]);
});

test("an unbounded run of qualifiers does not reach a distant parent", () => {
  const pages = ["Bilirubin\n" + "  Total     1.4\n".repeat(2000) + "  Direct    0.5"];
  expect(
    checkPrinted(pages, { rows: [["Bilirubin Direct", 0.5, null, null, 1]] }).rejectedRows,
  ).toHaveLength(1);
});

test("a generic profile subtitle does not begin a fresh clinical section", () => {
  const pages = [
    "Previous Results\nQuarterly Profile\nTest           Result    Unit\nProtein        28        mg/dL",
  ];
  expect(checkPrinted(pages, { rows: [protein] }).rejectedRows).toHaveLength(1);
});
