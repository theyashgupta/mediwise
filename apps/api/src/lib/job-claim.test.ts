import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ClaimLostError } from "../common/errors.js";
import { assertJobClaim, jobClaim } from "./job-claim.js";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

test.each(["paid", "write"] as const)("%s proceeds outside a job", async (purpose) => {
  await expect(assertJobClaim(purpose)).resolves.toBeUndefined();
});

test.each(["paid", "write"] as const)("%s stops immediately on a lost claim", async (purpose) => {
  const renew = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);

  await expect(jobClaim.run(renew, () => assertJobClaim(purpose))).rejects.toBeInstanceOf(
    ClaimLostError,
  );
  expect(renew).toHaveBeenCalledTimes(1);
});

test("a paid call proceeds without retrying a failed renewal", async () => {
  const renew = vi.fn().mockRejectedValue(new Error("Renewal unavailable"));

  await expect(jobClaim.run(renew, () => assertJobClaim("paid"))).resolves.toBeUndefined();
  expect(renew).toHaveBeenCalledTimes(1);
});

test("a write proceeds when the second renewal succeeds", async () => {
  const renew = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValue(true);

  const write = jobClaim.run(renew, () => assertJobClaim("write"));
  await vi.runAllTimersAsync();
  await expect(write).resolves.toBeUndefined();
  expect(renew.mock.calls).toEqual([["write"], ["write"]]);
});

test("a write retries after one then two seconds and proceeds on the third renewal", async () => {
  const start = Date.now();
  const attempts: number[] = [];
  const renew = async () => {
    attempts.push(Date.now() - start);
    if (attempts.length < 3) throw new Error("Offline");
    return true;
  };

  const write = jobClaim.run(renew, () => assertJobClaim("write"));
  const result = Promise.allSettled([write]);
  await vi.runAllTimersAsync();

  expect(attempts).toEqual([0, 1000, 3000]);
  expect(await result).toEqual([{ status: "fulfilled", value: undefined }]);
});

test("a write stops after three renewal errors", async () => {
  const renew = vi.fn().mockRejectedValue(new Error("Renewal unavailable"));

  const stopped = expect(jobClaim.run(renew, () => assertJobClaim("write"))).rejects.toThrow();
  await vi.runAllTimersAsync();
  await stopped;
  expect(renew).toHaveBeenCalledTimes(3);
});

test("a write stops if the second renewal reports a lost claim", async () => {
  const renew = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValue(false);

  const write = jobClaim.run(renew, () => assertJobClaim("write"));
  const stopped = expect(write).rejects.toBeInstanceOf(ClaimLostError);
  await vi.runAllTimersAsync();
  await stopped;
  expect(renew).toHaveBeenCalledTimes(2);
});
