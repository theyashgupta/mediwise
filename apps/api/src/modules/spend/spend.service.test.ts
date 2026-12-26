import { expect, test, vi } from "vitest";
import { runPaidCall } from "./spend.service.js";

vi.mock("./spend.repo.js", () => ({}));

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
