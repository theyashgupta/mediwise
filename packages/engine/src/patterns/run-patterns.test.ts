import { describe, expect, test } from "vitest";
import fixture from "../../fixtures/patterns.json";
import { derived, markers } from "../catalog/index.js";
import { runEngine } from "../index.js";
import type { EngineInput, EngineValue } from "../types.js";
import { links, patterns } from "./catalog.js";
import { buildDoctorQuestions, runLinks } from "./run-patterns.js";

const profile = fixture.profile as EngineInput["profile"];
const cases = fixture.patterns as Record<string, { matches: EngineValue[]; misses: EngineValue[] }>;
const catalogKeys = new Set([...markers, ...derived].map((entry) => entry.key));

function matchedKeys(values: EngineValue[]) {
  return runEngine({ profile, values }).patterns.map((match) => match.key);
}

function value(markerKey: string, number: number, unit: string): EngineValue {
  return { rawName: markerKey, markerKey, value: number, unit };
}

describe("pattern fixtures", () => {
  test("every pattern has a fixture", () => {
    expect(Object.keys(cases).sort()).toEqual(patterns.map((pattern) => pattern.key).sort());
  });

  test.each(patterns.map((pattern) => pattern.key))("%s matches its matching fixture", (key) => {
    expect(matchedKeys(cases[key]!.matches)).toContain(key);
  });

  test.each(patterns.map((pattern) => pattern.key))("%s skips its missing fixture", (key) => {
    expect(matchedKeys(cases[key]!.misses)).not.toContain(key);
  });
});

describe("runPatterns", () => {
  test("a match lists each matched condition with the marker name and value", () => {
    const [match] = runEngine({ profile, values: cases.b12_deficiency!.matches }).patterns;
    expect(match?.matched).toEqual([
      { markerKey: "homocysteine", name: "Homocysteine", value: 23.6, unit: "µmol/L" },
      { markerKey: "vitamin_b12", name: "Vitamin B12", value: 388.9, unit: "pg/mL" },
    ]);
  });

  test("a ratio condition reports the computed ratio against the numerator marker", () => {
    const output = runEngine({
      profile,
      values: [value("triglycerides", 180, "mg/dL"), value("hdl_cholesterol", 40, "mg/dL")],
    });
    const match = output.patterns.find((item) => item.key === "insulin_resistance");
    expect(match?.matched).toEqual([
      expect.objectContaining({ markerKey: "triglycerides", value: 4.5, unit: "ratio" }),
    ]);
  });

  test("a value in a unit the catalog cannot convert never matches a value condition", () => {
    const values = [value("homocysteine", 23.6, "µmol/L"), value("vitamin_b12", 100, "bananas")];
    expect(matchedKeys(values)).not.toContain("b12_deficiency");
  });

  test("risk patterns come before watch patterns", () => {
    const values = [...cases.gout_risk!.matches, ...cases.b12_deficiency!.matches];
    expect(matchedKeys(values)).toEqual(["b12_deficiency", "gout_risk"]);
  });
});

