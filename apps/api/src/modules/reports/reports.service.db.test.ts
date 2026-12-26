import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { env } from "../../config/env.js";
import { db } from "../../db/client.js";
import { denseHistoryReports, insertDenseHistory } from "../../db/dense-history.js";
import { jobs, profiles, reports, userKeys } from "../../db/schema.js";
import { cipherFor, forgetUserKey } from "../../db/user-keys.js";
import { log } from "../../middleware/logger.js";
import { reportUsage, stepUsage, usageTotals } from "../extraction/index.js";
import { getSpendSummary, stepCostCents, userCostCentsLastDay } from "../spend/index.js";
import {
  deleteReport,
  getMarkerDetail,
  getReportDetail,
  translateReport,
} from "./reports.service.js";

const create = vi.hoisted(() => vi.fn());
vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create } },
}));

const dense = denseHistoryReports("2026-10-13");
const moonLabs = dense.findIndex((report) => report.labName === "Moon Labs");
const userId = randomUUID();
let ids: string[];

beforeAll(async () => {
  ({ reportIds: ids } = await insertDenseHistory(userId, dense));
});

beforeEach(() => {
  create.mockReset();
});

test("audit row 16: on a date with two reports, the marker page history keeps the point of the open report", async () => {
  const pointOn15Sep = async (reportId: string) => {
    const { history } = await getMarkerDetail(userId, reportId, "glucose_fasting");
    expect(history).toHaveLength(11);
    return history.find(({ collectedAt }) => collectedAt === "2026-09-15");
  };

  expect(await pointOn15Sep(ids[moonLabs]!)).toMatchObject({ reportId: ids[moonLabs], value: 95 });
  expect(await pointOn15Sep(ids[moonLabs + 1]!)).toMatchObject({
    reportId: ids[moonLabs + 1],
    value: 98,
  });
});

test("the monthly cap blocks new Hindi text without caching a failure and keeps cached Hindi available", async () => {
  const id = ids[0]!;
  const cipher = await cipherFor(userId);
  await db
    .update(reports)
    .set({ doctorQuestions: cipher.encryptJson(["When should I repeat the test?"]) })
    .where(eq(reports.id, id));
  const previous = env.CLAUDE_MONTHLY_CAP_CENTS;
  env.CLAUDE_MONTHLY_CAP_CENTS = 0;
  onTestFinished(() => {
    env.CLAUDE_MONTHLY_CAP_CENTS = previous;
  });

  await expect(translateReport(userId, id)).rejects.toMatchObject({
    status: 503,
    message: "We cannot write the Hindi text at the moment. Try again later.",
  });
  const [row] = await db.select().from(reports).where(eq(reports.id, id));
  expect(row?.translations).toBeNull();

  const text = { "When should I repeat the test?": "मुझे दोबारा जाँच कब करानी चाहिए?" };
  await db
    .update(reports)
    .set({ translations: cipher.encryptJson({ hi: { status: "done", text } }) })
    .where(eq(reports.id, id));
  await expect(translateReport(userId, id)).resolves.toEqual({ status: "done" });
  expect(create).not.toHaveBeenCalled();
});

async function prepareTranslation(id: string) {
  const cipher = await cipherFor(userId);
  await db
    .update(reports)
    .set({ doctorQuestions: cipher.encryptJson(["When should I repeat the test?"]) })
    .where(eq(reports.id, id));
  const before = await getSpendSummary();
  env.CLAUDE_MONTHLY_CAP_CENTS = before.costCents + 100;
  onTestFinished(() => {
    env.CLAUDE_MONTHLY_CAP_CENTS = before.capCents;
  });
  const input = { items: [{ n: 1, text: "मुझे दोबारा जाँच कब करानी चाहिए?" }] };
  create.mockResolvedValue({
    stop_reason: "tool_use",
    content: [{ type: "tool_use", name: "write_hindi", input }],
    usage: { input_tokens: 10_000, output_tokens: 0 },
  });
  return before;
}

test("Monthly spend includes a refused Hindi translation.", async () => {
  const id = ids[1]!;
  const before = await prepareTranslation(id);
  create.mockResolvedValue({
    stop_reason: "refusal",
    content: [],
    usage: { input_tokens: 10_000, output_tokens: 1 },
  });

  await expect(translateReport(userId, id)).rejects.toThrow("Claude declined");

  expect(create).toHaveBeenCalledOnce();
  expect((await getSpendSummary()).costCents).toBeGreaterThan(before.costCents);
});

