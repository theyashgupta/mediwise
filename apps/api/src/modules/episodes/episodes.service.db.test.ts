import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { env } from "../../config/env.js";
import { db } from "../../db/client.js";
import { denseHistoryReports, insertDenseHistory } from "../../db/dense-history.js";
import { episodes, profiles } from "../../db/schema.js";
import { cipherFor } from "../../db/user-keys.js";
import { getSpendSummary, stepCostCents, userCostCentsLastDay } from "../spend/index.js";
import { insertEpisode } from "./episodes.repo.js";
import { createEpisode, getEpisode, updateEpisode } from "./episodes.service.js";

const create = vi.hoisted(() => vi.fn());
vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create } },
}));

beforeEach(() => {
  create.mockReset();
});

test("an episode skips generation at the cap and still returns cached prose", async () => {
  const userId = randomUUID();
  const history = denseHistoryReports("2026-10-13").slice(0, 1);
  const { profileId, reportIds } = await insertDenseHistory(userId, history);
  const { id } = await createEpisode(userId, profileId, { name: "Autumn visit", reportIds });
  const prose = "This episode covers one visit.";
  const input = { sentences: [{ text: prose, citedKeys: [] }] };
  create.mockResolvedValue({
    content: [{ type: "tool_use", name: "write_summary", input }],
    stop_reason: "tool_use",
    usage: { input_tokens: 1200, output_tokens: 90 },
  });
  const before = await getSpendSummary();
  onTestFinished(() => {
    env.CLAUDE_MONTHLY_CAP_CENTS = before.capCents;
  });

  env.CLAUDE_MONTHLY_CAP_CENTS = 0;
  const paused = await getEpisode(userId, id);
  expect(create).not.toHaveBeenCalled();
  expect(paused.summary[0]).toBe("This episode has 1 report from one day.");
  const [stored] = await db.select().from(episodes).where(eq(episodes.id, id));
  expect(stored!.summary).toBeNull();

  env.CLAUDE_MONTHLY_CAP_CENTS = before.costCents + 100;
  expect((await getEpisode(userId, id)).summary).toEqual([prose]);
  expect(create).toHaveBeenCalledOnce();

  env.CLAUDE_MONTHLY_CAP_CENTS = 0;
  expect((await getEpisode(userId, id)).summary).toEqual([prose]);
  expect(create).toHaveBeenCalledOnce();
});

test("an empty patch returns the episode ID and leaves the stored episode unchanged", async () => {
  const userId = randomUUID();
  const profileId = randomUUID();
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    name: (await cipherFor(userId)).encrypt("Asha"),
    relation: "self",
    ancestry: "unknown",
  });
  const { id } = await insertEpisode(
    { profileId, name: "Fever in May", note: "Started after travel", startedOn: "2025-05-01" },
    [],
  );
  const readEpisode = () => db.select().from(episodes).where(eq(episodes.id, id));
  const before = await readEpisode();

  await expect(updateEpisode(userId, id, {})).resolves.toEqual({ id });
  expect(await readEpisode()).toEqual(before);
});

test("five failed episode summaries pause new calls for only that user for an hour", async () => {
  const history = denseHistoryReports("2026-10-13").slice(0, 1);
  async function reader() {
    const userId = randomUUID();
    const { profileId, reportIds } = await insertDenseHistory(userId, history);
    const { id } = await createEpisode(userId, profileId, { name: "Autumn visit", reportIds });
    return () => getEpisode(userId, id);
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
  expect((await read()).summary[0]).toBe("This episode has 1 report from one day.");
  expect(create).toHaveBeenCalledTimes(5);
  await other();
  expect(create).toHaveBeenCalledTimes(6);
  clock.mockReturnValue(start + hour);
  await read();
  expect(create).toHaveBeenCalledTimes(7);
});

test("The user's spend over the last day includes both rejected episode drafts.", async () => {
  const userId = randomUUID();
  const history = denseHistoryReports("2026-10-13");
  const { profileId, reportIds } = await insertDenseHistory(userId, history);
  const { id } = await createEpisode(userId, profileId, { name: "Autumn visits", reportIds });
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
  await getEpisode(userId, id);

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
