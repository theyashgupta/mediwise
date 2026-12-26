import { beforeEach, expect, test, vi } from "vitest";
import { reportUsage, stepUsage, usageDifference } from "../extraction/index.js";
import { insertLostUsage } from "./spend.repo.js";
import { recordUsage } from "./spend.service.js";

vi.mock("./spend.repo.js", () => ({ insertLostUsage: vi.fn() }));

beforeEach(() => {
  vi.mocked(insertLostUsage).mockClear();
});

test("a translation with only an unrecorded call writes a usage row with zero tokens", async () => {
  const usage = reportUsage();
  usage.translate = stepUsage("claude-haiku-5-5");
  Object.assign(usage.translate, { unrecordedCalls: 1 });

  await recordUsage("owner", usage, "report");

  expect(insertLostUsage).toHaveBeenCalledExactlyOnceWith(
    "owner",
    { usage, inputTokens: 0, outputTokens: 0 },
    "report",
  );
});

test("a stale attempt saves only its own unrecorded calls even without tokens", async () => {
  const before = reportUsage();
  Object.assign(before.extract, { unrecordedCalls: 1 });
  const usage = structuredClone(before);
  Object.assign(usage.extract, { unrecordedCalls: 3 });

  await recordUsage("owner", usageDifference(usage, before));

  const expected = reportUsage();
  Object.assign(expected.extract, { unrecordedCalls: 2 });
  expect(insertLostUsage).toHaveBeenCalledExactlyOnceWith(
    "owner",
    { usage: expected, inputTokens: 0, outputTokens: 0 },
    undefined,
  );
});
