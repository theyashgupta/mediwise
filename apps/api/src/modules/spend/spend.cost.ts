import type { ReportUsage, StepUsage } from "../extraction/index.js";

const sonnet = { input: 200, output: 1000, cacheRead: 0.05 };
const unknownModel = { ...sonnet, cacheRead: 0.1 };
const centsPerMTok: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-haiku-5-5": { input: 10, output: 50, cacheRead: 0.1 },
  "claude-sonnet-5-5": sonnet,
};
const cacheWriteRate = 1.25;
const inputTokensPerUnrecordedCall = 100_000;
const outputTokensPerUnrecordedCall = 16_000;

/**
 * Price unknown models conservatively at Sonnet 5.5 with a 0.1 cache read rate.
 *
 * @remarks
 * ponytail: Haiku 5.5 costs more above 100K prompt tokens, so add that price tier if prompts exceed 100K. Cache
 * writes cost 1.25 times input and reads vary by model. Each unrecorded call holds an allowance of
 * 100K input and 16K output tokens.
 */
export function stepCostCents(step: StepUsage) {
  const price = centsPerMTok[step.model] ?? unknownModel;
  const calls = step.unrecordedCalls ?? 0;
  const input =
    step.inputTokens +
    step.cacheWriteTokens * cacheWriteRate +
    step.cachedInputTokens * price.cacheRead +
    calls * inputTokensPerUnrecordedCall;
  const output = step.outputTokens + calls * outputTokensPerUnrecordedCall;
  return (input * price.input + output * price.output) / 1_000_000;
}

/** Legacy totals-only jobs ran entirely on Sonnet 5.5. */
export function claudeCostCents(job: {
  usage: ReportUsage | null;
  inputTokens: number | null;
  outputTokens: number | null;
}) {
  if (job.usage)
    return Object.values(job.usage).reduce((sum, step) => sum + stepCostCents(step), 0);
  return stepCostCents({
    model: "claude-sonnet-5-5",
    inputTokens: job.inputTokens ?? 0,
    cachedInputTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: job.outputTokens ?? 0,
  });
}
