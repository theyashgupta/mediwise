import { AsyncLocalStorage } from "node:async_hooks";
import { ClaimLostError } from "../common/errors.js";
import { errorMessage, log } from "../middleware/logger.js";

type Purpose = "paid" | "write";
export const jobClaim = new AsyncLocalStorage<(purpose: Purpose) => Promise<boolean>>();

export async function assertJobClaim(purpose: Purpose) {
  const renew = jobClaim.getStore();
  if (!renew) return;
  try {
    if (!(await renew(purpose))) throw new ClaimLostError();
  } catch (error) {
    if (purpose === "write" || error instanceof ClaimLostError) throw error;
    log.error(`callTool step=renew error=${errorMessage(error)}`);
  }
}
