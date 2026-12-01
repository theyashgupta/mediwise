import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { memo } from "react";
import { CappedList } from "@/common/components/capped-list";
import { useT } from "@/common/hooks/use-locale";
import { statusStyles } from "@/common/utils/status";
import { cn } from "@/lib/utils";
import { MarkerValue } from "@/modules/reports";
import { formatChange, formatShortChange } from "../config/trends";
import type { TrendItem } from "../types";
import { Sparkline } from "./sparkline";

type TrendListProps = {
  items: TrendItem[];
};

const columns =
  "grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 @2xl:grid-cols-[minmax(0,1fr)_6rem_4rem_9rem_13rem_1rem] @2xl:gap-4";

const TrendRow = memo(function TrendRow({ item }: { item: TrendItem }) {
  const t = useT();
  const latest = item.points.at(-1);
  const direction = t.trends.direction[item.direction];
  return (
    <Link
      to="/trends/$markerKey"
      params={{ markerKey: item.markerKey }}
      data-testid="trend-row"
      className={cn(
        columns,
        "min-h-14 px-4 py-3 transition-colors outline-none [contain-intrinsic-size:auto_4.5rem] [content-visibility:auto] hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset @2xl:min-h-12 @2xl:py-2 @2xl:[contain-intrinsic-size:auto_3rem]",
      )}
    >
      <span className="min-w-0">
        <span className="block font-medium break-words">{item.name}</span>
        <span className="block text-sm text-muted-foreground @2xl:hidden">
          {direction}, {formatShortChange(item.change, item.precision, item.unit)}
        </span>
      </span>
      <span className="hidden text-sm text-muted-foreground @2xl:block">{direction}</span>
      <Sparkline values={item.points.map((point) => point.value)} width={64} height={24} />
      <span className="flex min-w-24 items-center justify-end gap-1.5 text-right">
        <span
          className={cn("size-2 shrink-0 rounded-full", statusStyles[item.latestStatus].mark)}
          aria-hidden
        />
        <span className="sr-only">{t.common.status[item.latestStatus]}</span>
        <MarkerValue
          value={latest?.value ?? null}
          valueText={null}
          unit={item.unit}
          precision={item.precision}
          className="text-sm whitespace-normal"
        />
      </span>
      <span className="hidden text-right font-mono text-sm text-muted-foreground @2xl:block">
        {formatChange(item.change, item.precision, item.unit)}
      </span>
      <ChevronRight className="hidden size-4 text-muted-foreground @2xl:block" aria-hidden />
    </Link>
  );
});

export const TrendList = memo(function TrendList({ items }: TrendListProps) {
  const t = useT();
  return (
    <div className="@container overflow-hidden rounded-xl border bg-card">
      <div
        aria-hidden
        className={cn(
          columns,
          "hidden border-b px-4 py-2 text-xs font-medium text-muted-foreground @2xl:grid",
        )}
      >
        <span>{t.trends.columns.marker}</span>
        <span>{t.trends.controls.direction}</span>
        <span>{t.trends.columns.trend}</span>
        <span className="text-right">{t.trends.columns.latest}</span>
        <span className="text-right">{t.trends.columns.lastChange}</span>
      </div>
      <CappedList items={items} first={10} itemKey={(item) => item.markerKey}>
        {(item) => <TrendRow item={item} />}
      </CappedList>
    </div>
  );
});
