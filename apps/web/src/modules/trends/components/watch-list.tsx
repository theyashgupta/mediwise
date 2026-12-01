import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { memo } from "react";
import { CappedList } from "@/common/components/capped-list";
import { Section } from "@/common/components/section";
import { StatusBadge } from "@/common/components/status-badge";
import { useT } from "@/common/hooks/use-locale";
import { formatPlainDate } from "@/common/utils/date";
import { formatDelta } from "@/modules/markers";
import { MarkerValue } from "@/modules/reports";
import type { WatchItem } from "../types";

type WatchListProps = {
  items: WatchItem[];
};

const dateOptions = { day: "numeric", month: "short", year: "numeric" } as const;

function WatchRow({ item }: { item: WatchItem }) {
  const text = useT().trends.watch;
  const change =
    item.previous &&
    text.change(
      formatDelta(item.value, item.previous.value, item.precision),
      formatPlainDate(item.previous.date, dateOptions),
    );
  const detail = change && item.direction === "worsening" ? text.worsening(change) : change;
  return (
    <Link
      to="/trends/$markerKey"
      params={{ markerKey: item.markerKey }}
      data-testid="watch-row"
      className="flex min-h-14 items-center gap-3 py-3 pr-3 pl-4 transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset lg:gap-4"
    >
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-medium">{item.name}</span>
        <span className="block text-sm text-muted-foreground">
          {formatPlainDate(item.date, dateOptions)}
          {detail && ` · ${detail}`}
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1 lg:flex-row lg:items-center lg:gap-4">
        <MarkerValue
          value={item.value}
          valueText={null}
          unit={item.unit}
          precision={item.precision}
          className="text-sm"
        />
        <StatusBadge status={item.status} />
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}

export const WatchList = memo(function WatchList({ items }: WatchListProps) {
  const t = useT();
  return (
    <Section id="keep-an-eye" title={t.trends.watch.title} count={items.length}>
      {items.length === 0 ? (
        <p data-testid="watch-none" className="rounded-xl border bg-card p-4 text-muted-foreground">
          {t.trends.watch.none}
        </p>
      ) : (
        <div className="space-y-3">
          <CappedList
            items={items}
            itemKey={(item) => item.markerKey}
            className="overflow-hidden rounded-xl border bg-card"
          >
            {(item) => <WatchRow item={item} />}
          </CappedList>
          <p className="text-sm text-muted-foreground">{t.trends.watch.description}</p>
        </div>
      )}
    </Section>
  );
});
