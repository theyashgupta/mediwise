import { expect, test, vi } from "vitest";
import { runPaidCall } from "./spend.service.js";

vi.mock("./spend.repo.js", () => ({}));

test("a queued call runs after the previous call fails", async () => {
  const gate = Promise.withResolvers<void>();
  const first = runPaidCall("alice", () => gate.promise);
  const next = vi.fn(async () => "done");
  const second = runPaidCall("alice", next);

  await Promise.resolve();
  expect(next).not.toHaveBeenCalled();
  gate.reject(new Error("Save failed"));
  await expect(first).rejects.toThrow("Save failed");
  await expect(second).resolves.toBe("done");
});

test("another account can finish a paid call while the first account waits", async () => {
  const gate = Promise.withResolvers<void>();
  const first = runPaidCall("alice", () => gate.promise);
  const second = runPaidCall("bob", async () => "done");

  await expect(second).resolves.toBe("done");
  gate.resolve();
  await first;
});
