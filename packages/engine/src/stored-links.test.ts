import { describe, expect, test } from "vitest";
import { hedgeStoredFinding, hedgeStoredQuestion } from "./index.js";
import { links } from "./patterns/catalog.js";

describe.each([
  {
    key: "fatty_liver_on_scan",
    title: "Fatty liver on the scan",
    question: "My scan shows a fatty liver. Which tests should I repeat, and when?",
  },
  {
    key: "kidney_stone_on_scan",
    title: "Kidney stone on the scan",
    question: "My scan shows a kidney stone. Do my uric acid and calcium values explain it?",
  },
])("$key", ({ key, title, question }) => {
  const link = links.find((entry) => entry.key === key);
  if (!link) throw new Error(key);
  const stored = Object.freeze({
    kind: "link",
    title,
    body: "The scan shows a finding.  Read the report.",
    severity: "watch",
    citedKeys: [],
    citedStudyIds: ["study-1"],
  });

  test("an old link hides the scan claim and adds the current description once", () => {
    const updated = hedgeStoredFinding(stored);
    expect(updated).toEqual({
      ...stored,
      title: link.name,
      body: `Read the report. ${link.description}`,
    });
    expect(hedgeStoredFinding(updated)).toEqual(updated);
    expect(hedgeStoredFinding({ ...stored, body: updated.body })).toEqual(updated);
  });

  test("an old link keeps other sentences in order, including passive wording", () => {
    const body =
      "What changed? The scan clearly shows a finding! A finding was seen on the scan. " +
      "The ultrasound also shows a change. Read the results.";
    expect(hedgeStoredFinding({ ...stored, body }).body).toBe(
      `What changed? A finding was seen on the scan. Read the results. ${link.description}`,
    );
  });

  test("only the catalog description remains when every sentence is a scan claim", () => {
    const body = "The ultrasound shows grade I fatty liver. Your scan results show a kidney stone.";
    expect(hedgeStoredFinding({ ...stored, body }).body).toBe(link.description);
  });

  test("a description already in the old body stays once after claim removal", () => {
    const body = `${stored.body} ${link.description}`;
    expect(hedgeStoredFinding({ ...stored, body }).body).toBe(
      `Read the report. ${link.description}`,
    );
  });

  test("a citation gets the current link title without gaining a body", () => {
    const citation = Object.freeze({ id: "finding-1", reportId: "report-1", kind: "link", title });
    expect(hedgeStoredFinding(citation)).toStrictEqual({ ...citation, title: link.name });
  });

  test("only an exact old link title changes the finding", () => {
    for (const row of [
      { ...stored, kind: "study" as const },
      { ...stored, title: `${title} ` },
      { ...stored, title: "Other finding" },
      { ...stored, title: link.name },
    ]) {
      expect(hedgeStoredFinding({ ...row })).toEqual(row);
    }
  });

  test("the exact old question becomes the current catalog question", () => {
    const updated = hedgeStoredQuestion(question);
    expect(updated).toBe(link.askDoctor[0]);
    expect(hedgeStoredQuestion(updated)).toBe(updated);
  });

  test("other questions keep their exact wording and spacing", () => {
    for (const text of [`${question} `, "Which tests  should I repeat?", ...link.askDoctor]) {
      expect(hedgeStoredQuestion(text)).toBe(text);
    }
  });
});
