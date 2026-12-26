import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { log } from "../../middleware/logger.js";
import { reportUsage, stepUsage, usageDifference } from "../extraction/index.js";
import { insertLostUsage, listUserJobsLastDay } from "./spend.repo.js";
import {
  atClaudeFailureLimit,
  isAtDailyCostLimit,
  recordUsage,
  runPaidCall,
  trackClaudeFailures,
} from "./spend.service.js";

vi.mock("./spend.repo.js", () => ({ insertLostUsage: vi.fn(), listUserJobsLastDay: vi.fn() }));

beforeEach(() => {
  vi.mocked(insertLostUsage).mockClear();
  vi.mocked(listUserJobsLastDay).mockReset();
});

test.each([
  { inputTokens: 0, limited: false },
  { inputTokens: 1_000_000, limited: true },
])(
  "a retried daily cost read returns $limited for $inputTokens input tokens",
  async ({ inputTokens, limited }) => {
    vi.useFakeTimers();
    onTestFinished(() => {
      vi.useRealTimers();
    });
    vi.mocked(listUserJobsLastDay)
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce([{ usage: null, inputTokens, outputTokens: 0 }]);

    const result = isAtDailyCostLimit("owner", reportUsage(), "job");
    await vi.advanceTimersByTimeAsync(999);
    expect(listUserJobsLastDay).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(vi.mocked(listUserJobsLastDay).mock.calls).toEqual([
      ["owner", "job"],
      ["owner", "job"],
    ]);
    await expect(result).resolves.toBe(limited);
  },
);

test("the second daily cost read error propagates without a third read", async () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const error = new Error("Still offline");
  vi.mocked(listUserJobsLastDay)
    .mockRejectedValueOnce(new Error("Offline"))
    .mockRejectedValue(error);

  const failed = expect(isAtDailyCostLimit("owner", reportUsage())).rejects.toBe(error);
  await vi.runAllTimersAsync();
  await failed;
  expect(listUserJobsLastDay).toHaveBeenCalledTimes(2);
});

test("only thrown Claude steps count and each failure expires after one hour", async () => {
  const hour = 3_600_000;
  const start = Date.now() - 2 * hour;
  const clock = vi.spyOn(Date, "now").mockReturnValue(start);
  onTestFinished(() => clock.mockRestore());
  const failure = new Error("Offline");
  const fail = () => trackClaudeFailures("reader", Promise.reject(failure));
  await expect(fail()).rejects.toBe(failure);
  clock.mockReturnValue(start + 1);
  for (let i = 0; i < 3; i++) await expect(fail()).rejects.toBe(failure);
  await trackClaudeFailures("reader", Promise.resolve(null));
  expect(atClaudeFailureLimit("reader")).toBe(false);
  await expect(fail()).rejects.toBe(failure);
  clock.mockReturnValue(start + hour - 1);
  expect(atClaudeFailureLimit("reader")).toBe(true);
  clock.mockReturnValue(start + hour);
  expect(atClaudeFailureLimit("reader")).toBe(false);
  await expect(fail()).rejects.toBe(failure);
  expect(atClaudeFailureLimit("reader")).toBe(true);
});

test("a translation with only an unrecorded call writes a usage row with zero tokens", async () => {
  const usage = reportUsage();
  usage.translate = {
    ...stepUsage("claude-haiku-5-5"),
    unrecordedCalls: 1,
    unrecordedInputTokens: 900,
    unrecordedOutputTokens: 16_000,
  };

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

test("a failed usage write logs unrecorded calls across all steps", async () => {
  const error = vi.spyOn(log, "error").mockImplementation(() => {});
  onTestFinished(() => error.mockRestore());
  vi.mocked(insertLostUsage).mockRejectedValueOnce(new Error("Offline"));
  const usage = reportUsage();
  usage.classify.unrecordedCalls = 1;
  usage.extract.unrecordedCalls = 2;

  await recordUsage("owner", usage);

  expect(error).toHaveBeenCalledWith(
    "spend step=lost_usage input_tokens=0 output_tokens=0 unrecorded_calls=3 error=Offline",
  );
});

test("a queued call runs after the previous call fails", async () => {
  let fail!: (error: Error) => void;
  const gate = new Promise<void>((_, reject) => {
    fail = reject;
  });
  const first = runPaidCall("alice", () => gate);
  const next = vi.fn(async () => "done");
  const second = runPaidCall("alice", next);

  await Promise.resolve();
  expect(next).not.toHaveBeenCalled();
  fail(new Error("Save failed"));
  await expect(first).rejects.toThrow("Save failed");
  await expect(second).resolves.toBe("done");
});

test("another account can finish a paid call while the first account waits", async () => {
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const first = runPaidCall("alice", () => gate);
  const second = runPaidCall("bob", async () => "done");

  await expect(second).resolves.toBe("done");
  finish();
  await first;
});

function holdAccount() {
  vi.useFakeTimers();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = runPaidCall("alice", () => gate);
  onTestFinished(async () => {
    vi.useRealTimers();
    release();
    await first;
  });
  return release;
}

test("after ten seconds the caller gets the fallback and its skipped turn never runs", async () => {
  const release = holdAccount();
  const skipped = vi.fn(async () => "paid");
  const received = vi.fn();
  const result = runPaidCall("alice", skipped, () => "engine").then(received);

  await vi.advanceTimersByTimeAsync(9_999);
  expect(received).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(received).toHaveBeenCalledExactlyOnceWith("engine");

  const later = vi.fn(async () => "later");
  const next = runPaidCall("alice", later);
  await vi.advanceTimersByTimeAsync(10_001);
  expect(later).not.toHaveBeenCalled();
  release();
  await Promise.all([result, next]);
  expect(later).toHaveBeenCalledTimes(1);
  expect(skipped).not.toHaveBeenCalled();
});

test("a turn that starts in time can run longer than ten seconds", async () => {
  const release = holdAccount();
  const fallback = vi.fn(() => "engine");
  const result = runPaidCall(
    "alice",
    () => new Promise<string>((resolve) => setTimeout(() => resolve("paid"), 11_000)),
    fallback,
  );

  await vi.advanceTimersByTimeAsync(9_999);
  release();
  await vi.advanceTimersByTimeAsync(11_001);
  await expect(result).resolves.toBe("paid");
  expect(fallback).not.toHaveBeenCalled();
});

test("a turn that starts in time passes its error to the caller", async () => {
  const release = holdAccount();
  const result = runPaidCall(
    "alice",
    async () => {
      throw new Error("Call failed");
    },
    () => "engine",
  );
  release();
  await expect(result).rejects.toThrow("Call failed");
});
