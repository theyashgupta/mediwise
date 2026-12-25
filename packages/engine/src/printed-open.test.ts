import { expect, test } from "vitest";
import { checkPrinted, type PrintedRead } from "./printed-check.js";

const pages = import.meta.glob(["../fixtures/printed-open/*.txt"], {
  eager: true,
  query: "?raw",
  import: "default",
});

function check(file: string, read: PrintedRead) {
  const page = pages[`../fixtures/printed-open/${file}.txt`];
  if (!page?.trim()) throw new Error(`Missing or empty printed page: ${file}`);
  return checkPrinted([page.trimEnd()], read);
}

const glucose: PrintedRead = { rows: [["Glucose", 126, "mg/dL", null, 1]] };

const guide = check("interp", glucose);
test.fails("KNOWN OPEN: an interpretation guide threshold passes as a result", () => {
  expect(guide.rejectedRows).toHaveLength(1);
});

const control = check("quality-status", glucose);
test.fails("KNOWN OPEN: glucose under Quality control passes as a patient result", () => {
  expect(control.rejectedRows).toHaveLength(1);
});

const remarks = check("remarks", glucose);
test.fails("KNOWN OPEN: a quoted example under Remarks passes as a result", () => {
  expect(remarks.rejectedRows).toHaveLength(1);
});

const urine = check("24h-present", { ...glucose, panels: [null] });
test.fails("KNOWN OPEN: 24 hr urine glucose passes as blood glucose", () => {
  expect(urine.rejectedRows).toHaveLength(1);
});

const history = check("lastvisit", glucose);
test("rejects glucose from the last visit as a current result", () => {
  expect(history.rejectedRows).toHaveLength(1);
});

const blocks = check("blocks-conflict", { rows: [["Creatinine", 1.4, "mg/dL", null, 1]] });
test.fails("KNOWN OPEN: creatinine passes despite a conflicting value in the right block", () => {
  expect(blocks.rejectedRows).toHaveLength(1);
});

const wrapped = check("join-conflict", { rows: [["HDL Cholesterol", 45, "mg/dL", null, 1]] });
test("rejects HDL Cholesterol when a wrapped result conflicts", () => {
  expect(wrapped.rejectedRows).toHaveLength(1);
});

const qc = check("qc-table", { rows: [["Glucose", 98, "mg/dL", "90-110", 1]] });
test.fails("KNOWN OPEN: a Level 1 Control table passes as patient glucose", () => {
  expect(qc.rejectedRows).toHaveLength(1);
});

const vitamin = check("vitamin-d", { rows: [["Vitamin D", 40, "pg/mL", "20-60", 1]] });
test.fails("KNOWN OPEN: 1,25-Dihydroxy Vitamin D passes as bare Vitamin D", () => {
  expect(vitamin.rejectedRows).toHaveLength(1);
});

const date = check("embedded-glued", { rows: [], collectedAt: "2024-04-03" });
test.fails("KNOWN OPEN: April 3 passes despite a month-first date in the lot number", () => {
  expect(date.rejectedDates).toContainEqual(expect.objectContaining({ field: "collectedAt" }));
});
