import { randomUUID } from "node:crypto";
import { expect, onTestFinished, test, vi } from "vitest";
import { env } from "../../config/env.js";
import { denseHistoryReports, insertDenseHistory } from "../../db/dense-history.js";
import { getSpendSummary, stepCostCents, userCostCentsLastDay } from "../spend/index.js";
import { listSeries } from "../trends/index.js";
import { buildYearReview, writeYearReviewIntro } from "./year-review.service.js";

const create = vi.hoisted(() => vi.fn());
vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create } },
}));

test("audit row 20: the year in review score compares the two full panels, not the last glucose-only report", async () => {
  const userId = randomUUID();
  const { profileId } = await insertDenseHistory(userId, denseHistoryReports("2026-10-13"));
  const { reports, series } = await listSeries(userId, profileId);

  expect(buildYearReview(reports, series)).toMatchObject({
    from: "2026-08-04",
    to: "2026-10-13",
    reportCount: 12,
    labCount: 3,
    score: { from: 81, to: 86 },
  });
});

test("five failed year review intros pause new calls for only that user for an hour", async () => {
  const history = denseHistoryReports("2026-10-13");
  async function reader() {
    const userId = randomUUID();
    const { profileId } = await insertDenseHistory(userId, history);
    return () => writeYearReviewIntro(userId, profileId);
  }
  const read = await reader();
  const other = await reader();
  const cap = env.CLAUDE_MONTHLY_CAP_CENTS;
  const hour = 3_600_000;
  const start = Date.now() - 2 * hour;
  const clock = vi.spyOn(Date, "now").mockReturnValue(start);
  onTestFinished(() => {
    clock.mockRestore();
    env.CLAUDE_MONTHLY_CAP_CENTS = cap;
    create.mockReset();
  });
  env.CLAUDE_MONTHLY_CAP_CENTS = Number.MAX_SAFE_INTEGER;
  create.mockReset().mockRejectedValue(new TypeError("Offline"));

  for (let i = 0; i < 5; i++) await read();
  expect(create).toHaveBeenCalledTimes(5);
  expect((await read()).intro[0]).toBe("This review covers 12 reports from 3 labs.");
  expect(create).toHaveBeenCalledTimes(5);
  await other();
  expect(create).toHaveBeenCalledTimes(6);
  clock.mockReturnValue(start + hour);
  await read();
  expect(create).toHaveBeenCalledTimes(7);
});

test("The user's spend over the last day includes both rejected intro drafts.", async () => {
  const userId = randomUUID();
  const { profileId } = await insertDenseHistory(userId, denseHistoryReports("2026-10-13"));
  const summary = await getSpendSummary();
  env.CLAUDE_MONTHLY_CAP_CENTS = summary.costCents + 100;
  onTestFinished(() => {
    env.CLAUDE_MONTHLY_CAP_CENTS = summary.capCents;
  });
  create.mockResolvedValue({
    stop_reason: "end_turn",
    content: [],
    usage: { input_tokens: 10_000, output_tokens: 0 },
  });

  const before = await userCostCentsLastDay(userId);
  await writeYearReviewIntro(userId, profileId);

  expect(create).toHaveBeenCalledTimes(2);
  const cost = stepCostCents({
    model: env.ANTHROPIC_NARRATIVE_MODEL,
    inputTokens: 20_000,
    outputTokens: 0,
    cachedInputTokens: 0,
    cacheWriteTokens: 0,
  });
  const after = await userCostCentsLastDay(userId);
  expect(after - before).toBeCloseTo(cost, 6);
});
