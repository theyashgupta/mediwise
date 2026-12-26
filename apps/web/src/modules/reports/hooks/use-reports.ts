import { type InfiniteData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getReport, getReports } from "../api";
import { inProgress } from "../config/status";

/**
 * Pages through one profile's reports, newest first.
 *
 * @remarks
 * Refetches every 10 seconds while a loaded report is still being read, so its row turns into a score.
 */
export function useReports(profileId: string | undefined) {
  return useInfiniteQuery({
    queryKey: ["reports", "list", profileId],
    queryFn: async ({ client, queryKey, pageParam }) => {
      const page = await getReports(profileId ?? "", pageParam);
      const cached = client.getQueryData<InfiniteData<typeof page>>(queryKey);
      const finished = cached?.pages.some(({ items }) =>
        items.some(
          (old) =>
            inProgress(old.status) &&
            page.items.some((row) => row.id === old.id && !inProgress(row.status)),
        ),
      );
      if (finished) await client.invalidateQueries({ refetchType: "none" });
      return page;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(profileId),
    refetchInterval: (query) =>
      query.state.data?.pages.some((page) => page.items.some((r) => inProgress(r.status)))
        ? 10_000
        : false,
  });
}

export function useAllReports(profileId: string | undefined) {
  return useQuery({
    queryKey: ["reports", "list", profileId, "all"],
    queryFn: async () => {
      if (!profileId) return [];
      let page = await getReports(profileId);
      const items = [...page.items];
      while (page.nextCursor !== null) {
        page = await getReports(profileId, page.nextCursor);
        items.push(...page.items);
      }
      return items;
    },
    enabled: Boolean(profileId),
    refetchInterval: (query) =>
      query.state.data?.some((item) => inProgress(item.status)) ? 10_000 : false,
  });
}

export function useReport(id: string) {
  return useQuery({
    queryKey: ["reports", id],
    queryFn: async ({ client, queryKey }) => {
      const report = await getReport(id);
      const cached = client.getQueryData<typeof report>(queryKey);
      if (cached && inProgress(cached.status) && !inProgress(report.status)) {
        await client.invalidateQueries({ refetchType: "none" });
      }
      return report;
    },
    refetchInterval: (query) =>
      query.state.data && inProgress(query.state.data.status) ? 3_000 : false,
  });
}
