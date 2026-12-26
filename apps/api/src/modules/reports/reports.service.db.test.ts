import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeAll, expect, onTestFinished, test, vi } from "vitest";
import { env } from "../../config/env.js";
import { db } from "../../db/client.js";
import { denseHistoryReports, insertDenseHistory } from "../../db/dense-history.js";
import { reports } from "../../db/schema.js";
import { cipherFor } from "../../db/user-keys.js";
import { getMarkerDetail, translateReport } from "./reports.service.js";

const create = vi.hoisted(() => vi.fn());
vi.mock("../../lib/anthropic.js", () => ({ anthropic: { messages: { create } } }));

const dense = denseHistoryReports("2026-10-13");
const moonLabs = dense.findIndex((report) => report.labName === "Moon Labs");
const userId = randomUUID();
let ids: string[];

beforeAll(async () => {
  ({ reportIds: ids } = await insertDenseHistory(userId, dense));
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
