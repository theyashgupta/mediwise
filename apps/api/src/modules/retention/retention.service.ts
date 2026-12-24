import { dayMs } from "../../config/constants.js";
import { log } from "../../middleware/logger.js";
import { drainStorageDeletions } from "../storage-deletions/index.js";
import * as repo from "./retention.repo.js";

const hourMs = 60 * 60 * 1000;

let nextSweepAt = 0;

/**
 * Deletes or blanks the rows past their retention period, at most once per hour.
 *
 * @remarks
 * The next sweep time is set before the sweep, so a failed sweep waits one hour instead of running again on every poll.
 */
export async function sweepIfDue() {
  const now = Date.now();
  if (now < nextSweepAt) return;
  nextSweepAt = now + hourMs;
  const daysAgo = (days: number) => new Date(now - days * dayMs);
  const twoYearsAgo = new Date(now);
  twoYearsAgo.setUTCFullYear(twoYearsAgo.getUTCFullYear() - 2);
  try {
    const jobs = await repo.deleteFinishedJobs(daysAgo(30));
    const errors = await repo.blankJobErrors(daysAgo(7));
    const questions = await repo.deleteClearedQuestions(daysAgo(90));
    const deletions = await repo.deleteDeletionLogRows(twoYearsAgo);
    const drafts = await repo.deleteOldDrafts(new Date(now - hourMs));
    const failed = await repo.deleteEmptyFailures(daysAgo(30));
    log.info(
      `retention sweep jobs=${jobs} job_errors=${errors} questions=${questions} deletion_log=${deletions} drafts=${drafts} failed_reports=${failed}`,
    );
  } finally {
    await drainStorageDeletions();
  }
}
