import { expect, test } from "vitest";
import type { ReportHeader, TrendItem } from "../types";
import {
  activeFilterCount,
  formatChange,
  formatShortChange,
  matchesTrend,
  reportLabels,
  sortTrends,
  sparklinePoints,
  summaryLine,
  validateTrendsSearch,
} from "./trends";

const item = (name: string, percent: number | null) =>
  ({ name, change: { absolute: 1, percent } }) as TrendItem;

test("a change prints its sign, unit and percent", () => {
  expect(formatChange({ absolute: -40, percent: -25 }, 0, "mg/dL")).toBe("−40 mg/dL (−25%)");
  expect(formatChange({ absolute: 0.3, percent: null }, 1, "ratio")).toBe("+0.3");
  expect(formatChange({ absolute: 6.2, percent: 15.1 }, 0, "mg/dL")).toBe("+6.2 mg/dL (+15.1%)");
  expect(formatChange({ absolute: 0, percent: 0 }, 0, "mg/dL")).toBe("No change");
});

test("the biggest change sorts first by percent, and a change without a percent sorts last", () => {
  const sorted = sortTrends([item("A", 5), item("B", null), item("C", -30)], "change");
  expect(sorted.map((row) => row.name)).toEqual(["C", "A", "B"]);
  expect(sortTrends([item("b", 1), item("a", 2)], "name").map((row) => row.name)).toEqual([
    "a",
    "b",
  ]);
});

test("a sparkline puts the highest value at the top and a flat series in the middle", () => {
  expect(sparklinePoints([1, 3], 20, 10)).toEqual([
    { x: 2, y: 8 },
    { x: 18, y: 2 },
  ]);
  expect(sparklinePoints([5, 5], 20, 10).map((point) => point.y)).toEqual([5, 5]);
});

test("a sparkline of a small change on a large value stays nearly flat", () => {
  const [first, last] = sparklinePoints([100, 104], 64, 24).map((point) => point.y);
  expect(Math.abs(first! - last!)).toBeLessThan(2);
  const [low, high] = sparklinePoints([0, 50], 64, 24).map((point) => point.y);
  expect(low! - high!).toBe(20);
});

test("a short change prints the percent, or the full change when there is no percent", () => {
  expect(formatShortChange({ absolute: -1, percent: -20 }, 0, "g/dL")).toBe("−20%");
  expect(formatShortChange({ absolute: 0.3, percent: null }, 1, "ratio")).toBe("+0.3");
  expect(formatShortChange({ absolute: 0, percent: 0 }, 0, "mg/dL")).toBe("No change");
});

test("the filter count leaves out the category when the category row is on screen", () => {
  const search = { category: "lipids", direction: "worsening", status: "risk" } as const;
  expect(activeFilterCount(search, true)).toBe(3);
  expect(activeFilterCount(search, false)).toBe(2);
  expect(activeFilterCount({ sort: "name" }, true)).toBe(0);
});

test("the summary names a marker that was not retested only when there is one", () => {
  const summary = { improved: 12, worsened: 4, same: 60, new: 3, gone: 0 };
  expect(summaryLine(summary)).toBe("12 improved, 4 worsened, 60 same, 3 new");
  expect(summaryLine({ ...summary, gone: 2 })).toBe(
    "12 improved, 4 worsened, 60 same, 3 new, 2 not retested",
  );
});

test("two reports with one title get the file name, other reports keep their title or date", () => {
  const report = (id: string, collectedAt: string, title: string | null, fileName: string | null) =>
    ({ id, collectedAt, createdAt: `${collectedAt}T08:00:00Z`, title, fileName }) as ReportHeader;
  const labels = reportLabels([
    report("a", "2026-02-10", "10 Feb 2026 · blood panel (20 markers)", "blood.pdf"),
    report("b", "2026-02-10", "10 Feb 2026 · blood panel (20 markers)", "urine.pdf"),
    report("c", "2026-02-10", "10 Feb 2026 · ultrasound", "scan.pdf"),
    report("d", "2025-02-10", null, "old.pdf"),
  ]);
  expect(labels.get("a")).toBe("10 Feb 2026 · blood panel (20 markers), blood.pdf");
  expect(labels.get("b")).toBe("10 Feb 2026 · blood panel (20 markers), urine.pdf");
  expect(labels.get("c")).toBe("10 Feb 2026 · ultrasound");
  expect(labels.get("d")).toBe("10 Feb 2025");
});

test("the Trends filters come from the URL, and an unknown value drops out", () => {
  expect(
    validateTrendsSearch({
      category: "lipids",
      direction: "worsening",
      status: "watch",
      sort: "name",
    }),
  ).toEqual({ category: "lipids", direction: "worsening", status: "watch", sort: "name" });
  expect(
    validateTrendsSearch({ direction: "down", status: "unknown", sort: "change", category: "" }),
  ).toEqual({ category: undefined, direction: undefined, status: undefined, sort: undefined });
});

test("a trend row shows only when it passes every active filter", () => {
  const row = {
    category: "lipids",
    direction: "worsening",
    latestStatus: "watch",
  } as TrendItem;
  expect(matchesTrend(row, {})).toBe(true);
  expect(matchesTrend(row, { category: "lipids", direction: "worsening", status: "watch" })).toBe(
    true,
  );
  expect(matchesTrend(row, { direction: "worsening", status: "risk" })).toBe(false);
  expect(matchesTrend(row, { category: "kidney", direction: "worsening" })).toBe(false);
  expect(matchesTrend({ ...row, latestStatus: "unknown" }, { status: "watch" })).toBe(false);
});
