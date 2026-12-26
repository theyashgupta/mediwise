import { getRouteApi, useLocation, useNavigate } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { useT } from "@/common/hooks/use-locale";
import { useCrumbLabel } from "@/common/hooks/use-crumb-label";
import { AfterFirstPaint } from "@/common/components/after-first-paint";
import { ErrorState } from "@/common/components/error-state";
import { LoadingState } from "@/common/components/loading-state";
import { ReportEpisodeContainer } from "@/modules/episodes";
import { useMe } from "@/modules/me";
import { useEntityProfile } from "@/modules/profiles";
import { DeleteReportDialog } from "../components/delete-report-dialog";
import { ReportFolds } from "../components/report-folds";
import { ReportToolbar } from "../components/report-toolbar";
import { MoveFirstList } from "../components/move-first-list";
import { ReportFailed } from "../components/report-failed";
import { ReportFiles } from "../components/report-files";
import { ReportLinks } from "../components/report-links";
import { ReportNote } from "../components/report-note";
import { ReportSummary } from "../components/report-summary";
import { ReportTitle } from "../components/report-title";
import { formatReportDate } from "../config/report";
import { useReportLinks } from "../hooks/use-report-links";
import { useReportTranslation } from "../hooks/use-report-translation";
import { useDeleteReport } from "../hooks/use-delete-report";
import { useAllReports, useReport } from "../hooks/use-reports";
import { useRetryReport } from "../hooks/use-retry-report";
import { useUpdateReportNote } from "../hooks/use-update-report-note";
import { useUpdateReportTitle } from "../hooks/use-update-report-title";
import type { MarkerFilter } from "../types";
import { SharedLinksContainer } from "./shared-links-container";
import { ShareReportContainer } from "./share-report-container";

const route = getRouteApi("/_app/reports/$reportId");

export function ReportContainer() {
  const { reportId } = route.useParams();
  const { show } = route.useSearch();
  const navigate = useNavigate();
  const t = useT();
  const report = useReport(reportId);
  useCrumbLabel(`/reports/${reportId}`, report.data?.header.title);
  const retry = useRetryReport();
  const remove = useDeleteReport();
  const saveNote = useUpdateReportNote();
  const saveTitle = useUpdateReportTitle();
  const links = useReportLinks();
  const siblings = useAllReports(report.data?.profileId);
  const assistantOn = useMe().data?.assistant.enabled ?? false;
  useEntityProfile(report.data?.profileId);
  const translation = useReportTranslation(reportId, report.data?.translation);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [renamingId, setRenamingId] = useState<string>();
  const renaming = renamingId === reportId;
  const focusTitleRef = useRef(false);
  const hash = useLocation({ select: (location) => location.hash });

  if (report.isPending) return <LoadingState variant="page" />;
  if (report.isError) {
    return <ErrorState message={t.report.loadError} onRetry={() => report.refetch()} />;
  }

  const detail = report.data;
  const { header, status } = detail;
  const filter: MarkerFilter = show ?? "all";
  const linkCandidates = (siblings.data ?? [])
    .filter(
      (item) =>
        item.status === "done" &&
        item.id !== reportId &&
        !detail.links.some((link) => link.other.id === item.id),
    )
    .map((item) => ({
      id: item.id,
      label: item.title ?? formatReportDate(item.collectedAt, item.createdAt),
    }));

  function setFilter(next: MarkerFilter) {
    void navigate({
      to: "/reports/$reportId",
      params: { reportId },
      search: next === "all" ? {} : { show: next },
      replace: true,
      resetScroll: false,
    });
  }

  function confirmDelete() {
    remove.mutate(reportId, {
      onSuccess: () => {
        toast.success(t.report.deleted);
        void navigate({ to: "/reports" });
      },
    });
  }

  const title = header.title ?? t.report.title;
  return (
    <>
      <ReportToolbar
        detail={detail}
        reportId={reportId}
        assistantOn={assistantOn}
        focusTitleRef={focusTitleRef}
        onRename={() => setRenamingId(reportId)}
        onDelete={() => {
          remove.reset();
          setConfirmingDelete(true);
        }}
        title={
          <ReportTitle
            key={`${reportId}:${title}:${renaming}`}
            title={title}
            edited={header.titleEdited}
            saving={saveTitle.isPending}
            failed={saveTitle.isError && saveTitle.variables.reportId === reportId}
            onSave={(next) => saveTitle.mutate({ reportId, title: next })}
            editing={renaming}
            onEditingChange={(editing) => setRenamingId(editing ? reportId : undefined)}
          />
        }
        share={<ShareReportContainer reportId={reportId} />}
      />
      {status === "failed" && (
        <ReportFailed
          message={report.data.error ?? t.report.readError}
          retrying={retry.isPending}
          retryError={retry.error?.message}
          onRetry={() => retry.mutate(reportId)}
        />
      )}
      {status === "done" && (
        <div className="space-y-8" data-testid="report-done">
          {(translation.translating || translation.failed) && (
            <p className="flex items-center gap-3 text-sm text-muted-foreground" role="status">
              {translation.translating && (
                <LoaderCircle className="size-4 animate-spin" aria-hidden />
              )}
              {translation.translating ? t.report.translation.writing : t.report.translation.failed}
            </p>
          )}
          {header.score !== null && <ReportSummary header={header} verdict={detail.verdict} />}
          {detail.moveFirst.length > 0 && (
            <MoveFirstList reportId={reportId} items={detail.moveFirst} />
          )}
          <AfterFirstPaint>
            <ReportFolds
              detail={detail}
              reportId={reportId}
              hash={hash}
              filter={filter}
              onFilterChange={setFilter}
              hasLinkActions={linkCandidates.length > 0 || siblings.failed}
              links={
                <ReportLinks
                  links={detail.links}
                  candidates={linkCandidates}
                  onRetry={siblings.failed ? siblings.refetch : undefined}
                  busy={links.link.isPending || links.update.isPending}
                  failed={links.link.isError || links.update.isError}
                  onUpdate={(linkId, state) => links.update.mutate({ reportId, linkId, state })}
                  onLink={(otherId, kind) => links.link.mutate({ reportId, otherId, kind })}
                />
              }
              note={
                <ReportNote
                  key={reportId}
                  note={detail.note}
                  saving={saveNote.isPending}
                  saved={saveNote.isSuccess && saveNote.variables.reportId === reportId}
                  failed={saveNote.isError && saveNote.variables.reportId === reportId}
                  onSave={(note) => saveNote.mutate({ reportId, note })}
                />
              }
              episode={
                <ReportEpisodeContainer bare reportId={reportId} profileId={detail.profileId} />
              }
            />
          </AfterFirstPaint>
        </div>
      )}
      <AfterFirstPaint>
        {status === "done" && (
          <div className="mt-12">
            <SharedLinksContainer reportId={reportId} />
          </div>
        )}
        <ReportFiles files={report.data.files} className="mt-12" />
      </AfterFirstPaint>
      <DeleteReportDialog
        open={confirmingDelete}
        deleting={remove.isPending}
        error={remove.error?.message}
        onConfirm={confirmDelete}
        onOpenChange={setConfirmingDelete}
      />
    </>
  );
}
