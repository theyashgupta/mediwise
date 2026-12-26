import { log } from "../middleware/logger.js";
import { isOverBudget, parkJob, resumeParkedJobs } from "../modules/spend/index.js";
import { finishPausedJob, type JobClaim } from "./jobs.repo.js";
import { finishedProcessReport, pauseProcessReport } from "./process-report.job.js";

const pauses: Record<string, (payload: unknown, claim: JobClaim) => Promise<void>> = {
  process_report: pauseProcessReport,
};

let mayHaveParked = true;

/** Park before the handler to defer the debit while the paused report still counts against available credit. */
export async function parkIfOverBudget(job: JobClaim & { kind: string; payload: unknown }) {
  if (!(await isOverBudget())) return false;
  if (!(await parkJob(job))) return true;
  mayHaveParked = true;
  await pauses[job.kind]?.(job.payload, job);
  if (job.kind === "process_report" && (await finishedProcessReport(job.payload))) {
    await finishPausedJob(job.id);
    return true;
  }
  log.info(`worker job=${job.id} kind=${job.kind} status=paused_budget`);
  return true;
}

/** Check on the first poll so a higher cap at restart releases previously parked jobs. */
export async function resumeIfUnderBudget() {
  if (!mayHaveParked || (await isOverBudget())) return;
  await resumeParkedJobs();
  mayHaveParked = false;
}
