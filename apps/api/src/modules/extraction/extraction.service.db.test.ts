import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { AppError, ReadStoppedError } from "../../common/errors.js";
import { db } from "../../db/client.js";
import { jobs } from "../../db/schema.js";
import { claudeUser } from "../../lib/claude-user.js";
import { userDailyCostCapCents } from "../spend/index.js";
import { callTool, withJobRead } from "./extraction.service.js";
import { reportUsage, type StepUsage } from "./extraction.usage.js";

const edge = vi.hoisted(() => ({ create: vi.fn() }));

vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create: edge.create } },
}));

beforeEach(() => {
  edge.create.mockReset();
});

const limitMessage = "You reached your limit for reading reports today. Try again tomorrow.";
const unreadable = "We could not read this report. Upload clearer photos or a smaller PDF.";

function read(step: StepUsage) {
  return callTool(
    { name: "record", input_schema: { type: "object" } },
    "Use record.",
    [{ type: "text", text: "Test panel" }],
    step,
  );
}

async function expectStopped(call: Promise<unknown>, message: string) {
  await expect(call).rejects.toBeInstanceOf(ReadStoppedError);
  await expect(call).rejects.not.toBeInstanceOf(AppError);
  await expect(call).rejects.toMatchObject({ message });
}

async function storedRead(cents: number, userId = randomUUID()) {
  const usage = reportUsage();
  usage.extract.model = "claude-sonnet-5-5";
  usage.extract.outputTokens = cents * 1_000;
  onTestFinished(async () => {
    await db.delete(jobs).where(eq(jobs.userId, userId));
  });
  const jobId = randomUUID();
  await db.insert(jobs).values({
    id: jobId,
    userId,
    kind: "process_report",
    payload: { userId },
    status: "running",
    attempts: 2,
    usage,
  });
  return { userId, usage, jobId };
}

test("a job at the daily limit stops before the first Claude request", async () => {
  const { userId } = await storedRead(userDailyCostCapCents);
  const usage = reportUsage();
  await expectStopped(
    withJobRead(userId, usage, () => read(usage.extract)),
    limitMessage,
  );
  expect(edge.create).not.toHaveBeenCalled();
});

function respondWithRecord(outputTokens: number) {
  edge.create.mockResolvedValue({
    stop_reason: "tool_use",
    content: [{ type: "tool_use", name: "record", input: { ok: true } }],
    usage: { input_tokens: 10, output_tokens: outputTokens },
  });
}

test("a job checks for new spending by the same user before each call", async () => {
  const userId = randomUUID();
  const usage = reportUsage();
  respondWithRecord(5);

  await withJobRead(userId, usage, async () => {
    await expect(read(usage.extract)).resolves.toEqual({ ok: true });
    await storedRead(userDailyCostCapCents, userId);
    await expectStopped(read(usage.map), limitMessage);
  });
  expect(edge.create).toHaveBeenCalledTimes(1);
});

test("a retry counts stored usage once and stops the next step over the limit", async () => {
  const { userId, usage, jobId } = await storedRead(userDailyCostCapCents - 0.5);
  respondWithRecord(600);

  await withJobRead(
    userId,
    usage,
    async () => {
      await expect(read(usage.extract)).resolves.toEqual({ ok: true });
      await expectStopped(read(usage.map), limitMessage);
    },
    { jobId },
  );
  expect(edge.create).toHaveBeenCalledTimes(1);
});

test.each(["refusal", "max_tokens"])("a %s stops a job read on the first call", async (reason) => {
  const usage = reportUsage();
  edge.create.mockResolvedValue({
    stop_reason: reason,
    content: [],
    usage: { input_tokens: 10, output_tokens: 5 },
  });
  await expectStopped(
    withJobRead(randomUUID(), usage, () => read(usage.extract)),
    unreadable,
  );
  expect(edge.create).toHaveBeenCalledTimes(1);
});

test("a network failure still reaches the worker as a retryable error", async () => {
  const usage = reportUsage();
  const error = new Error("Connection lost");
  edge.create.mockRejectedValue(error);
  await expect(withJobRead(randomUUID(), usage, () => read(usage.extract))).rejects.toBe(error);
});

test.each([
  ["refusal", "Claude declined the record call"],
  ["max_tokens", "The record call ran past 16000 output tokens"],
])("outside a job, %s remains a plain error even at the daily limit", async (reason, message) => {
  const { userId, usage } = await storedRead(userDailyCostCapCents);
  edge.create.mockResolvedValue({
    stop_reason: reason,
    content: [],
    usage: { input_tokens: 10, output_tokens: 5 },
  });

  const call = claudeUser.run(userId, () => read(usage.extract));
  await expect(call).rejects.toMatchObject({ message });
  await expect(call).rejects.not.toBeInstanceOf(ReadStoppedError);
  await expect(call).rejects.not.toBeInstanceOf(AppError);
  expect(edge.create).toHaveBeenCalledTimes(1);
});
