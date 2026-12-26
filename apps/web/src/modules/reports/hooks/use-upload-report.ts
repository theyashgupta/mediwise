import { reportFilesSchema } from "@mediwise/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { getT } from "@/common/hooks/use-locale";
import { ProblemError } from "@/common/utils/problem-error";
import { createReport, deleteReport, markReportUploaded, uploadFile } from "../api";
import { toReportFile } from "./use-selected-files";

const pendingDeletes = new Set<string>();

async function deleteDraft(id: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      deleteReport(id),
      new Promise<never>((_, reject) => {
        timer = setTimeout(reject, 10_000);
      }),
    ]);
  } catch (error) {
    if (!(error instanceof ProblemError && error.status === 404)) {
      pendingDeletes.add(id);
      return;
    }
  } finally {
    clearTimeout(timer);
  }
  pendingDeletes.delete(id);
}

/**
 * Creates a report, uploads its files in parallel and confirms the upload.
 *
 * @remarks
 * Resolves with the report id. `progress` holds one 0 to 1 fraction per file, in input order.
 */
export function useUploadReport() {
  const queryClient = useQueryClient();
  const [progress, setProgress] = useState<number[]>([]);
  const upload = useMutation({
    mutationFn: async ({ profileId, files }: { profileId: string; files: File[] }) => {
      const described = reportFilesSchema.parse(files.map(toReportFile));
      setProgress(files.map(() => 0));
      if (pendingDeletes.size) await Promise.all([...pendingDeletes].map(deleteDraft));
      const { id, uploadUrls } = await createReport({ profileId, files: described });
      const controller = new AbortController();
      try {
        await Promise.all(
          files.map((file, i) => {
            const url = uploadUrls[i];
            const mime = described[i]?.mime;
            if (!url || !mime) throw new Error(getT().reports.upload.errors.failed);
            return uploadFile(url, file, mime, controller.signal, (fraction) =>
              setProgress((current) => current.with(i, fraction)),
            );
          }),
        );
      } catch (error) {
        controller.abort();
        await deleteDraft(id);
        throw error;
      }
      try {
        await markReportUploaded(id);
      } catch (error) {
        if (error instanceof ProblemError && (error.status === 403 || error.status === 409)) {
          await deleteDraft(id);
        }
        throw error;
      }
      return id;
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["reports"] }),
        queryClient.invalidateQueries({ queryKey: ["me"] }),
      ]),
  });
  return { upload, progress };
}
