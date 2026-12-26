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

test("Sign-in deletion succeeds when both Supabase requests take two seconds each.", async () => {
  deleteUser.mockImplementationOnce(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 2000));
    await new Promise<void>((resolve) => setTimeout(resolve, 2000));
    return { error: null };
  });
  const request = deleteSignIn("owner");
  await vi.advanceTimersByTimeAsync(4000);
  await expect(request).resolves.toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

test("A stalled sign-in deletion fails after six seconds.", async () => {
  deleteUser.mockReturnValueOnce(new Promise(() => {}));
  const settled = vi.fn();
  const request = deleteSignIn("owner").then(settled);
  await vi.advanceTimersByTimeAsync(5999);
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
