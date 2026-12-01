/** @vitest-environment jsdom */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { messages } from "@/config/messages";
import { familyNetwork, renderApp, resetApp } from "@/test/render-app";

vi.setConfig({ testTimeout: 15_000 });

const text = messages.en.trends;
const common = messages.en.common;

const marker = (i: number) => ({
  markerKey: `marker_${i}`,
  name: `Marker ${String(i).padStart(2, "0")}`,
  shortName: null,
  category: i % 2 ? "lipids" : "kidney",
  unit: "mg/dL",
  precision: 0,
  points: [{ value: 100 }, { value: 100 + i }],
  labCount: 1,
  latestStatus: i === 1 ? "risk" : "optimal",
  change: { absolute: i, percent: i },
  direction: i === 1 ? "worsening" : "stable",
  calibratedRange: null,
  suggestion: "Ask your doctor before you act on this.",
});

const watch = (i: number) => ({
  markerKey: `marker_${i}`,
  name: `Watch ${i}`,
  date: "2025-03-29",
  value: 120,
  unit: "mg/dL",
  precision: 0,
  status: "risk",
  previous: { value: 100, date: "2024-03-09" },
  direction: "worsening",
});

const markers = Array.from({ length: 12 }, (_, i) => marker(i + 1));

function network() {
  familyNetwork({
    "GET /trends": () => ({
      reportCount: 2,
      categories: [
        { key: "lipids", label: "Cholesterol and lipids" },
        { key: "kidney", label: "Kidney" },
      ],
      markers,
      attention: [1, 2, 3, 4, 5].map(watch),
    }),
  });
}

afterEach(resetApp);

test("the trends list shows 10 rows without suggestions, and Show all reveals the rest in the same order", async () => {
  network();
  await renderApp("/trends");

  expect(await screen.findByText(text.list.facts(12, 2))).toBeTruthy();
  expect(await screen.findAllByTestId("trend-row")).toHaveLength(10);
  expect(screen.queryByText("Ask your doctor before you act on this.")).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: common.showAll(12) }));

  const names = screen
    .getAllByTestId("trend-row")
    .map((row) => row.querySelector("span > span")?.textContent);
  expect(names).toEqual(markers.toReversed().map((item) => item.name));
});

test("Keep an eye on shows 3 rows with one status badge each, and Show all reveals the rest", async () => {
  network();
  await renderApp("/trends");

  const rows = await screen.findAllByTestId("watch-row");
  const first = rows[0]!;
  expect(rows).toHaveLength(3);
  expect(within(first).getAllByText(common.status.risk)).toHaveLength(1);
  expect(within(first).getByText(/Worsening, \+20 since/)).toBeTruthy();

  await userEvent.click(screen.getByRole("button", { name: common.showAll(5) }));
  expect(screen.getAllByTestId("watch-row")).toHaveLength(5);
});

test("on a phone the Filter button counts the active filters and its sheet holds every filter", async () => {
  network();
  await renderApp("/trends?direction=worsening&category=lipids");

  const button = await screen.findByTestId("trend-filters");
  expect(button.textContent).toContain(text.controls.active(2));
  expect(screen.queryByTestId("trend-category-all")).toBeNull();

  await userEvent.click(button);
  const sheet = await screen.findByRole("dialog");
  expect(within(sheet).getByTestId("trend-category-lipids").getAttribute("aria-pressed")).toBe(
    "true",
  );
  expect(within(sheet).getByTestId("trend-direction-worsening").getAttribute("aria-pressed")).toBe(
    "true",
  );
  expect(within(sheet).getByTestId("trend-sort-change")).toBeTruthy();

  await userEvent.click(within(sheet).getByTestId("trend-status-risk"));
  expect(window.location.search).toContain("status=risk");
  expect(await within(sheet).findByRole("button", { name: text.controls.show(1) })).toBeTruthy();

  await userEvent.click(within(sheet).getByRole("button", { name: text.list.clearFilters }));
  expect(window.location.search).toBe("");
});
