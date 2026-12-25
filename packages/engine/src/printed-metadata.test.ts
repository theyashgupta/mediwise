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

test("a wide gap in a letterhead does not make a brand alone the lab name", () => {
  const pages = ["Meadow    Diagnostics"];
  expect(checkPrinted(pages, { rows: [], labName: "Diagnostics" }).labNameRemoved).toBe(true);
  expect(checkPrinted(pages, { rows: [], labName: "Meadow" }).labNameRemoved).toBe(true);
  expect(checkPrinted(pages, { rows: [], labName: "Meadow Diagnostics" }).labNameRemoved).toBe(
    false,
  );
});
