import type Anthropic from "@anthropic-ai/sdk";
import {
  alertKeys,
  derived,
  type FindingDraft,
  hedgeStoredFinding,
  markers,
  type Settlement,
  studyMarkers,
  type Visit,
} from "@mediwise/engine";
import { z } from "zod";
import { callTool, type StepUsage } from "../extraction/index.js";
import { diagnosisWords } from "../narrative/index.js";
import * as repo from "./findings.repo.js";

export function findEarlierVisits(profileId: string, reportId: string, date: string) {
  return repo.findEarlierVisits(profileId, reportId, date);
}

export function findVisit(reportId: string) {
  return repo.findVisit(reportId);
}

export async function listFindings(reportId: string) {
  const findings = await repo.listFindings(reportId);
  return findings.map(hedgeStoredFinding);
}

const maxWords = 20;
const maxSentences = 3;
const scanClaim =
  /\b(?:scans?|ultrasounds?|sonography|x-rays?|ct|mri|imaging)(?:\s+(?:scan|report|results?|findings|of\s+(?:the|your|both)\s+(?:(?:right|left)\s+)?[a-z-]+))?(?:\s+(?:also|clearly))?\s+(?:shows?|showed|reveals?|revealed|confirms?|confirmed|detects?|detected|finds?|found)\b/i;
const catalogNames = [...markers, ...derived, ...studyMarkers].flatMap((entry) =>
  [entry.name, entry.shortName ?? ""]
    .filter((name) => name.length >= 3)
    .map((name) => ({ key: entry.key, name: name.toLowerCase() })),
);

const longestFirst = catalogNames.toSorted((a, b) => b.name.length - a.name.length);

