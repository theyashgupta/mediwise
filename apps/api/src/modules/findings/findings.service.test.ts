import type { FindingDraft, Visit } from "@mediwise/engine";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { stepUsage } from "../extraction/index.js";
import {
  findingExamples,
  type FindingsUsage,
  listFindings,
  validateFindingBody,
  writeFindings,
} from "./findings.service.js";

const edge = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create: edge.create } },
}));
vi.mock("./findings.repo.js", () => ({
  listFindings: async (reportId: string) => [
    {
      kind: "link",
      severity: "watch",
      title: "Kidney stone on the scan",
      body:
        reportId === "old-claim"
          ? "The ultrasound shows a kidney stone. Read the results."
          : "Read the results.",
      citedKeys: ["calcium"],
      citedStudyIds: [studyId],
    },
  ],
}));

const studyId = "0e1d07e4-9ec8-4911-bc9b-4c6cedd86675";
const allowed = new Set(["tsh", "vitamin_d", "triglycerides", "hba1c", "alt"]);
const visit: Visit = {
  date: "2025-02-01",
  labName: null,
  markers: [...allowed].map((markerKey) => ({
    markerKey,
    value: 1,
    valueText: null,
    unit: null,
    status: null,
    calibratedLow: null,
    calibratedHigh: null,
  })),
  studies: [],
};

const tsh: FindingDraft = {
  kind: "change",
  severity: "watch",
  direction: "worsening",
  title: "Thyroid stimulating hormone worsening: 5.41 µIU/mL in Jan 2024, 9.98 µIU/mL in Feb 2025",
  citedKeys: ["tsh"],
  citedStudyIds: [],
  rank: 0,
  facts: ["Direction: worsening."],
  note: "Different labs measured these values, so the method may differ. Compare them with care.",
};
const liver: FindingDraft = {
  kind: "link",
  severity: "watch",
  title: "Scan report mentions a fatty liver",
  citedKeys: ["triglycerides", "hba1c"],
  citedStudyIds: [studyId],
  rank: 1,
  facts: ["Triglycerides and HbA1c are optimal."],
};

const settlement = {
  state: "settled" as const,
  reportId: "later-report",
  date: "2025-03-24",
  earlierDate: "2025-02-10",
  earlierLabName: null,
  labName: null,
  earlier: "A 4.2 x 3.1 cm complex mass in the right adnexa.",
  later: "No adnexal mass is seen.",
  subject: "A 4.2 x 3.1 cm complex mass in the right adnexa.",
  alertKeys: ["mass"],
};
const settledAlert: FindingDraft = {
  kind: "study_alert",
  severity: "risk",
  title: `Your ultrasound report says: "${settlement.earlier}"`,
  citedKeys: [],
  citedStudyIds: [studyId],
  rank: 2,
  facts: [
    "Write that the report of 24 Mar 2025 settles it. Do not write about it as a current result.",
  ],
  fallback: "Settled by the report of 24 Mar 2025.",
  settlement,
};

type Body = { number: number; body: string; citedKeys: string[] };
type Request = {
  system: { text: string; cache_control?: unknown }[];
  messages: { content: { text: string; cache_control?: unknown }[] }[];
};

function toolUse(findings: Body[]) {
  return {
    content: [{ type: "tool_use", id: "toolu_1", name: "write_findings", input: { findings } }],
    stop_reason: "tool_use",
    usage: { input_tokens: 400, output_tokens: 80 },
  };
}

function request(call: number) {
  return edge.create.mock.calls[call]?.[0] as Request;
}

const tshBody = { number: 1, body: "TSH almost doubled since Jan 2024.", citedKeys: ["tsh"] };
const liverBody = {
  number: 2,
  body: "Triglycerides and HbA1c are optimal.",
  citedKeys: ["study_1", "triglycerides", "hba1c"],
};

beforeEach(() => edge.create.mockReset());

