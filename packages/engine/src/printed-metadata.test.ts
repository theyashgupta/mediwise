import { expect, test } from "vitest";
import { checkPrinted } from "./printed-check.js";

test("a coagulation result does not specify the date order", () => {
  const pages = ["Collected: 03/04/2025\nINR     1.2"];
  for (const collectedAt of ["2025-04-03", "2025-03-04"]) {
    expect(checkPrinted(pages, { rows: [], collectedAt }).rejectedDates).toHaveLength(1);
  }
});

test("conflicting date conventions cannot resolve ambiguous dates", () => {
  const pages = ["NABL Accredited\nDOB: 03/25/1980\nCollected: 03/04/2025"];
  for (const collectedAt of ["2025-04-03", "2025-03-04"]) {
    expect(
      checkPrinted(pages, { rows: [], collectedAt, dateAmbiguous: true }).rejectedDates,
    ).toHaveLength(1);
  }
});

test.each(["Springfield, IL 62704", "DOB 12/25/80", "Reported\n12/25/2024", "Lot A-12-25-2024"])(
  "secondary clue %s cannot establish date order",
  (clue) => {
    const read = { rows: [], collectedAt: "2024-03-04" };
    expect(checkPrinted([clue + "\nDrawn: 03/04/2024"], read).rejectedDates).toHaveLength(1);
  },
);

test("a wide gap in a letterhead does not make a brand alone the lab name", () => {
  const pages = ["Meadow    Diagnostics"];
  expect(checkPrinted(pages, { rows: [], labName: "Diagnostics" }).labNameRemoved).toBe(true);
  expect(checkPrinted(pages, { rows: [], labName: "Meadow" }).labNameRemoved).toBe(true);
  expect(checkPrinted(pages, { rows: [], labName: "Meadow Diagnostics" }).labNameRemoved).toBe(
    false,
  );
});

test("issuing a document only establishes a report date with a report label", () => {
  const read = { rows: [], reportedAt: "2025-06-19" };
  expect(checkPrinted(["Pass    Issued: 19-Jun-2025"], read).rejectedDates).toHaveLength(1);
  expect(checkPrinted(["Report issued: 19-Jun-2025"], read).rejectedDates).toEqual([]);
});

test.each([
  ["REG NO 45678\nCollected : 05/04/2025", "2025-05-04", false],
  ["PH 24567\nCollected : 05/04/2025", "2025-05-04", false],
  ["Print Time 10.15.30\nCollected : 05/04/2025", "2025-05-04", false],
  ["Form No QF/4.14.02\nCollected : 05/04/2025", "2025-05-04", false],
  ["Collected: 03/04/25\nPrinted: 25/04/25", "2025-03-04", false],
  ["Collected: 03/04/25\nPrinted: 25/04/25", "2025-04-03", false],
  ["Collected: 03/04/2025\nPrinted: 25/04/25", "2025-04-03", false],
  ["Collected: 12-Mar-25", "2025-03-12", true],
  ["Collected: 12-Mar-2025", "2025-03-12", true],
  ["Prior sample\nCollected\n12-Jan-2024", "2024-01-12", false],
  [
    "Patient ID    Collected    Reported\nID-8         12-Mar-2025   13-Mar-2025",
    "2025-03-02",
    false,
  ],
  [
    "Patient ID    Collected    Reported\nID-8         12-Mar-2025   13-Mar-2025",
    "2025-03-12",
    false,
  ],
  ["Patient: India Carter\nCollected: 03/04/2025", "2025-04-03", false],
  ["India Ink Preparation    Negative\nCollected: 03/04/2025", "2025-04-03", false],
  ["Past History : Nil     Collected : 12-Mar-2025", "2025-03-12", true],
  ["NABL Accredited\nCollected: 03/04/2025", "2025-04-03", true],
  ["DOB: 04/23/1980\nCollected: 03/04/2025", "2025-03-04", true],
  ["DOB: 04/23/1980\nCollected: 03/04/2025", "2025-04-03", false],
] as const)("collection date on %s supports %s = %s", (page, collectedAt, allowed) => {
  for (const dateAmbiguous of [true, false]) {
    expect(
      checkPrinted([page], { rows: [], collectedAt, dateAmbiguous }).rejectedDates,
    ).toHaveLength(allowed ? 0 : 1);
  }
});
