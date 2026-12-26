import { eq, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { expect, onTestFinished, test } from "vitest";
import { db } from "../../db/client.js";
import { jobs } from "../../db/schema.js";
import { reportUsage } from "../extraction/index.js";
import { userCostCentsLastDay } from "./spend.service.js";

function jobFor() {
  const userId = randomUUID();
  onTestFinished(async () => {
    await db.delete(jobs).where(eq(jobs.userId, userId));
  });
  return { userId, kind: "process_report", payload: {}, status: "done" } as const;
}

test("a user with no jobs has no cost in the last day", async () => {
  expect(await userCostCentsLastDay(randomUUID())).toBe(0);
});

test("a job without usage or token totals adds no cost", async () => {
  const job = jobFor();
  await db.insert(jobs).values({ ...job, usage: null });
  expect(await userCostCentsLastDay(job.userId)).toBe(0);
});

test("only the user's jobs updated in the last 24 hours contribute to the cost", async () => {
  const job = jobFor();
  const other = jobFor();
  const usage = reportUsage();
  usage.extract.model = "claude-haiku-5-5";
  usage.extract.inputTokens = 100_000;
  usage.map.model = "claude-sonnet-5-5";
  usage.map.outputTokens = 125;
  const excluded = reportUsage();
  excluded.extract.model = "claude-haiku-5-5";
  excluded.extract.inputTokens = 1_000_000;
  const older = sql`now() - interval '24 hours 1 minute'`;
  await db.insert(jobs).values([
    { ...job, usage, createdAt: older, updatedAt: sql`now() - interval '23 hours 59 minutes'` },
    { ...job, usage, status: "failed" },
    { ...job, usage: excluded, createdAt: older, updatedAt: older },
    { ...other, usage: excluded, payload: { userId: job.userId } },
  ]);

  expect(await userCostCentsLastDay(job.userId)).toBeCloseTo(2.25, 6);
});