test.each([true, false])(
  "Hindi counts once this month and in the admin report cost (prior month read = %s)",
  async (priorMonth) => {
    const id = ids[priorMonth ? 2 : 3]!;
    const usage = reportUsage();
    usage.extract.inputTokens = 100_000;
    const legacy = { ...usage.narrative, outputTokens: 20_000 };
    if (priorMonth) usage.translate = legacy;
    const timestamp = priorMonth ? sql`now() - interval '1 month'` : sql`now()`;
    await db.insert(jobs).values({
      kind: "process_report",
      status: "done",
      userId,
      payload: { userId, reportId: id },
      usage,
      ...usageTotals(usage),
      createdAt: timestamp,
      updatedAt: timestamp,
    });
    const before = await prepareTranslation(id);
    const admin = env.ADMIN_USER_ID;
    env.ADMIN_USER_ID = userId;
    onTestFinished(() => {
      env.ADMIN_USER_ID = admin;
    });

    await expect(translateReport(userId, id)).resolves.toEqual({ status: "done" });

    const cost = stepCostCents({
      ...stepUsage(env.ANTHROPIC_NARRATIVE_MODEL),
      inputTokens: 10_000,
    });
    const after = await getSpendSummary();
    expect(after.costCents).toBeCloseTo(before.costCents + cost);
    expect(after.reads).toBe(before.reads);
    const readCost = stepCostCents(usage.extract) + (priorMonth ? stepCostCents(legacy) : 0);
    expect(await getReportDetail(userId, id)).toMatchObject({
      costCents: readCost + cost,
    });
    const rows = await db
      .select()
      .from(jobs)
      .where(sql`${jobs.payload}->>'translationOf' = ${id}`);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: "lost_usage", status: "failed", userId });
    expect(rows[0]?.usage?.translate).not.toHaveProperty("rejections");
    expect(rows[0]?.payload).toEqual({ userId, translationOf: id });
  },
);

test("the admin report cost is null when only Hindi usage remains", async () => {
  const id = ids[5]!;
  await prepareTranslation(id);
  const admin = env.ADMIN_USER_ID;
  env.ADMIN_USER_ID = userId;
  onTestFinished(() => {
    env.ADMIN_USER_ID = admin;
  });

  await expect(translateReport(userId, id)).resolves.toEqual({ status: "done" });
  expect(await getReportDetail(userId, id)).toMatchObject({ costCents: null });
});

test("a failed cost insert leaves the Hindi translation available", async () => {
  const id = ids[4]!;
  await prepareTranslation(id);
  const errors = vi.spyOn(log, "error").mockImplementation(() => {});
  onTestFinished(() => errors.mockRestore());
  await db.execute(sql`
    CREATE FUNCTION test_reject_lost_usage() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'Offline';
    END;
    $$
  `);
  onTestFinished(async () => {
    await db.execute(sql`DROP TRIGGER IF EXISTS test_reject_lost_usage ON jobs`);
    await db.execute(sql`DROP FUNCTION test_reject_lost_usage()`);
  });
  await db.execute(sql`
    CREATE TRIGGER test_reject_lost_usage BEFORE INSERT ON jobs
    FOR EACH ROW WHEN (NEW.kind = 'lost_usage')
    EXECUTE FUNCTION test_reject_lost_usage()
  `);

  await expect(translateReport(userId, id)).resolves.toEqual({ status: "done" });
  await expect(translateReport(userId, id)).resolves.toEqual({ status: "done" });
  expect(errors).toHaveBeenCalledOnce();
  expect(errors).toHaveBeenCalledWith(
    expect.stringMatching(
      /^spend step=lost_usage input_tokens=10000 output_tokens=0 unrecorded_calls=0 error=.*: Offline$/s,
    ),
  );
  expect(create).toHaveBeenCalledOnce();
});

test("deleting a report paused by the monthly cap preserves its daily cost", async () => {
  const owner = randomUUID();
  const { profileId } = await insertDenseHistory(owner, []);
  const reportId = randomUUID();
  onTestFinished(async () => {
    forgetUserKey(owner);
    await db.delete(jobs).where(eq(jobs.userId, owner));
    await db.delete(profiles).where(eq(profiles.id, profileId));
    await db.delete(userKeys).where(eq(userKeys.userId, owner));
  });
  await db.insert(reports).values({
    id: reportId,
    profileId,
    sourceKind: "pdf",
    status: "paused",
  });
  const usage = reportUsage();
  usage.extract.inputTokens = 100_000;
  await db.insert(jobs).values({
    userId: owner,
    kind: "process_report",
    status: "paused_budget",
    payload: { userId: owner, reportId },
    usage,
    ...usageTotals(usage),
  });
  const cost = stepCostCents(usage.extract);
  expect(await userCostCentsLastDay(owner)).toBeCloseTo(cost, 8);

  await deleteReport(owner, reportId);

  expect(await db.$count(reports, eq(reports.id, reportId))).toBe(0);
  expect(await userCostCentsLastDay(owner)).toBeCloseTo(cost, 8);
});
