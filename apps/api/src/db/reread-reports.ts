import { eq } from "drizzle-orm";
import { errorMessage, log } from "../middleware/logger.js";
import { reportUsage } from "../modules/extraction/index.js";
import { processReport } from "../modules/reports/index.js";
import { recordUsage } from "../modules/spend/index.js";
import { db } from "./client.js";
import { reports } from "./schema.js";

/** Atomic replacement lets a failed re-read return to done with its old rows. */
async function rereadReports(reclassify: boolean) {
  const done = await db.select({ id: reports.id }).from(reports).where(eq(reports.status, "done"));
  let failed = 0;
  for (const { id } of done) {
    const usage = reportUsage();
    try {
      await processReport(id, usage, reclassify);
    } catch (error) {
      failed++;
      log.error(`reread report=${id} error=${errorMessage(error)}`);
      await db.update(reports).set({ status: "done" }).where(eq(reports.id, id));
    } finally {
      await recordUsage(null, usage);
    }
  }
  log.info(`reread ${done.length - failed} of ${done.length} reports, ${failed} failed`);
}

await rereadReports(!process.argv.includes("--keep-classes"));
await db.$client.end();
