import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query";
import { getReport, getReports } from "../api";
import { inProgress } from "../config/status";
import type { ReportSummary } from "../types";

async function invalidateIfReportFinished(
  client: QueryClient,
  previous: ReportSummary[] | undefined,
  current: ReportSummary[],
) {
  if (!previous) return;
  const pending = new Set(previous.filter((row) => inProgress(row.status)).map((row) => row.id));
  if (current.some((row) => pending.has(row.id) && !inProgress(row.status))) {
    await client.invalidateQueries({ refetchType: "none" });
  }
}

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
      await invalidateIfReportFinished(
        client,
        cached?.pages.flatMap((old) => old.items),
        page.items,
      );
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

let reportListRun = 0;

export function useAllReports(profileId: string | undefined) {
  const query = useQuery({
    queryKey: ["reports", "list", profileId, "all"],
    queryFn: async ({ client, queryKey }) => {
      if (!profileId) return { items: [], complete: true };
      const run = ++reportListRun;
      let page = await getReports(profileId);
      const result = { items: [...page.items], complete: true };
      const cached = client.getQueryData<typeof result>(queryKey);
      while (page.nextCursor !== null) {
        const cursor = page.nextCursor;
        try {
          page = cached?.complete
            ? await getReports(profileId, cursor)
            : await client.fetchQuery({
                queryKey: [...queryKey, run, cursor],
                queryFn: () => getReports(profileId, cursor),
                retry: client.getDefaultOptions().queries?.retry ?? 3,
                staleTime: 0,
                gcTime: 0,
              });
        } catch (error) {
          if (cached?.complete) throw error;
          result.complete = false;
          break;
        }
        result.items.push(...page.items);
      }
      await invalidateIfReportFinished(client, cached?.items, result.items);
      return result;
    },
    enabled: Boolean(profileId),
    refetchInterval: (query) =>
      query.state.data?.items.some((item) => inProgress(item.status)) ? 10_000 : false,
  });

  return {
    data: query.data?.items,
    failed: query.data ? !query.data.complete : query.errorUpdateCount > 0,
    refetch: () => query.refetch(),
  };
}

const waitStart = new WeakMap<object, number>();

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
    refetchInterval: (query) => {
      const { data, dataUpdateCount } = query.state;
      if (!data || !inProgress(data.status)) {
        waitStart.set(query, dataUpdateCount);
        return false;
      }
      return dataUpdateCount - (waitStart.get(query) ?? 0) < 10 ? 500 : 3_000;
    },
  });
}
