import { MutationCache, QueryClient } from "@tanstack/react-query";

function markQueriesStale(): Promise<void> {
  return queryClient.invalidateQueries({ refetchType: "none" });
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000 } },
  mutationCache: new MutationCache({
    onSuccess: markQueriesStale,
    onError: markQueriesStale,
  }),
});
