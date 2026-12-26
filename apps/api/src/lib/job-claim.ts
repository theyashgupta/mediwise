import { AsyncLocalStorage } from "node:async_hooks";
import { ClaimLostError } from "../common/errors.js";
import { errorMessage, log } from "../middleware/logger.js";

type Purpose = "paid" | "write";
export const jobClaim = new AsyncLocalStorage<(purpose: Purpose) => Promise<boolean>>();

export async function assertJobClaim(purpose: Purpose) {
  const renew = jobClaim.getStore();
  if (!renew) return;
  let renewed: boolean;
  try {
    renewed = await renew(purpose);
  } catch (error) {
    if (error instanceof ClaimLostError) throw error;
    if (purpose === "paid") {
      log.error(`callTool step=renew error=${errorMessage(error)}`);
      return;
    }
    renewed = await renew(purpose);
  }
  if (!renewed) throw new ClaimLostError();
}
