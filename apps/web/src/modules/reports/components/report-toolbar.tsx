import { Link } from "@tanstack/react-router";
import {
  CalendarClock,
  CirclePause,
  EllipsisVertical,
  FileDown,
  GitCompareArrows,
  LoaderCircle,
  MessagesSquare,
  Pencil,
  Trash2,
} from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { useAfterMenuClose } from "@/common/hooks/use-after-menu-close";
import { useT } from "@/common/hooks/use-locale";
import { GlassButton } from "@/common/components/surface/glass";
import { IconAction } from "@/common/components/icon-action";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ReportStatusBadge } from "./report-status-badge";
import { formatReportDate } from "../config/report";
import { inProgress } from "../config/status";
import type { ReportDetail } from "../types";

type ReportToolbarProps = {
  detail: ReportDetail;
  reportId: string;
  assistantOn: boolean;
  title: ReactNode;
  share: ReactNode;
  focusTitleRef: RefObject<boolean>;
  onRename: () => void;
  onDelete: () => void;
};

export function ReportToolbar({
  detail,
  reportId,
  assistantOn,
  title,
  share,
  focusTitleRef,
  onRename,
  onDelete,
}: ReportToolbarProps) {
  const t = useT();
  const deleteReport = useAfterMenuClose(onDelete);
  const { header, status } = detail;
  const description = [
    (header.titleEdited || !header.title) && formatReportDate(header.collectedAt, detail.createdAt),
    detail.labs.length > 0 && t.report.labs(detail.labs),
  ]
    .filter(Boolean)
    .join(" · ");

  const tools = (
    <>
      {status === "done" && (
        <IconAction label={t.report.compare} asChild>
          <Link to="/compare" search={{ b: reportId }} data-testid="report-compare-link">
            <GitCompareArrows aria-hidden />
          </Link>
        </IconAction>
      )}
      {status === "done" && (
        <IconAction label={t.report.export} asChild>
          <Link
            to="/reports/$reportId/export"
            params={{ reportId }}
            target="_blank"
            data-testid="report-export-link"
          >
            <FileDown aria-hidden />
          </Link>
        </IconAction>
      )}
      {status === "done" && share}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconAction label={t.shell.moreActions} data-testid="overflow-menu">
            <EllipsisVertical aria-hidden />
          </IconAction>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-auto"
          onCloseAutoFocus={(event) => {
            if (!focusTitleRef.current) return deleteReport.onCloseAutoFocus();
            focusTitleRef.current = false;
            event.preventDefault();
            document.getElementById("report-title")?.focus();
          }}
        >
          <DropdownMenuItem
            className="min-h-11 md:min-h-8"
            data-testid="report-rename"
            onSelect={() => {
              focusTitleRef.current = true;
              onRename();
            }}
          >
            <Pencil aria-hidden />
            {t.report.rename.open}
          </DropdownMenuItem>
          {status !== "processing" && (
            <DropdownMenuItem
              variant="destructive"
              className="min-h-11 md:min-h-8"
              data-testid="report-delete"
              onSelect={deleteReport.onSelect}
            >
              <Trash2 aria-hidden />
              {t.report.delete}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );

  return (
    <>
      <header className="@container mb-8 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 sm:items-start">
        <div className="col-span-2 min-w-0 sm:col-span-1">{title}</div>
        {description && (
          <p className="min-w-0 text-sm text-muted-foreground @max-[17rem]:col-span-2 sm:col-start-1 sm:row-start-2 sm:text-base">
            {description}
          </p>
        )}
        <div
          className="col-start-2 row-start-2 flex flex-wrap gap-1 justify-self-end @max-[17rem]:col-span-2 @max-[17rem]:col-start-1 @max-[17rem]:row-start-auto @max-[17rem]:justify-self-start sm:row-start-1"
          data-testid="page-tools"
        >
          {tools}
        </div>
      </header>
      {(status !== "done" || assistantOn) && (
        <div className="mb-8 flex flex-wrap gap-2">
          {status !== "done" && (
            <span data-testid="report-status">
              <ReportStatusBadge status={status} />
            </span>
          )}
          {status === "done" && assistantOn && (
            <GlassButton asChild className="h-auto min-h-9 max-w-full py-1.5 whitespace-normal">
              <Link to="/ask" search={{ report: reportId }} data-testid="report-ask-link">
                <MessagesSquare aria-hidden />
                {t.assistant.askReport}
              </Link>
            </GlassButton>
          )}
        </div>
      )}
      {header.dateAmbiguous && (
        <p
          className="flex items-start gap-3 text-sm text-muted-foreground"
          data-testid="report-date-ambiguous"
        >
          <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t.report.dateAmbiguous}
        </p>
      )}
      {status === "paused" && (
        <p className="flex items-center gap-3 text-muted-foreground">
          <CirclePause className="size-5" aria-hidden />
          {t.report.paused}
        </p>
      )}
      {inProgress(status) && status !== "paused" && (
        <p className="flex items-center gap-3 text-muted-foreground">
          <LoaderCircle className="size-5 animate-spin" aria-hidden />
          {t.report.reading}
        </p>
      )}
    </>
  );
}
