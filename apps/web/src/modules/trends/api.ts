import { problemError } from "@/common/utils/problem-error";
import { api, request } from "@/lib/api";
import type { ComparisonQuery } from "./types";

/**
 * Compares two reports of one profile.
 *
 * @remarks
 * A 404 returns null, so a link to a deleted report shows a message instead of an error.
 */
export async function getComparison(query: ComparisonQuery) {
  const res = await api.compare.$get({ query });
  if (res.status === 404) return null;
  if (!res.ok) throw await problemError(res);
  return res.json();
}

export async function getEarlierValues(reportId: string) {
  return request(api.compare.earlier.$get({ query: { reportId } }));
}

/**
 * Loads every point of one marker for a profile.
 *
 * @remarks
 * A 404 returns null, so the page can say the profile has no results for this marker.
 */
export async function getTrend(profileId: string, markerKey: string) {
  const res = await api.trends[":markerKey"].$get({ param: { markerKey }, query: { profileId } });
  if (res.status === 404) return null;
  if (!res.ok) throw await problemError(res);
  return res.json();
}

export async function getTrends(profileId: string) {
  return request(api.trends.$get({ query: { profileId } }));
}
