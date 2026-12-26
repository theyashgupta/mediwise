import { z } from "zod";
import type { ReportUsage } from "../modules/extraction/index.js";
import { chargeReport, refundReport } from "../modules/credits/index.js";
import {
  failReport,
  pauseReport,
  processReport,
  reportReadState,
} from "../modules/reports/index.js";
import type { JobClaim } from "./jobs.repo.js";

const payloadSchema = z.object({ reportId: z.uuid(), operatorRetry: z.literal(true).optional() });

/** Retries and resumed jobs reuse the original debit. */
export async function handleProcessReport(
  payload: unknown,
  usage: ReportUsage,
  claim?: JobClaim,
  saveUsage?: () => Promise<void>,
) {
  const { reportId, operatorRetry } = payloadSchema.parse(payload);
  const charged = await chargeReport(reportId, "job");
  if (charged === "skipped") return;
  if (
    !charged ||
    !(await processReport(reportId, usage, false, "job", operatorRetry, claim, saveUsage))
  ) {
    await refundReport(reportId, claim);
  }
}

export async function failProcessReport(payload: unknown, error: unknown, claim?: JobClaim) {
  const parsed = payloadSchema.safeParse(payload);
  if (parsed.success) await failReport(parsed.data.reportId, error, claim);
}

export async function pauseProcessReport(payload: unknown, claim?: JobClaim) {
  const parsed = payloadSchema.safeParse(payload);
  if (parsed.success) await pauseReport(parsed.data.reportId, claim);
}

export async function processReportState(payload: unknown) {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) return "pending" as const;
  return reportReadState(parsed.data.reportId);
}

export async function finishedProcessReport(payload: unknown) {
  return (await processReportState(payload)) === "done";
}
