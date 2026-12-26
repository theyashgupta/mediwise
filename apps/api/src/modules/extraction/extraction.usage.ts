import type Anthropic from "@anthropic-ai/sdk";
import { env } from "../../config/env.js";

export type StepUsage = {
  model: string;
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  unrecordedCalls?: number;
  unrecordedInputTokens?: number;
  unrecordedOutputTokens?: number;
};
export type ReportUsage = {
  classify: StepUsage;
  extract: StepUsage;
  map: StepUsage;
  narrative: StepUsage;
  findings: StepUsage;
  studies: StepUsage;
  studyScans: StepUsage;
  translate?: StepUsage;
};

export function stepUsage(model: string): StepUsage {
  return { model, inputTokens: 0, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: 0 };
}

/**
 * Avoid Haiku 5.5 for mapping and scanned studies.
 *
 * @remarks
 * It reversed HDL/LDL and misread QTc 433 as 483 in two of five scans.
 */
export function reportUsage(): ReportUsage {
  return {
    classify: stepUsage(env.ANTHROPIC_EXTRACT_MODEL),
    extract: stepUsage(env.ANTHROPIC_EXTRACT_MODEL),
    map: stepUsage(env.ANTHROPIC_MODEL),
    narrative: stepUsage(env.ANTHROPIC_NARRATIVE_MODEL),
    findings: stepUsage(env.ANTHROPIC_FINDINGS_MODEL),
    studies: stepUsage(env.ANTHROPIC_EXTRACT_MODEL),
    studyScans: stepUsage(env.ANTHROPIC_MODEL),
  };
}

export function addUsage(step: StepUsage, usage: Anthropic.Usage) {
  step.inputTokens += usage.input_tokens;
  step.cachedInputTokens += usage.cache_read_input_tokens ?? 0;
  step.cacheWriteTokens += usage.cache_creation_input_tokens ?? 0;
  step.outputTokens += usage.output_tokens;
}

const charsPerToken = 3.5;
const tokensPerImage = 4_800;
const maxUnrecordedInputTokens = 100_000;
const maxUnrecordedOutputTokens = 16_000;

export function addUnrecordedCall(
  step: StepUsage,
  body: Anthropic.MessageCreateParamsNonStreaming,
) {
  let chars = body.tools ? JSON.stringify(body.tools).length : 0;
  let extraTokens = 0;
  const inputs = [body.system ?? [], ...body.messages.map((message) => message.content)];
  for (const content of inputs) {
    if (typeof content === "string") {
      chars += content.length;
      continue;
    }
    for (const block of content) {
      if (block.type === "text") chars += block.text.length;
      else if (block.type === "image") extraTokens += tokensPerImage;
      else extraTokens = maxUnrecordedInputTokens;
    }
  }
  const estimate = Math.ceil(chars / charsPerToken) + extraTokens;
  step.unrecordedCalls = (step.unrecordedCalls ?? 0) + 1;
  step.unrecordedInputTokens =
    (step.unrecordedInputTokens ?? 0) + Math.min(estimate, maxUnrecordedInputTokens);
  step.unrecordedOutputTokens =
    (step.unrecordedOutputTokens ?? 0) + Math.min(body.max_tokens, maxUnrecordedOutputTokens);
}

const unrecordedFields = [
  "unrecordedCalls",
  "unrecordedInputTokens",
  "unrecordedOutputTokens",
] as const;

export function usageDifference(usage: ReportUsage, before: ReportUsage | null) {
  const difference = reportUsage();
  for (const key of Object.keys(usage) as (keyof ReportUsage)[]) {
    const step = usage[key];
    if (!step) continue;
    const previous = before?.[key];
    const delta: StepUsage = {
      model: step.model,
      inputTokens: step.inputTokens - (previous?.inputTokens ?? 0),
      cachedInputTokens: step.cachedInputTokens - (previous?.cachedInputTokens ?? 0),
      cacheWriteTokens: step.cacheWriteTokens - (previous?.cacheWriteTokens ?? 0),
      outputTokens: step.outputTokens - (previous?.outputTokens ?? 0),
    };
    for (const field of unrecordedFields) {
      const added = (step[field] ?? 0) - (previous?.[field] ?? 0);
      if (added > 0) delta[field] = added;
    }
    difference[key] = delta;
  }
  return difference;
}

export function usageTotals(usage: ReportUsage) {
  const steps = Object.values(usage);
  return {
    inputTokens: steps.reduce(
      (sum, s) => sum + s.inputTokens + s.cachedInputTokens + s.cacheWriteTokens,
      0,
    ),
    outputTokens: steps.reduce((sum, s) => sum + s.outputTokens, 0),
  };
}
