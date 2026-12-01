import { getT } from "@/common/hooks/use-locale";
import { formatValue } from "@/modules/markers";
import { formatReportDate } from "@/modules/reports";
import type {
  Change,
  Comparison,
  CompareRow,
  Direction,
  ReportHeader,
  TrendItem,
  TrendSearch,
  TrendSort,
  TrendStatus,
} from "../types";

export const directionStyles: Record<Direction, { text: string; badge: string }> = {
  improving: { text: "text-optimal", badge: "bg-optimal-soft text-optimal" },
  worsening: { text: "text-risk", badge: "bg-risk-soft text-risk" },
  stable: { text: "text-muted-foreground", badge: "bg-muted text-muted-foreground" },
};

export const verdictStyles: Record<CompareRow["verdictChange"], string> = {
  improved: "text-optimal",
  worsened: "text-risk",
  same: "text-muted-foreground",
  new: "text-foreground",
  gone: "text-muted-foreground",
};

/** Returns the unit to print, or nothing for a ratio. */
export function displayUnit(unit: string | null) {
  return unit && unit !== "ratio" ? unit : undefined;
}

/**
 * Formats a change with an explicit sign, the unit and the percent when it is known.
 *
 * @remarks
 * The change keeps at least 2 decimals, so 41.1 to 47.3 reads +6.2 even when the marker shows whole numbers.
 */
export function formatChange(change: Change, precision: number, unit: string | null) {
  const digits = Math.max(precision, 2);
  if (!change || Number(change.absolute.toFixed(digits)) === 0) return getT().markers.noChange;
  const sign = change.absolute > 0 ? "+" : "−";
  const shown = displayUnit(unit);
  const absolute = `${sign}${formatValue(Math.abs(change.absolute), digits)}${shown ? ` ${shown}` : ""}`;
  return change.percent === null
    ? absolute
    : `${absolute} (${sign}${formatValue(Math.abs(change.percent), 1)}%)`;
}

const collator = new Intl.Collator();

/**
 * Sorts trend rows by name, or by the size of the last change.
 *
 * @remarks
 * The change is compared in percent, so markers in different units rank fairly. A change without a percent sorts last.
 */
export function sortTrends(items: TrendItem[], sort: TrendSort) {
  const byName = (a: TrendItem, b: TrendItem) => collator.compare(a.name, b.name);
  if (sort === "name") return items.toSorted(byName);
  const size = (item: TrendItem) => Math.abs(item.change?.percent ?? -1);
  return items.toSorted((a, b) => size(b) - size(a) || byName(a, b));
}

/**
 * Places values on a sparkline inside a width by height box.
 *
 * @remarks
 * The vertical span is at least half the largest value, so a small change on a stable marker draws a gentle slope, not
 * a full-height one. A flat series sits in the middle of the box.
 */
export function sparklinePoints(values: number[], width: number, height: number) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, Math.max(Math.abs(min), Math.abs(max)) / 2);
  const top = (max + min) / 2 + span / 2;
  const pad = 2;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  const y = (value: number) =>
    span === 0 ? height / 2 : pad + ((top - value) / span) * (height - pad * 2);
  return values.map((value, i) => ({ x: pad + i * step, y: y(value) }));
}

/** Writes a change as its percent when it has one, else as the full change. */
export function formatShortChange(change: Change, precision: number, unit: string | null) {
  if (!change || change.percent === null || Number(change.percent.toFixed(1)) === 0) {
    return formatChange(change, precision, unit);
  }
  const sign = change.percent > 0 ? "+" : "−";
  return `${sign}${formatValue(Math.abs(change.percent), 1)}%`;
}

/** Counts the active Trends filters, without the category when the category row is on screen. */
export function activeFilterCount(search: TrendSearch, withCategory: boolean) {
  return [withCategory && search.category, search.direction, search.status].filter(Boolean).length;
}

/** Writes the one-line count of how markers changed between two reports. */
export function summaryLine(summary: Comparison["summary"]) {
  const t = getT().trends.summary;
  const parts = [
    t.improved(summary.improved),
    t.worsened(summary.worsened),
    t.same(summary.same),
    t.new(summary.new),
  ];
  if (summary.gone > 0) parts.push(t.gone(summary.gone));
  return parts.join(", ");
}

export const trendDirections: Direction[] = ["worsening", "improving", "stable"];

export const trendStatuses: TrendStatus[] = ["risk", "watch", "optimal"];

/**
 * Reads the Trends filters from the URL, so a shared link opens the same view.
 *
 * @remarks
 * An unknown value drops out, so an old or edited link never filters on a value no chip can clear.
 */
export function validateTrendsSearch(search: Record<string, unknown>): TrendSearch {
  const pick = <T extends string>(value: unknown, allowed: T[]) =>
    allowed.find((item) => item === value);
  return {
    category: typeof search.category === "string" && search.category ? search.category : undefined,
    direction: pick(search.direction, trendDirections),
    status: pick(search.status, trendStatuses),
    sort: search.sort === "name" ? "name" : undefined,
  };
}

/** Tells whether a trend row passes every active filter. */
export function matchesTrend(item: TrendItem, { category, direction, status }: TrendSearch) {
  return (
    (!category || item.category === category) &&
    (!direction || item.direction === direction) &&
    (!status || item.latestStatus === status)
  );
}

export function validateCompareSearch(search: Record<string, unknown>): { a?: string; b?: string } {
  const id = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  return { a: id(search.a), b: id(search.b) };
}

/**
 * Labels each report by its title, or its date when it has none, keyed by report id.
 *
 * @remarks
 * Two reports with one title add the name of their first file, so the picker never shows one text twice.
 */
export function reportLabels(reports: ReportHeader[]) {
  const base = new Map(
    reports.map((report) => [
      report.id,
      report.title ?? formatReportDate(report.collectedAt, report.createdAt),
    ]),
  );
  const counts = new Map<string, number>();
  for (const label of base.values()) counts.set(label, (counts.get(label) ?? 0) + 1);
  return new Map(
    reports.map((report) => {
      const label = base.get(report.id)!;
      return [
        report.id,
        counts.get(label)! > 1 && report.fileName ? `${label}, ${report.fileName}` : label,
      ];
    }),
  );
}
