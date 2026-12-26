import { api, request, send } from "@/lib/api";
import type { CreditFilter } from "./types";

/**
 * Loads the credit history for the filter.
 *
 * @remarks
 * The API answers 404 to every user but the admin, so it returns null and the page shows not found.
 */
export async function getCreditHistory(filter: CreditFilter) {
  const res = await api.admin.credits.$get({ query: filter });
  if (res.status === 404) return null;
  return request(res);
}

/**
 * Loads the newest failed reads.
 *
 * @remarks
 * The API answers 404 to every user but the admin, so it returns null and the page shows not found.
 */
export async function getFailedReports() {
  const res = await api.admin["failed-reports"].$get();
  if (res.status === 404) return null;
  return request(res);
}

export async function retryFailedReport(id: string) {
  return send(api.admin.reports[":id"].retry.$post({ param: { id } }));
}
