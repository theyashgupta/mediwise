import { expect, test, vi } from "vitest";
import { ClaimLostError } from "../common/errors.js";
import { assertJobClaim, jobClaim } from "./job-claim.js";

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

  await expect(jobClaim.run(renew, () => assertJobClaim("write"))).resolves.toBeUndefined();
  expect(renew.mock.calls).toEqual([["write"], ["write"]]);
});

test("a write stops after two renewal errors", async () => {
  const renew = vi.fn().mockRejectedValue(new Error("Renewal unavailable"));

  await expect(jobClaim.run(renew, () => assertJobClaim("write"))).rejects.toThrow();
  expect(renew).toHaveBeenCalledTimes(2);
});

test("a write stops if the second renewal reports a lost claim", async () => {
  const renew = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValue(false);

  await expect(jobClaim.run(renew, () => assertJobClaim("write"))).rejects.toBeInstanceOf(
    ClaimLostError,
  );
  expect(renew).toHaveBeenCalledTimes(2);
});
