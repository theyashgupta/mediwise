import { expect, test } from "vitest";
import type { ReportDetail } from "../types";
import { findingBody, findingChips } from "./findings";

const report = {
  categories: [{ markers: [{ markerKey: "tsh", name: "Thyroid stimulating hormone" }] }],
  derived: [{ markerKey: "tc_hdl_ratio", name: "Total cholesterol to HDL ratio" }],
  studies: [{ id: "study-1", kind: "ultrasound", bodyRegion: "Abdomen and pelvis" }],
} as unknown as Pick<ReportDetail, "categories" | "derived" | "studies">;

test("a finding's chips name its markers and studies from the report", () => {
  expect(
    findingChips({ citedKeys: ["tsh", "tc_hdl_ratio"], citedStudyIds: ["study-1"] }, report),
  ).toEqual({
    markers: [
      { key: "tsh", name: "Thyroid stimulating hormone" },
      { key: "tc_hdl_ratio", name: "Total cholesterol to HDL ratio" },
    ],
    studies: [{ id: "study-1", title: "Ultrasound, Abdomen and pelvis" }],
  });
});

test("a citation the report cannot name gets no chip", () => {
  expect(findingChips({ citedKeys: ["ldl_cholesterol"], citedStudyIds: ["gone"] }, report)).toEqual(
    { markers: [], studies: [] },
  );
});

test("a body sentence that only repeats the title values goes, and a sentence with a new fact stays", () => {
  expect(
    findingBody(
      "LDL cholesterol worsening: 136 mg/dL in Mar 2024, 150 mg/dL in Mar 2025",
      "LDL cholesterol rose from 136 to 150 mg/dL. It stays in risk status.",
    ),
  ).toBe("It stays in risk status.");
});

test("a body that only restates the title becomes empty", () => {
  expect(
    findingBody(
      "Vitamin D (25-OH) 13 ng/mL has risk status",
      "Vitamin D is 13 ng/mL at this visit. It is in risk status.",
    ),
  ).toBe("");
});

test("a body sentence with a value the title does not give stays", () => {
  const body = "TSH is 9.98 µIU/mL. The lab range ends at 4.5 µIU/mL.";
  expect(findingBody("TSH 9.98 µIU/mL has risk status", body)).toBe(
    "The lab range ends at 4.5 µIU/mL.",
  );
  expect(findingBody("Prediabetes pattern", "HbA1c is 6.1%. Glucose is 112 mg/dL.")).toBe(
    "HbA1c is 6.1%. Glucose is 112 mg/dL.",
  );
});