function namedIn(text: string, name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`).test(text);
}

/** Remove allowed names first so fasting glucose cannot trigger a bare glucose match. */
export function absentMarkerNames(text: string, allowed: Set<string>) {
  let rest = text.toLowerCase();
  for (const { name } of longestFirst.filter(({ key }) => allowed.has(key))) {
    rest = rest.replaceAll(name, " ");
  }
  return [
    ...new Set(
      longestFirst
        .filter(({ key, name }) => !allowed.has(key) && namedIn(rest, name))
        .map(({ name }) => name),
    ),
  ];
}

export function statesSettledAsCurrent(
  sentence: string,
  settled: Pick<Settlement, "alertKeys" | "subject" | "markerKey">[],
) {
  const stated = alertKeys([sentence]);
  const lower = sentence.toLowerCase();
  return (
    !/\bsettle/i.test(sentence) &&
    settled.some(
      ({ alertKeys: keys, subject, markerKey }) =>
        keys.some((key) => stated.has(key)) ||
        (markerKey !== undefined && namedIn(lower, subject.toLowerCase())),
    )
  );
}

const bodiesSchema = z.object({
  findings: z.array(
    z.object({
      number: z.number().int().describe("The number of the finding in the user message"),
      body: z.string().trim().min(1).describe("1 to 3 sentences of 20 words or fewer each"),
      citedKeys: z
        .array(z.string())
        .describe("Keys from the cite list of this finding that the body uses"),
    }),
  ),
});
type Body = z.infer<typeof bodiesSchema>["findings"][number];

const tool: Anthropic.Tool = {
  name: "write_findings",
  description: "Records the plain-English body of each numbered finding, with the keys it cites.",
  input_schema: z.toJSONSchema(bodiesSchema) as Anthropic.Tool.InputSchema,
};

export const findingExamples = [
  {
    number: 1,
    body: "TSH was 5.41 µIU/mL in Jan 2024 and is 9.98 µIU/mL now. It moves away from the optimal range.",
    citedKeys: ["tsh"],
  },
  {
    number: 2,
    body:
      "Your triglycerides and HbA1c are optimal. " +
      "Ask your doctor which liver and sugar tests to repeat.",
    citedKeys: ["study_1", "triglycerides", "hba1c"],
  },
  {
    number: 3,
    body: "Vitamin D rose from 11.13 to 23.4 ng/mL. It moved from risk status to watch status.",
    citedKeys: ["vitamin_d"],
  },
];

const system = `You explain the findings of one lab report to an adult in plain English. The user message gives numbered findings. Each finding has a title, a cite list and facts. Call the write_findings tool once, with one body for each finding.

Form rules:
1. Write 1 to ${maxSentences} sentences for each body. Each sentence has ${maxWords} words or fewer. Aim for 12 words.
2. Do not use a semicolon. Use active voice. Do not use a phrasal verb.
3. Do not repeat the title word for word. Give the reader what the title does not say.
4. Copy each key in citedKeys exactly from the cite list of the same finding. Cite one key or more. Cite each marker and study that the body names.
5. Name only the markers that the finding's facts name. Call each marker by the name in the facts.

Content rules:
6. Say what the facts say and nothing more. Do not add a cause, a diagnosis or a fact that is not in the facts.
7. Keep every hedge. "May be low" stays "may be low". Never make a hedge into a fact.
8. Do not use diagnosis words. Do not write "you have", "diagnosed" or "disease".
9. Do not name a drug. Do not give a supplement dose.
10. Use the status names optimal, watch and risk. Use the direction words improving, worsening and stable as the facts give them.
11. Do not write about the lab or the test method. MediWise adds that note itself.
12. A finding marked settled is not a current result. Say that the later report settles it. Do not name its line or marker in any other finding.
13. Do not say that a scan shows, reveals, confirms, detects or finds anything. This includes conditions and measurements. Write "The scan report prints ..." instead.

Three bodies that pass every rule, as write_findings input:
${JSON.stringify({ findings: findingExamples })}`;

export type FindingRule =
  | "invalid_call"
  | "missing"
  | "long_sentence"
  | "too_many_sentences"
  | "semicolon"
  | "diagnosis_word"
  | "uncited"
  | "unknown_key"
  | "unknown_marker"
  | "scan_claim"
  | "settled_as_current";
type FindingProblem = { rule: FindingRule; message: string };
export type FindingsUsage = StepUsage & { rejections?: FindingRule[]; dropped?: number };
type Finding = Omit<FindingDraft, "facts" | "note" | "askDoctor" | "direction" | "settlement"> & {
  body: string;
};

/** Settled alerts and markers need explicit settlement wording. */
export function validateFindingBody(
  { body, citedKeys }: Pick<Body, "body" | "citedKeys">,
  allowed: Set<string>,
  settled: Pick<Settlement, "alertKeys" | "subject" | "markerKey">[] = [],
): FindingProblem[] {
  const problems: FindingProblem[] = [];
  const sentences = body.split(/(?<=[.!?])\s+/);
  if (sentences.length > maxSentences) {
    problems.push({
      rule: "too_many_sentences",
      message: `Write ${maxSentences} sentences or fewer. You wrote ${sentences.length}.`,
    });
  }
  for (const sentence of sentences) {
    const words = sentence.split(/\s+/).length;
    if (words > maxWords) {
      problems.push({
        rule: "long_sentence",
        message: `"${sentence}" has ${words} words. Use ${maxWords} or fewer.`,
      });
    }
    if (scanClaim.test(sentence)) {
      problems.push({
        rule: "scan_claim",
        message: 'Do not say what a scan shows. Write "The scan report prints ..." instead.',
      });
    }
    if (statesSettledAsCurrent(sentence, settled)) {
      problems.push({
        rule: "settled_as_current",
        message: `"${sentence}" names a settled result as current. Say that the later report settles it.`,
      });
    }
  }
  if (body.includes(";")) problems.push({ rule: "semicolon", message: "It has a semicolon." });
  if (diagnosisWords.test(body)) {
    problems.push({ rule: "diagnosis_word", message: "It uses a diagnosis word." });
  }
  if (citedKeys.length === 0) problems.push({ rule: "uncited", message: "It cites no key." });
  for (const key of citedKeys.filter((key) => !allowed.has(key))) {
    problems.push({
      rule: "unknown_key",
      message: `It cites "${key}", which is not in the cite list.`,
    });
  }
  for (const name of absentMarkerNames(body, allowed)) {
    problems.push({
      rule: "unknown_marker",
      message: `It names "${name}", which is not in this report.`,
    });
  }
  return problems;
}

function findingFacts(drafts: FindingDraft[], studyRefs: Map<string, string>) {
  return drafts
    .map((draft, index) => {
      const cite = [...draft.citedKeys, ...draft.citedStudyIds.map((id) => studyRefs.get(id))];
      return [
        `Finding ${index + 1}: ${draft.title}`,
        `Kind: ${draft.kind}. Severity: ${draft.severity}.${draft.settlement?.state === "settled" ? " Settled." : ""}`,
        `Cite list: ${cite.join(", ")}`,
        ...draft.facts.map((fact) => `- ${fact}`),
      ].join("\n");
    })
    .join("\n\n");
}

/**
 * Titles, citations and rank come from the engine, so they repeat for the same visits.
 *
 * @remarks
 * A body rejected twice takes the engine fallback body, as for a study alert. With no fallback, drop the
 * finding.
 */
export async function writeFindings(
  drafts: FindingDraft[],
  visits: (Visit | undefined)[],
  usage: FindingsUsage,
): Promise<Finding[]> {
  if (drafts.length === 0) return [];
  const allowedKeys = visits.flatMap((visit) => [
    ...(visit?.markers.map(({ markerKey }) => markerKey) ?? []),
    ...(visit?.studies.flatMap(({ measurements }) => measurements.map(({ key }) => key)) ?? []),
  ]);
  const studyIds = [...new Set(drafts.flatMap(({ citedStudyIds }) => citedStudyIds))];
  const studyRefs = new Map(studyIds.map((id, index) => [id, `study_${index + 1}`]));
  const allowed = new Set([...allowedKeys, ...studyRefs.values()]);
  const settled = drafts.flatMap(({ settlement }) =>
    settlement?.state === "settled" ? [settlement] : [],
  );
  const facts: Anthropic.TextBlockParam = {
    type: "text",
    text: findingFacts(drafts, studyRefs),
    cache_control: { type: "ephemeral" },
  };
  const reject = (rules: FindingRule[]) => {
    if (rules.length > 0) usage.rejections = [...(usage.rejections ?? []), ...rules];
  };
  const ask = async (text: string) => {
    const input = await callTool(tool, system, [facts, { type: "text", text }], usage);
    const parsed = bodiesSchema.safeParse(input);
    if (parsed.success) return parsed.data.findings;
    reject(["invalid_call"]);
    return [];
  };
  const check = (bodies: Body[], numbers: number[]) =>
    numbers.map((number) => {
      const body = bodies.find((item) => item.number === number);
      const problems: FindingProblem[] = body
        ? validateFindingBody(body, allowed, settled)
        : [{ rule: "missing", message: "You wrote no body for it." }];
      return { number, body, problems };
    });

  const all = drafts.map((_, index) => index + 1);
  const first = check(
    await ask("Write the body of every finding with the write_findings tool."),
    all,
  );
  const failed = first.filter(({ problems }) => problems.length > 0);
  reject(failed.flatMap(({ problems }) => problems.map(({ rule }) => rule)));
  const second =
    failed.length === 0
      ? []
      : check(
          await ask(
            `We rejected these bodies. Write a new body for each one that passes every rule.\n${failed
              .map(
                ({ number, body, problems }) =>
                  `${number}. ${body ? `"${body.body}" ` : ""}${problems.map(({ message }) => message).join(" ")}`,
              )
              .join(
                "\n",
              )}\nCall write_findings with only these findings: ${failed.map(({ number }) => number).join(", ")}.`,
          ),
          failed.map(({ number }) => number),
        );
  reject(second.flatMap(({ problems }) => problems.map(({ rule }) => rule)));
  const passed = new Map(
    [...first, ...second].flatMap(({ number, body, problems }) =>
      body && problems.length === 0 ? [[number, body.body] as const] : [],
    ),
  );
  usage.dropped = drafts.length - passed.size;
  return drafts.flatMap((draft, index) => {
    const body = passed.get(index + 1) ?? draft.fallback;
    return body ? [toFinding(draft, body)] : [];
  });
}

function toFinding(draft: FindingDraft, body: string): Finding {
  const { kind, severity, title, citedKeys, citedStudyIds, rank, note } = draft;
  return {
    kind,
    severity,
    title,
    citedKeys,
    citedStudyIds,
    rank,
    body: note ? `${body} ${note}` : body,
  };
}

/** Keeps the findings that have an engine fallback body, for a read where the Claude call threw. */
export function fallbackFindings(drafts: FindingDraft[]): Finding[] {
  return drafts.flatMap((draft) => (draft.fallback ? [toFinding(draft, draft.fallback)] : []));
}