test("listFindings hedges an old kidney stone link for every reader", async () => {
  expect(await listFindings("old")).toMatchObject([
    {
      title: "Scan report mentions a kidney stone",
      body:
        "Read the results. The scan report mentions a kidney stone. " +
        "Read the scan report to see what it says.",
    },
  ]);
});

test("listFindings hides a scan claim and keeps the remaining sentence", async () => {
  const [finding] = await listFindings("old-claim");
  expect(finding?.body).toBe(
    "Read the results. The scan report mentions a kidney stone. " +
      "Read the scan report to see what it says.",
  );
});

describe("validateFindingBody", () => {
  const scanKeys = new Set([...allowed, "study_1", "liver_length"]);

  test.each([
    "The ultrasound shows grade I fatty liver.",
    "The scan shows a kidney stone.",
    "Your CT scan confirms a stone.",
    "The scan report shows a fatty liver.",
    "The ultrasound of the abdomen shows fatty liver.",
    "Sonography showed a stone.",
    "The X-ray reveals a stone.",
    "MRI findings revealed a stone.",
    "Imaging confirmed a stone.",
    "CT detects a stone.",
    "The scan detected a stone.",
    "Read the report. The scan found a stone.",
    "The scan finds a kidney stone.",
    "The scan findings show a fatty liver.",
    "Your scans show a kidney stone.",
    "The ultrasound also shows a kidney stone.",
    "The ultrasound of your liver shows fatty liver.",
    "The ultrasound of the right kidney shows a stone.",
    "The scan result shows a fatty liver.",
    "Your scan results show a kidney stone.",
    "Your ultrasounds show a kidney stone.",
    "The X-rays show a stone.",
    "The ultrasound of both kidneys shows a stone.",
    "The scan clearly shows a stone.",
  ])('only scan_claim rejects "%s"', (body) => {
    const problems = validateFindingBody({ body, citedKeys: ["study_1"] }, scanKeys);
    expect(problems.map(({ rule }) => rule)).toEqual(["scan_claim"]);
  });

  test.each([
    "The scan report mentions a fatty liver.",
    "Read the scan report to see what it says.",
    "Speak with your doctor about the scan result.",
    "The ultrasound printed Liver span as 16 cm.",
    "Your lab report shows a high value.",
    "The scan report prints this line.",
    "Ask if another scan can confirm it.",
  ])('the validator accepts "%s"', (body) => {
    expect(validateFindingBody({ body, citedKeys: ["study_1"] }, scanKeys)).toEqual([]);
  });

  test("a short body that cites keys in either visit passes", () => {
    expect(validateFindingBody(tshBody, allowed)).toEqual([]);
  });

  test("each broken rule is named", () => {
    const rules = (body: string, citedKeys = ["tsh"]) =>
      validateFindingBody({ body, citedKeys }, allowed).map(({ rule }) => rule);
    expect(rules(Array.from({ length: 21 }, () => "word").join(" "))).toEqual(["long_sentence"]);
    expect(rules("One. Two. Three. Four.")).toEqual(["too_many_sentences"]);
    expect(rules("TSH is high; retest it.")).toEqual(["semicolon"]);
    expect(rules("You have a thyroid disease.")).toEqual(["diagnosis_word"]);
    expect(rules("TSH rose.", [])).toEqual(["uncited"]);
    expect(rules("TSH rose.", ["ldl_cholesterol"])).toEqual(["unknown_key"]);
  });

  test("a body that names a marker not in either visit is rejected", () => {
    expect(
      validateFindingBody(
        { body: "TSH rose while free T4 stayed optimal.", citedKeys: ["tsh"] },
        allowed,
      ),
    ).toEqual([
      { rule: "unknown_marker", message: 'It names "free t4", which is not in this report.' },
    ]);
  });

  test("a present marker name that holds an absent one is not a match", () => {
    const fasting = new Set(["glucose_fasting"]);
    expect(
      validateFindingBody(
        { body: "Fasting glucose is optimal.", citedKeys: ["glucose_fasting"] },
        fasting,
      ),
    ).toEqual([]);
  });

  test("a sentence that states a settled alert line as current is rejected", () => {
    const rules = (body: string) =>
      validateFindingBody({ body, citedKeys: ["study_1"] }, new Set(["study_1"]), [settlement]).map(
        ({ rule }) => rule,
      );
    expect(rules("The report mentions a mass in the right adnexa.")).toEqual([
      "settled_as_current",
    ]);
    expect(rules("The report of 24 Mar 2025 settles the mass line.")).toEqual([]);
    expect(rules("The later report shows no mass.")).toEqual([]);
  });

  test("a sentence that names a settled marker as current is rejected", () => {
    const marker = { alertKeys: [], subject: "Thyroid stimulating hormone", markerKey: "tsh" };
    const problems = validateFindingBody(
      { body: "Thyroid stimulating hormone is high.", citedKeys: ["tsh"] },
      allowed,
      [marker],
    );
    expect(problems.map(({ rule }) => rule)).toEqual(["settled_as_current"]);
  });

  test("the example bodies in the prompt pass every rule", () => {
    const keys = new Set([...allowed, "study_1"]);
    for (const example of findingExamples) expect(validateFindingBody(example, keys)).toEqual([]);
  });

  test("the study example leaves scan wording to the engine", () => {
    const studies = findingExamples.filter(({ citedKeys }) => citedKeys.includes("study_1"));
    expect(studies.length).toBeGreaterThan(0);
    for (const { body } of studies) {
      expect(body).not.toMatch(
        /\b(scans?|ultrasounds?|fatty\s+liver|stones?|steatosis|calculus|CT)\b/i,
      );
    }
  });

  test("the old study example fails even with valid citations and marker values", () => {
    const example = {
      ...liverBody,
      body: "The ultrasound shows grade I fatty liver. Your triglycerides and HbA1c are optimal.",
    };
    expect(validateFindingBody(example, scanKeys).map(({ rule }) => rule)).toEqual(["scan_claim"]);
  });
});

