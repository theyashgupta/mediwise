import { expect, test } from "vitest";
import { addUnrecordedCall, reportUsage, stepUsage, usageDifference } from "./extraction.usage.js";

const held = {
  unrecordedCalls: 1,
  unrecordedInputTokens: 650,
  unrecordedOutputTokens: 16_000,
};

test("a stale attempt keeps only new unrecorded calls and their token allowances", () => {
  const before = reportUsage();
  Object.assign(before.extract, held);
  Object.assign(before.map, held);
  Object.assign(before.classify, held);
  const usage = structuredClone(before);
  usage.classify = stepUsage(before.classify.model);
  Object.assign(usage.extract, {
    unrecordedCalls: 3,
    unrecordedInputTokens: 2_000,
    unrecordedOutputTokens: 48_000,
  });
  Object.assign(usage.narrative, held);

  const expected = reportUsage();
  Object.assign(expected.extract, {
    unrecordedCalls: 2,
    unrecordedInputTokens: 1_350,
    unrecordedOutputTokens: 32_000,
  });
  Object.assign(expected.narrative, held);
  expect(usageDifference(usage, before)).toStrictEqual(expected);
});

test("a first attempt keeps the allowance on the optional translation step", () => {
  const usage = reportUsage();
  usage.translate = { ...stepUsage("claude-haiku-5-5"), ...held };

  expect(usageDifference(usage, null)).toStrictEqual(usage);
});

test("the output allowance respects each request limit up to 16,000 tokens", () => {
  const step = stepUsage("claude-haiku-5-5");
  for (const limit of [500, 20_000]) {
    addUnrecordedCall(step, {
      model: step.model,
      max_tokens: limit,
      messages: [{ role: "user", content: "Test panel" }],
    });
  }
  expect(step.unrecordedOutputTokens).toBe(16_500);
});
