/** @vitest-environment jsdom */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { messages } from "@/config/messages";
import {
  familyNetwork,
  memberProfile,
  problem,
  renderApp,
  resetApp,
  selfProfile,
  switchProfile,
} from "@/test/render-app";

vi.setConfig({ testTimeout: 15_000 });

const trend = {
  markerKey: "tsh",
  name: "Thyroid stimulating hormone",
  category: "thyroid",
  unit: "µIU/mL",
  precision: 2,
  calibratedRange: null,
  labCount: 1,
  change: null,
  direction: "stable",
  suggestion: null,
  points: [],
};
const text = messages.en.trends.detail;
const missing = () => problem(404);

/** Serves the TSH trend per profile id, so each profile can have or lack the marker. */
function network(self: () => object | Response, member: () => object | Response) {
  return familyNetwork({
    "GET /trends": () => ({ markers: [], watch: [] }),
    "GET /trends/tsh": ({ path }) => (path.includes(memberProfile.id) ? member() : self()),
  });
}

afterEach(() => {
  resetApp();
  vi.restoreAllMocks();
});

test("switching to a profile that has the marker keeps the trend page", async () => {
  network(
    () => trend,
    () => trend,
  );
  await renderApp("/trends/tsh");
  expect(await screen.findByText(text.values(0, selfProfile.name))).toBeTruthy();

  await switchProfile(/Ravi Rao/);

  expect(await screen.findByText(text.values(0, memberProfile.name))).toBeTruthy();
  expect(window.location.pathname).toBe("/trends/tsh");
});

test("switching to a profile without the marker opens the trends list", async () => {
  network(() => trend, missing);
  await renderApp("/trends/tsh");
  expect(await screen.findByRole("heading", { name: trend.name })).toBeTruthy();

  await switchProfile(/Ravi Rao/);

  await waitFor(() => expect(window.location.pathname).toBe("/trends"));
  expect(screen.queryByText(text.emptyTitle)).toBeNull();
});

test("a direct visit to a trend with no values shows the empty state and stays", async () => {
  network(missing, () => trend);
  await renderApp("/trends/tsh");

  expect(await screen.findByText(text.emptyTitle)).toBeTruthy();
  expect(window.location.pathname).toBe("/trends/tsh");
});

test("after a direct visit with no values, switching away and back to the empty profile opens the trends list", async () => {
  network(missing, () => trend);
  await renderApp("/trends/tsh");
  expect(await screen.findByText(text.emptyTitle)).toBeTruthy();

  await switchProfile(/Ravi Rao/);
  expect(await screen.findByText(text.values(0, memberProfile.name))).toBeTruthy();
  await switchProfile(/Asha Rao/);

  await waitFor(() => expect(window.location.pathname).toBe("/trends"));
});

/** Builds one stored TSH value on `date`. */
function point(reportId: string, date: string, value: number) {
  return {
    reportId,
    labName: "Made-up Labs",
    labChange: false,
    labRange: { low: 0.4, high: 4.5 },
    calibratedRange: { low: 0.5, high: 2.5 },
    collectedAt: date,
    createdAt: `${date}T08:00:00Z`,
    value,
    status: value > 2.5 ? "watch" : "optimal",
    sameDay: [],
    linked: false,
    episode: null,
  };
}

test("a trend with a change names its direction in visible text and marks only the last point with the tick", async () => {
  const worsening = {
    ...trend,
    calibratedRange: { low: 0.5, high: 2.5 },
    change: { absolute: 1.6, percent: 76.2 },
    direction: "worsening",
    points: [point("r1", "2026-02-03", 2.1), point("r2", "2026-08-04", 3.7)],
  };
  network(
    () => worsening,
    () => worsening,
  );
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(600);
  vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(240);
  await renderApp("/trends/tsh");

  const word = await screen.findByText(messages.en.trends.direction.worsening);
  expect(word.className).not.toContain("sr-only");
  await waitFor(() => expect(screen.getAllByTestId("chart-tick")).toHaveLength(1));
});