describe("writeFindings", () => {
  test("the system prompt directs Claude to attribute printed text to the scan report", async () => {
    edge.create.mockResolvedValueOnce(toolUse([{ ...liverBody, number: 1 }]));
    await writeFindings([liver], [visit], stepUsage("claude-haiku-5-5"));
    expect(request(0).system[0]?.text).toContain("The scan report prints");
    expect(request(0).system[0]?.text).toMatch(/^13\..*\b(anything|measurements?)\b/im);
  });

  test("after one retry missing bodies use their own fallback or disappear", async () => {
    edge.create.mockResolvedValue(toolUse([liverBody]));
    const usage: FindingsUsage = stepUsage("stub");

    const findings = await writeFindings([tsh, liver, settledAlert], [visit], usage);

    expect(edge.create).toHaveBeenCalledTimes(2);
    expect(request(1).messages[0]?.content[1]?.text).toBe(
      "We rejected these bodies. Write a new body for each one that passes every rule.\n" +
        "1. You wrote no body for it.\n3. You wrote no body for it.\n" +
        "Call write_findings with only these findings: 1, 3.",
    );
    expect(findings.map(({ body }) => body)).toEqual([liverBody.body, settledAlert.fallback]);
    expect(usage).toMatchObject({ dropped: 2, rejections: Array(4).fill("missing") });
  });

  test("each finding gets its body, the method note and the engine title and keys", async () => {
    edge.create.mockResolvedValueOnce(toolUse([tshBody, liverBody]));
    const usage: FindingsUsage = stepUsage("claude-haiku-5-5");

    expect(await writeFindings([tsh, liver], [visit], usage)).toEqual([
      {
        kind: "change",
        severity: "watch",
        title: tsh.title,
        citedKeys: ["tsh"],
        citedStudyIds: [],
        rank: 0,
        body: `${tshBody.body} ${tsh.note}`,
      },
      {
        kind: "link",
        severity: "watch",
        title: liver.title,
        citedKeys: ["triglycerides", "hba1c"],
        citedStudyIds: [studyId],
        rank: 1,
        body: liverBody.body,
      },
    ]);
    expect(usage).toMatchObject({ inputTokens: 400, outputTokens: 80, dropped: 0 });
    expect(usage.rejections).toBeUndefined();
    expect(request(0).system[0]?.cache_control).toEqual({ type: "ephemeral" });
    const [facts] = request(0).messages[0]!.content;
    expect(facts?.text).toContain("Finding 2: Scan report mentions a fatty liver");
    expect(facts?.text).toContain("Cite list: triglycerides, hba1c, study_1");
    expect(facts?.text).not.toContain(studyId);
  });

  test("a rejected body is sent back alone and its new version is kept", async () => {
    edge.create
      .mockResolvedValueOnce(toolUse([{ ...tshBody, body: "TSH is high; retest it." }, liverBody]))
      .mockResolvedValueOnce(toolUse([tshBody]));
    const usage: FindingsUsage = stepUsage("claude-haiku-5-5");

    const findings = await writeFindings([tsh, liver], [visit], usage);

    expect(findings.map(({ title }) => title)).toEqual([tsh.title, liver.title]);
    expect(usage.rejections).toEqual(["semicolon"]);
    expect(request(1).messages[0]!.content[1]?.text).toContain(
      "Call write_findings with only these findings: 1.",
    );
  });

  test("a body that fails twice drops its finding and keeps the others", async () => {
    const uncited = { ...tshBody, citedKeys: [] };
    edge.create
      .mockResolvedValueOnce(toolUse([uncited, liverBody]))
      .mockResolvedValueOnce(toolUse([uncited]));
    const usage: FindingsUsage = stepUsage("claude-haiku-5-5");

    const findings = await writeFindings([tsh, liver], [visit], usage);

    expect(findings.map(({ title }) => title)).toEqual([liver.title]);
    expect(usage).toMatchObject({ rejections: ["uncited", "uncited"], dropped: 1 });
  });

  test("a body Claude leaves out counts as missing and gets the retry", async () => {
    edge.create
      .mockResolvedValueOnce(toolUse([liverBody]))
      .mockResolvedValueOnce(toolUse([tshBody]));
    const usage: FindingsUsage = stepUsage("claude-haiku-5-5");

    expect(await writeFindings([tsh, liver], [visit], usage)).toHaveLength(2);
    expect(usage.rejections).toEqual(["missing"]);
  });

  test("a settled finding reaches the prompt as settled, and a body that calls it current is retried", async () => {
    const current = {
      number: 3,
      body: "The report mentions a mass in the right adnexa.",
      citedKeys: ["study_1"],
    };
    const fixed = {
      number: 3,
      body: "The report of 24 Mar 2025 settles this line.",
      citedKeys: ["study_1"],
    };
    edge.create
      .mockResolvedValueOnce(toolUse([tshBody, liverBody, current]))
      .mockResolvedValueOnce(toolUse([fixed]));
    const usage: FindingsUsage = stepUsage("claude-haiku-5-5");

    const findings = await writeFindings([tsh, liver, settledAlert], [visit], usage);

    const [facts] = request(0).messages[0]!.content;
    expect(facts?.text).toContain("Kind: study_alert. Severity: risk. Settled.");
    expect(request(0).system[0]?.text).toContain(
      "A finding marked settled is not a current result.",
    );
    expect(usage.rejections).toEqual(["settled_as_current"]);
    expect(findings.at(-1)?.body).toBe(fixed.body);
  });

  test("no drafts make no call", async () => {
    expect(await writeFindings([], [visit], stepUsage("claude-haiku-5-5"))).toEqual([]);
    expect(edge.create).not.toHaveBeenCalled();
  });
});
