import { expect, test } from "vitest";
import { reportUsage, stepUsage, usageDifference } from "./extraction.usage.js";

test("a stale attempt keeps only new unrecorded calls on the steps that incurred them", () => {
  const before = reportUsage();
  Object.assign(before.extract, { unrecordedCalls: 2 });
  Object.assign(before.map, { unrecordedCalls: 1 });
  const usage = structuredClone(before);
  Object.assign(usage.extract, { unrecordedCalls: 3 });
  Object.assign(usage.narrative, { unrecordedCalls: 2 });

  const difference = usageDifference(usage, before);

  expect(difference.extract).toHaveProperty("unrecordedCalls", 1);
  expect(difference.narrative).toHaveProperty("unrecordedCalls", 2);
  expect(difference.map).not.toHaveProperty("unrecordedCalls");
  expect(difference).not.toHaveProperty("unrecordedCalls");
});

test("a first attempt keeps unrecorded calls on the optional translation step", () => {
  const usage = reportUsage();
  usage.translate = stepUsage("claude-haiku-5-5");
  Object.assign(usage.translate, { unrecordedCalls: 1 });

  expect(usageDifference(usage, null)).toStrictEqual(usage);
});