describe("runLinks", () => {
  function ultrasoundLinks(impression: string) {
    const output = runEngine({
      profile,
      values: [value("alt", 30, "U/L"), value("creatinine", 1, "mg/dL")],
    });
    return runLinks(output, [{ id: "scan-1", kind: "ultrasound", impression }]);
  }

  test.each([
    "Liver free of fatty infiltration",
    "Fatty infiltration: nil",
    "No fatty change",
    "Fatty infiltration: absent",
    "Fatty liver: nil",
    "Fatty infiltration: none",
    "Fatty liver: not seen",
    "Fatty liver not detected",
    "No hepatomegaly, fatty infiltration or focal lesion",
    "No hydronephrosis, renal calculus or mass",
    "Liver free of focal lesion, fatty infiltration or calculus",
    "No hepatomegaly and fatty infiltration",
    "Renal calculus and hydronephrosis not seen",
    "Fatty liver and ascites: nil",
    "Fatty infiltration, focal lesion: nil",
    "Fatty liver, not seen",
    "Fatty liver; not seen",
    "Fatty liver, previously noted, is no longer seen",
    "Fatty liver:\nNil",
    "Fatty liver.\nNil",
    "Fatty liver; not seen on this scan",
    "No focal lesion, grade 1 fatty liver",
    "Previous renal calculus, no residual stone",
    "Previously noted 5 mm renal calculus, no calculus seen today",
    "H/o renal calculus, no hydronephrosis",
    "Fatty liver has resolved, no focal lesion",
    "Status post removal of renal calculus, no residual fragments",
    "No hydronephrosis; renal calculus or mass",
    "No evidence of: hydronephrosis; renal calculus; mass",
    "Fatty liver, focal lesion: not visualised",
    "Renal calculus, hydronephrosis: not present",
    "Fatty liver, ascites: no evidence",
    "Renal calculus, hydronephrosis or mass not seen in either kidney",
    "Fatty liver, no evidence",
    "Fatty liver; no",
    "Renal calculus; no evidence on this study",
    "Renal calculus; could not be seen",
    "Renal calculus larger than 3 mm, hydronephrosis: not seen",
    "Renal calculus over 3 mm, hydronephrosis: nil",
    "Renal calculus above 3 mm, hydronephrosis: nil",
    "Renal calculus >3 mm, hydronephrosis: nil",
    "Renal calculus <3 mm, hydronephrosis: nil",
    "? Renal calculus, no calculus seen",
    "Indication: renal calculus; no abnormality detected",
    "Renal calculus; hydronephrosis: not seen",
    "Previous grade 1 fatty liver, no focal lesion",
    "Prior 5 mm renal calculus, no hydronephrosis",
    "History of 5 mm renal calculus, no hydronephrosis",
    "H/o 5 mm renal calculus, no hydronephrosis",
    "Grade 1 fatty liver has resolved, no focal lesion",
    "Grade 1 fatty liver ruled out, no focal lesion",
    "5 mm renal calculus excluded, no hydronephrosis",
    "5 mm renal calculus removed, no residual fragments",
    "? 5 mm renal calculus, no hydronephrosis",
    "No focal lesion; grade 1 fatty liver",
    "Fatty liver, ascites, not seen",
    "Fatty liver, ascites and focal lesion are not seen",
    "Fatty liver, ascites and focal lesion not seen",
    "Renal calculus, hydronephrosis: no",
    "Renal calculus, hydronephrosis or mass is not seen",
    "Renal calculus, hydronephrosis - nil",
    "Fatty liver, grade 1, not seen",
    "Renal calculus > 3 mm, hydronephrosis: nil",
    "Fatty liver ruled out",
    "Fatty liver excluded",
    "Fatty liver has been excluded",
    "Fatty liver has resolved",
    "Resolved fatty liver",
    "Previously seen fatty liver has resolved",
    "Interval resolution of fatty liver",
    "Previously noted renal calculus has passed",
    "Previously seen right renal calculus is not seen now",
    "History of renal calculus",
    "H/o renal calculus",
    "Known case of renal calculus, post PCNL",
    "Past history of renal calculi, kidneys normal",
    "Status post removal of left renal calculus",
    "Fatty liver: negative",
    "Fatty liver - negative",
    "Fatty liver: nil.",
    "Fatty liver: No",
    "Fatty liver? No",
    "Fatty liver: N",
    "Fatty liver: absent.",
    "Fatty liver: Nil significant",
    "Fatty liver\nNot seen",
    "Renal calculi:\nRight: nil\nLeft: nil",
    "Renal calculus:\nRight kidney - none\nLeft kidney - none",
    "Renal calculus:\nNo",
    "Renal calculus:\nNo evidence",
    "Renal calculus:\nNone seen",
    "Renal calculus:\nNil seen",
    "Renal calculus:\nAbsent bilaterally",
    "Renal calculus:\nNegative",
    "Renal calculus. None seen.",
    "Renal calculus: none seen",
    "Renal calculus, none seen",
    "Renal calculus, nil",
    "Renal calculus, hydronephrosis none seen",
    "Fatty infiltration, focal lesion: none seen",
    "Fatty infiltration, focal lesion: absent in both lobes",
    "Fatty liver, focal lesion: nil significant",
    "Liver shows no focal lesion\nor fatty infiltration",
    "No evidence of focal lesion,\nfatty infiltration or biliary dilatation",
    "No hydronephrosis;\nrenal calculus or mass",
    "No evidence of:\n- Hydronephrosis\n- Renal calculus\n- Mass",
    "No evidence of\nrenal calculus",
    "Kidneys are normal with no\nrenal calculus",
    "Absence of hydronephrosis;\nrenal calculus",
    "Unlikely to be fatty liver",
    "Fatty liver unlikely",
    "Fatty liver is unlikely",
    "Fatty liver cannot be excluded",
    "? Fatty liver",
    "Rule out fatty liver",
    "R/o renal calculus",
    "To rule out renal calculus",
    "Clinical indication: renal calculus",
    "Indication: rule out renal calculus. Kidneys normal",
    "Liver is clear of fatty infiltration",
    "Neither fatty liver nor ascites",
    "Neither renal calculus nor hydronephrosis seen",
    "Nor fatty liver",
    "Kidneys are normal, never had renal calculus",
    "Fatty liver isn't seen",
    "There isn't any renal calculus",
    "Fatty liver isn't present",
    "Fatty liver wasn't seen",
    "Lack of fatty infiltration",
    "Liver lacks fatty infiltration",
    "Non-visualisation of renal calculus",
    "Non-fatty liver",
    "Nonfatty liver",
    "Non fatty liver",
    "Fatty liver -ve",
    "Fatty liver (-)",
    "Fatty liver (nil)",
    "Fatty liver [absent]",
    "Renal calculus (none)",
    "Fatty infiltration, focal lesion (nil)",
    "Fatty liver, ascites: nil bilaterally",
    "Fatty liver: nil / absent",
    "Fatty liver is no more seen",
    "Fatty liver no longer seen",
    "Fatty liver, no longer seen",
    "Fatty liver, now resolved",
    "Fatty liver, resolved",
    "Fatty liver, previously noted, has resolved",
    "Fatty liver, previously noted, is absent",
    "Fatty liver, since resolved",
    "Fatty liver, no",
    "Renal calculus, no",
    "Renal calculus, no evidence of",
    "Fatty liver, no evidence of this today",
    "Fatty liver, no sonographic evidence",
    "Renal calculus, previously seen, no evidence today",
    "Prior right renal calculus, no calculus on present scan",
    "Earlier renal calculus passed, no residual calculus",
    "Earlier noted fatty liver, no longer present",
    "Renal calculus seen earlier, currently no calculus",
    "Fatty liver, ascites, focal lesion - no evidence",
    "Fatty liver, focal lesion, no evidence of either",
    "Fatty liver, ascites or mass: no evidence seen",
    "Fatty infiltration or focal lesion, no evidence of",
    "Fatty liver, hepatomegaly, neither seen",
    "Compared to prior scan, the fatty liver has resolved",
    "Fatty liver; absent",
    "Fatty liver; none seen",
    "Fatty liver; ruled out",
    "Fatty liver; is absent",
    "Fatty liver; nil seen",
    "Fatty liver.\nNot seen",
    "Fatty liver.\nNo.",
    "Fatty liver -\nNil",
    "Fatty liver\n: Nil",
    "Fatty liver\n- Nil",
    "Fatty liver:\n- Nil",
    "Fatty liver:\n: nil",
    "Fatty liver:\n(nil)",
    "Fatty liver:\n\nNil",
    "Fatty liver:\nNot seen",
    "Fatty liver, focal lesion:\nNil",
    "Renal calculus,\nhydronephrosis: nil",
    "Renal calculus,\nhydronephrosis: not seen",
    "Renal calculus,\nhydronephrosis not seen",
    "Renal calculus or\nhydronephrosis is not seen",
    "Renal calculus and\nhydronephrosis are absent",
    "Previously reported fatty liver\nis not seen now",
    "Previously reported fatty liver\nis no longer seen",
    "Previously reported fatty liver\nhas resolved",
    "Fatty liver\nwas not seen",
    "Renal calculus\ncould not be seen",
    "Fatty liver was suspected clinically. Scan is normal",
    "Fatty liver has not been seen",
    "Normal liver, fatty infiltration absent",
    "Family history of fatty liver",
    "Renal calculus seen in previous scan",
    "Right renal calculus removed",
    "Stone free, prior renal calculus",
    "Kidneys devoid of renal calculus",
    "Without fatty infiltration",
    "W/o fatty liver",
    "Negative for hydronephrosis, renal calculus",
    "Nil hydronephrosis, renal calculus",
    "Nil fatty liver",
    "Hydronephrosis, renal calculus: nil",
    "Hydronephrosis: nil, renal calculus: nil",
    "Free from fatty infiltration",
    "Liver is free from fatty infiltration",
    "Kidneys free from hydronephrosis, renal calculus",
    "Renal calculus: not visualized",
    "Renal calculus: undetected",
    "Fatty liver: normal",
    "Exclude fatty liver",
    "Fatty liver, absent on this scan",
    "Fatty liver, none on this scan",
    "Fatty liver, nil on this scan",
    "Renal calculus or cyst over 5 mm, hydronephrosis absent",
    "No focal lesion.Fatty infiltration absent",
    "Fatty liver absent.Spleen normal",
    "Renal calculus 5 mm; could not be seen",
    "Grade 1 fatty liver, no evidence",
    "Grade 1 fatty liver; no",
    "Status post removal of 5 mm renal calculus, no residual fragments",
    "Earlier 5 mm renal calculus passed, no residual calculus",
    "Post PCNL for 12 mm renal calculus, no residual calculus",
    "Post URSL for 8 mm ureteric calculus, no residual stone",
    "5 mm renal calculus on last scan, no calculus now",
    "5 mm renal calculus seen in 2022, no stone on present scan",
    "5 mm renal calculus noted in 2019, this is not seen now",
    "Known 5 mm renal calculus, no calculus seen",
    "Renal calculus 5 mm, now expelled, no hydronephrosis",
    "Grade 2 fatty liver in 2021, liver now normal, no focal lesion",
    "Renal calculus 5 mm, not found",
    "Renal calculus 5 mm, not demonstrated on this study",
    "Grade 1 fatty liver, not observed on this scan",
    "Grade 1 fatty liver, not confirmed",
    "Fatty liver (grade 1), not visible",
    "Renal calculus ≥ 3 mm, hydronephrosis: not seen",
    "Renal calculus of at least 3 mm, hydronephrosis: not seen",
    "Fatty liver grade 0, no focal lesion",
    "Query 5 mm renal calculus, no calculus seen",
    "Grade 1 fatty liver, no focal lesion",
    "Renal calculus 5 mm, hydronephrosis not seen",
    "Fatty liver.\nNot detected",
    "Fatty liver.\nNot noted",
    "Fatty liver.\nNot present",
    "Fatty liver.\nNot identified",
    "Fatty liver.\nNot evident",
    "Fatty liver.\nNot visualised",
    "Fatty liver.\nNot appreciated",
    "Fatty liver.\nAbsent",
    "Fatty liver.\nNegative",
    "Fatty liver.\nResolved",
    "Fatty liver.\nExcluded",
    "Fatty liver.\nRuled out",
    "Fatty liver.\nNo longer visible",
    "Fatty liver.\nNo evidence today",
    "Earlier fatty liver",
    "Renal calculus passed",
  ])('an ultrasound that says "%s" produces no link', (impression) => {
    expect(ultrasoundLinks(impression)).toEqual([]);
  });

  test.each([
    "No evidence of:\n1. Hydronephrosis\n2. Renal calculus\n3. Mass",
    "No evidence of the following:\n- Hydronephrosis\n- Renal calculus",
    "The following are not seen:\n- Hydronephrosis\n- Renal calculus",
    "No evidence of any\nrenal calculus",
    "No obvious\nrenal calculus",
    "No hydronephrosis, hydroureter\nrenal calculus or mass",
    "Post PCNL for renal calculus",
    "Old renal calculus",
    "Renal calculus expelled",
    "Fatty liver has normalised",
    "Fatty liver has disappeared",
    "Fatty liver has regressed completely",
    "Fatty liver seen on last scan. Liver is normal now",
    "Query fatty liver",
    "Screening for fatty liver",
    "K/c/o renal calculus",
    "Clinical details: renal calculus",
    "Fatty liver.\nNot demonstrated",
    "Renal calculus was\nnot demonstrated",
    "Fatty liver: NAD",
    "Fatty liver\nNormal",
    "Fatty liver grade 0",
    "Kidneys are normal without any\nrenal calculus",
    "No evidence of hydronephrosis /\nrenal calculus",
    "No hydronephrosis. Or renal calculus",
    "Fatty liver seen in 2021 has cleared",
    "Renal calculus treated with lithotripsy",
    "Complaint: renal calculus",
    "Clinical suspicion of renal calculus. Normal kidneys",
    "To look for renal calculus",
    "Fatty liver: 0",
    "Fatty liver: false",
    "Fatty liver: normal liver",
    "Fatty liver was considered. Liver is normal",
    "Differential for renal calculus",
  ])('the link for "%s" says only that the report mentions the finding', (impression) => {
    const matches = ultrasoundLinks(impression);
    expect(matches.length).toBeGreaterThan(0);
    const finding = /fatty liver/i.test(impression) ? "a fatty liver" : "a kidney stone";
    for (const match of matches) {
      expect(match.name).toBe(`Scan report mentions ${finding}`);
      expect(match.description).toBe(
        `The scan report mentions ${finding}. Read the scan report to see what it says.`,
      );
      expect(match.askDoctor).toEqual([
        `My scan report mentions ${finding}. What does it say, and do I need more tests?`,
      ]);
    }
  });

  test.each([
    "Fatty infiltration of the pancreas",
    "Paraspinal muscles show fatty infiltration",
    "Pancreatic steatosis",
    "Fatty infiltration of the pancreas with normal liver",
    "Liver is normal and pancreas shows fatty infiltration",
    "Pancreatic steatosis and hepatic cyst",
    "Fatty infiltration of muscle with normal liver",
    "Liver is normal and paraspinal muscles show fatty infiltration",
    "Hepatic cyst and fatty infiltration of the musculature",
    "Myosteatosis with normal liver",
    "Intramuscular fatty infiltration with normal liver",
    "Liver is normal and peripancreatic fatty infiltration",
    "Liver is normal, pancreas shows fatty infiltration",
    "Pancreatic steatosis; liver is normal",
    "Grade I fatty infiltration",
    "Steatosis",
    "Fatty hepatic infiltration",
    "Hepatic fatty change",
  ])('"%s" gives no fatty liver link', (impression) => {
    expect(ultrasoundLinks(impression)).toEqual([]);
  });

  test.each([
    "Diffuse fatty infiltration of liver",
    "Hepatic steatosis",
    "Grade I fatty liver",
    "Hepatomegaly with grade II fatty infiltration",
    "Grade I fatty liver and normal pancreas",
    "Pancreas is normal, hepatic steatosis",
    "Grade 1 fatty liver",
    "Grade 1 fatty liver, gall bladder free of calculi",
    "Grade 1 fatty liver; ascites: nil",
    "Grade 1 fatty liver, ascites: nil",
    "Ascites: nil, grade 1 fatty liver",
    "Gall bladder absent, grade 1 fatty liver",
    "Grade 1 fatty liver.\nAscites:\nNil",
    "Grade 1 fatty liver.\nCBD 4 mm, not dilated.",
    "Grade 1 fatty liver.\nNo focal lesion.\nNot significant lymphadenopathy.",
    "Diffuse fatty infiltration of liver. Not cirrhotic",
    "Fatty liver.\nNot enlarged",
    "Fatty liver 12 mm, focal lesion absent",
  ])('an ultrasound that says "%s" produces only the fatty liver link', (impression) => {
    expect(ultrasoundLinks(impression)).toMatchObject([{ key: "fatty_liver_on_scan" }]);
  });

  test.each([
    "Right renal calculus 5 mm, left kidney free of calculi",
    "Right renal calculus 6 mm.\nNot causing hydronephrosis",
    "Renal calculus. Not obstructing.",
    "Nonobstructing renal calculus 4 mm",
  ])('an ultrasound that says "%s" produces only the kidney stone link', (impression) => {
    expect(ultrasoundLinks(impression)).toMatchObject([{ key: "kidney_stone_on_scan" }]);
  });

  test("runLinks handles long runs of spaces and closing parentheses in under 500 ms", () => {
    const output = runEngine({
      profile,
      values: [value("alt", 30, "U/L"), value("creatinine", 1, "mg/dL")],
    });
    const impressions = [
      "fatty liver" + " ".repeat(20000) + "x",
      "fatty liver" + ")".repeat(20000) + "x",
    ];
    const start = Date.now();
    for (const impression of impressions) {
      runLinks(output, [{ id: "scan-1", kind: "ultrasound", impression }]);
    }
    expect(Date.now() - start).toBeLessThan(500);
  });
});

