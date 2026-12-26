import { formatShortPlainDate } from "@/common/utils/date";

export function validateYearReviewSearch(search: Record<string, unknown>) {
  return { profileId: typeof search.profileId === "string" ? search.profileId : undefined };
}

export function formatReviewDate(date: string) {
  return formatShortPlainDate(date);
}
