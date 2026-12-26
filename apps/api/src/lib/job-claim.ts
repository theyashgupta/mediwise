import { AsyncLocalStorage } from "node:async_hooks";
import { ClaimLostError } from "../common/errors.js";
import { errorMessage, log } from "../middleware/logger.js";

type Purpose = "paid" | "write";
export const jobClaim = new AsyncLocalStorage<(purpose: Purpose) => Promise<boolean>>();

export async function assertJobClaim(purpose: Purpose) {
  const renew = jobClaim.getStore();
  if (!renew) return;
  for (let attempt = 1; ; attempt++) {
    try {
      if (!(await renew(purpose))) throw new ClaimLostError();
      return;
    } catch (error) {
      if (error instanceof ClaimLostError || attempt === 3) throw error;
      if (purpose === "paid") {
        log.error(`callTool step=renew error=${errorMessage(error)}`);
        return;
      }
      await new Promise<void>((resolve) => setTimeout(resolve, attempt * 1000));
    }
  }
}
