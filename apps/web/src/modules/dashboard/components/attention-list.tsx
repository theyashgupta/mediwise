import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { CappedList } from "@/common/components/capped-list";
import { Section } from "@/common/components/section";
import { StatusBadge } from "@/common/components/status-badge";
import { useT } from "@/common/hooks/use-locale";
import { formatPlainDate } from "@/common/utils/date";
import { Button } from "@/common/components/controls/button";
import { formatDelta } from "@/modules/markers";
import { MarkerValue, markerLink, studiesLink } from "@/modules/reports";
import { type AttentionFilter, attentionFilters, matchesFilter } from "../config/attention-filter";
import type { AttentionItem } from "../types";
import { TrendsLink } from "./trends-link";

type AttentionListProps = {
  items: AttentionItem[];
  first: number;
};

const dateOptions = { day: "numeric", month: "short", year: "numeric" } as const;

function AttentionRow({ item }: { item: AttentionItem }) {
  const text = useT().dashboard.attention;
  const date = formatPlainDate(item.date, dateOptions);
  const change =
    item.kind === "marker" && item.previous
      ? text.change(
          formatDelta(item.value, item.previous.value, item.precision),
          formatPlainDate(item.previous.date, dateOptions),
        )
      : undefined;
  const worsening = item.kind === "marker" && item.direction === "worsening";
  const detail =
    item.kind === "alert" ? text.study : worsening && change ? text.worsening(change) : change;
  return (
    <Link
      {...(item.kind === "marker"
        ? markerLink(item.reportId, item.markerKey)
        : studiesLink(item.reportId))}
      data-testid="attention-row"
      className="flex min-h-14 items-center gap-3 py-3 pr-3 pl-4 transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset lg:gap-4"
    >
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 lg:gap-x-4">
        <span className="min-w-0 flex-1 basis-24">
          <span className="line-clamp-2 font-medium break-words">{item.name}</span>
          <span className="block text-sm break-words text-muted-foreground">
            {date}
            {detail && ` · ${detail}`}
          </span>
        </span>
        <span className="ml-auto flex max-w-full shrink-0 flex-col items-end gap-1 lg:flex-row lg:items-center lg:gap-4">
          {item.kind === "marker" && (
            <MarkerValue
              value={item.value}
              valueText={null}
              unit={item.unit}
              precision={item.precision}
              className="text-right text-sm whitespace-normal"
            />
          )}
          <StatusBadge status={item.kind === "alert" ? "risk" : item.status} />
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}

export function AttentionList({ items, first }: AttentionListProps) {
  const t = useT();
  const text = t.dashboard.attention;
  const [picked, setFilter] = useState<AttentionFilter>("all");
  const filterable = items.length > first;
  const filter = filterable ? picked : "all";
  const shown = items.filter((item) => matchesFilter(item, filter));
  return (
    <Section id="needs-attention" title={text.title} count={items.length} action={<TrendsLink />}>
      {items.length === 0 ? (
        <p className="rounded-xl border bg-card p-4 text-muted-foreground">{text.none}</p>
      ) : (
        <div className="space-y-3">
          {filterable && (
            <div role="group" aria-label={text.filter} className="flex flex-wrap gap-2">
              {attentionFilters.map((key) => (
                <Button
                  key={key}
                  size="sm"
                  variant={filter === key ? "secondary" : "ghost"}
                  aria-pressed={filter === key}
                  data-testid={`attention-filter-${key}`}
                  onClick={() => setFilter(key)}
                >
                  {text.filters[key]}
                </Button>
              ))}
            </div>
          )}
          {shown.length === 0 ? (
            <p className="rounded-xl border bg-card p-4 text-muted-foreground">
              {text.noneInFilter}
            </p>
          ) : (
            <CappedList
              items={shown}
              first={first}
              itemKey={(item) => `${item.kind}-${item.markerKey ?? item.name}`}
              className="overflow-hidden rounded-xl border bg-card"
            >
              {(item) => <AttentionRow item={item} />}
            </CappedList>
          )}
          <p className="text-sm text-muted-foreground">{text.source}</p>
        </div>
      )}
    </Section>
  );
}
