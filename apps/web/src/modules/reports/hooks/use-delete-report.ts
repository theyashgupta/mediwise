import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteReport } from "../api";

/**
 * Deletes a report and refreshes the credit balance and remaining report queries.
 *
 * @remarks
 * Refetching the deleted report would flash a 404 before the page navigates away.
 */
export function useDeleteReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteReport,
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: ["reports", id], exact: true });
      return Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["reports"],
          predicate: (query) => query.queryKey[1] !== id,
        }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
      ]);
    },
  });
}
