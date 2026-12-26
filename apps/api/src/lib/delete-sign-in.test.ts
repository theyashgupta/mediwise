import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { deleteSignIn } from "./delete-sign-in.js";

const deleteUser = vi.hoisted(() => vi.fn());
vi.mock("./supabase.js", () => ({ supabase: { auth: { admin: { deleteUser } } } }));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test("A stalled sign-in deletion fails after three seconds.", async () => {
  deleteUser.mockReturnValueOnce(new Promise(() => {}));
  const settled = vi.fn();
  const request = deleteSignIn("owner").then(settled);
  await vi.advanceTimersByTimeAsync(2999);
  expect(settled).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(settled).toHaveBeenCalledWith({ status: undefined, code: "request_failed" });
  await request;
  expect(vi.getTimerCount()).toBe(0);
});

test("A completed sign-in deletion clears the timeout immediately.", async () => {
  deleteUser.mockResolvedValueOnce({ error: null });
  await expect(deleteSignIn("owner")).resolves.toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});
