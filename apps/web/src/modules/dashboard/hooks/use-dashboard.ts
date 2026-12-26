import { useQuery } from "@tanstack/react-query";
import { getDashboard, getDashboardStatus } from "../api";
import type { Dashboard } from "../types";

/**
 * Loads the dashboard for one profile.
 *
 * @remarks
 * Polling the count avoids reloading the full history while the same reads continue.
 */
export function useDashboard(profileId: string | undefined) {
  const queryKey = ["dashboard", profileId];
  const dashboard = useQuery({
    queryKey,
    queryFn: () => getDashboard(profileId ?? ""),
    enabled: Boolean(profileId),
  });
  useQuery({
    queryKey: ["dashboard-status", profileId],
    enabled: (dashboard.data?.processingCount ?? 0) > 0,
    refetchInterval: 5_000,
    queryFn: async ({ client }) => {
      const status = await getDashboardStatus(profileId ?? "");
      const cached = client.getQueryData<Dashboard>(queryKey);
      if (cached && cached.processingCount !== status.processingCount) {
        void client.invalidateQueries(
          { predicate: (query) => query.queryKey[0] !== "dashboard-status" },
          { cancelRefetch: false },
        );
      }
      return status;
    },
  });
  return dashboard;
}