describe("doctor questions", () => {
  test("pattern questions come first, then one question per risk marker", () => {
    const output = runEngine({ profile, values: cases.b12_deficiency!.matches });
    expect(output.doctorQuestions).toEqual([
      ...patterns.find((pattern) => pattern.key === "b12_deficiency")!.askDoctor,
      "My Homocysteine is 23.6 µmol/L. Should we retest or investigate?",
    ]);
  });

  test("repeated questions appear once and the list stops at 8", () => {
    const repeated = { askDoctor: ["Same question?", "Same question?"] };
    const many = Array.from({ length: 10 }, (_, index) => ({ askDoctor: [`Question ${index}?`] }));
    expect(buildDoctorQuestions([], [repeated])).toEqual(["Same question?"]);
    expect(buildDoctorQuestions([], many)).toHaveLength(8);
  });
});

describe("pattern catalog", () => {
  const scanClaim = /scan shows|on the scan/i;

  test("no scan link claims that the finding is present", () => {
    for (const { key, name, description, askDoctor, whatItSuggests, whatToDo } of links) {
      for (const text of [name, description, ...askDoctor, whatItSuggests, whatToDo]) {
        expect(text, key).not.toMatch(scanClaim);
      }
    }
  });

  test("the guard catches both forms of the old scan claim", () => {
    expect("The scan shows a fatty liver.").toMatch(scanClaim);
    expect("Fatty liver on the scan").toMatch(scanClaim);
  });

  test("the catalog has at least 15 patterns with unique keys", () => {
    const keys = patterns.map((pattern) => pattern.key);
    expect(keys.length).toBeGreaterThanOrEqual(15);
    expect(new Set(keys).size).toBe(keys.length);
  });

  test("every condition names a catalog marker and every pattern has a source", () => {
    for (const pattern of patterns) {
      expect(pattern.sources.length, pattern.key).toBeGreaterThan(0);
      expect(pattern.askDoctor.length, pattern.key).toBeGreaterThan(0);
      expect(pattern.minMatches, pattern.key).toBeGreaterThan(0);
      expect(pattern.minMatches, pattern.key).toBeLessThanOrEqual(pattern.conditions.length);
      for (const condition of pattern.conditions) {
        expect(catalogKeys, pattern.key).toContain(condition.markerKey);
        if (condition.comparator === "ratio_above") {
          expect(catalogKeys, pattern.key).toContain(condition.denominatorKey);
        }
      }
    }
  });

  test("pattern copy has no semicolon, no sentence over 20 words and no diagnosis words", () => {
    const problems = patterns.flatMap((pattern) =>
      [pattern.description, pattern.whatItSuggests, pattern.whatToDo, ...pattern.askDoctor].filter(
        (text) =>
          text.includes(";") ||
          /\byou have\b|\bdiagnos|\bdisease\b/i.test(text) ||
          text.split(/[.!?](?=\s|$)/).some((sentence) => sentence.trim().split(/\s+/).length > 20),
      ),
    );
    expect(problems).toEqual([]);
  });
});
