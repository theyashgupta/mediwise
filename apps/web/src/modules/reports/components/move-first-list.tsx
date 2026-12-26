import { Link } from "@tanstack/react-router";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Section } from "@/common/components/section";
import { useT } from "@/common/hooks/use-locale";
import { StatusBadge } from "@/common/components/status-badge";
import { markerLink } from "../config/report";
import type { ReportDetail } from "../types";
import { MarkerValue } from "./marker-value";

type MoveFirstListProps = {
  reportId: string;
  items: ReportDetail["moveFirst"];
};

const shownFirst = 3;

function MoveFirstRow({
  reportId,
  item,
  rank,
}: {
  reportId: string;
  item: ReportDetail["moveFirst"][number];
  rank: number;
}) {
  return (
    <li>
      <Link
        {...markerLink(reportId, item.markerKey)}
        className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <span className="w-4 shrink-0 font-mono text-sm text-muted-foreground">{rank}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{item.name}</span>
          <span className="block text-sm text-muted-foreground">{item.description}</span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-1">
          <MarkerValue
            value={item.value}
            valueText={item.valueText}
            unit={item.unit}
            precision={item.precision}
          />
          <StatusBadge status={item.status} />
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}

export function MoveFirstList({ reportId, items }: MoveFirstListProps) {
  const t = useT();
  const rest = items.slice(shownFirst);
  return (
    <Section id="move-first" title={t.report.moveFirst.title}>
      <div className="overflow-hidden rounded-xl border bg-card">
        <ol className="divide-y">
          {items.slice(0, shownFirst).map((item, index) => (
            <MoveFirstRow key={item.markerKey} reportId={reportId} item={item} rank={index + 1} />
          ))}
        </ol>
        {rest.length > 0 && (
          <details className="group/more border-t">
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 text-sm font-medium text-muted-foreground transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
              <ChevronDown
                className="size-4 transition-transform duration-(--duration-fast) group-open/more:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
              {t.report.moveFirst.more(rest.length)}
            </summary>
            <ol className="divide-y border-t">
              {rest.map((item, index) => (
                <MoveFirstRow
                  key={item.markerKey}
                  reportId={reportId}
                  item={item}
                  rank={shownFirst + index + 1}
                />
              ))}
            </ol>
          </details>
        )}
      </div>
    </Section>
  );
}
