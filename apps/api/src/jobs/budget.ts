import { log } from "../middleware/logger.js";
import { isOverBudget, parkJob, resumeParkedJobs } from "../modules/spend/index.js";
import { pauseProcessReport } from "./process-report.job.js";

const pauses: Record<string, (payload: unknown) => Promise<void>> = {
  process_report: pauseProcessReport,
};

let mayHaveParked = true;

/** Park before the handler to defer the debit while the paused report still counts against available credit. */
export async function parkIfOverBudget(job: { id: string; kind: string; payload: unknown }) {
  if (!(await isOverBudget())) return false;
  await parkJob(job.id);
  await pauses[job.kind]?.(job.payload);
  mayHaveParked = true;
  log.info(`worker job=${job.id} kind=${job.kind} status=paused_budget`);
  return true;
}

/** Check on the first poll so a higher cap at restart releases previously parked jobs. */
export async function resumeIfUnderBudget() {
  if (!mayHaveParked || (await isOverBudget())) return;
  await resumeParkedJobs();
  mayHaveParked = false;
}
