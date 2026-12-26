import { MutationCache, QueryClient } from "@tanstack/react-query";

function markQueriesStale() {
  void queryClient.invalidateQueries({ refetchType: "none" });
  void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000 } },
  mutationCache: new MutationCache({
    onSuccess: markQueriesStale,
    onError: markQueriesStale,
  }),
});
