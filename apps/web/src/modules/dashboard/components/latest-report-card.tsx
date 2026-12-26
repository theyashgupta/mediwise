import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { ScoreRing } from "@/common/components/score-ring";
import { useT } from "@/common/hooks/use-locale";
import { statusStyles } from "@/common/utils/status";
import { cn } from "@/lib/utils";
import { scoreChange } from "../config/score-change";
import type { LatestReport } from "../types";

type LatestReportCardProps = {
  report: LatestReport;
};

const statuses = ["risk", "watch", "optimal"] as const;

export function LatestReportCard({ report }: LatestReportCardProps) {
  const t = useT();
  const text = t.dashboard.latest;
  const tier = report.tier && t.report.summary.tiers[report.tier];
  const change = report.deltaSincePrevious && scoreChange(report.deltaSincePrevious, report.date);
  const total = statuses.reduce((sum, status) => sum + report.counts[status], 0);
  return (
    <section aria-labelledby="latest-report">
      <Link
        to="/reports/$reportId"
        params={{ reportId: report.id }}
        data-testid="latest-report-link"
        className="flex items-center gap-4 rounded-xl border bg-card p-4 transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:flex-col lg:p-6 lg:text-center"
      >
        {report.score !== null && tier && (
          <ScoreRing score={report.score} tier={tier} size="sm" className="shrink-0 lg:hidden" />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1 lg:items-center lg:gap-3">
          <h2 id="latest-report" className="text-sm text-muted-foreground max-lg:sr-only">
            {text.fallbackTitle}
          </h2>
          {report.score !== null && tier && (
            <ScoreRing score={report.score} tier={tier} size="lg" className="max-lg:hidden" />
          )}
          {change && (
            <span className="text-sm text-muted-foreground" data-testid="latest-score-change">
              {text.change(change.value, change.since)}
            </span>
          )}
          {total > 0 && (
            <ul
              aria-label={text.byStatus}
              className="flex flex-wrap gap-x-3 gap-y-1 text-sm lg:justify-center"
            >
              {statuses.map((status) => (
                <li key={status} className="flex items-center gap-1.5">
                  <span
                    className={cn("size-1.5 rounded-full", statusStyles[status].mark)}
                    aria-hidden
                  />
                  <span className="font-mono font-medium">{report.counts[status]}</span>
                  <span className="lowercase">{t.common.status[status]}</span>
                </li>
              ))}
            </ul>
          )}
          {report.coverage !== null && (
            <span className="text-xs text-muted-foreground">{text.coverage(report.coverage)}</span>
          )}
          <span className="mt-1 inline-flex h-10 w-full items-center justify-center rounded-lg border bg-background text-sm font-medium max-lg:hidden">
            {text.open}
          </span>
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground lg:hidden" aria-hidden />
      </Link>
    </section>
  );
}
