import { MutationCache, type MutationMeta, QueryClient } from "@tanstack/react-query";

function markQueriesStale(meta: MutationMeta | undefined) {
  void queryClient.invalidateQueries({ refetchType: "none" });
  if (meta?.skipDashboardRefetch !== true) {
    void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
  }
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000 } },
  mutationCache: new MutationCache({
    onSuccess: (_data, _variables, _result, mutation) => markQueriesStale(mutation.meta),
    onError: (_error, _variables, _result, mutation) => markQueriesStale(mutation.meta),
  }),
});
