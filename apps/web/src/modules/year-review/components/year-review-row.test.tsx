/** @vitest-environment jsdom */
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterContextProvider,
} from "@tanstack/react-router";
import { screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { messages } from "@/config/messages";
import { memberProfile, renderInApp, resetApp } from "@/test/render-app";
import type { YearReview } from "../types";
import { YearReviewRow } from "./year-review-row";

afterEach(resetApp);

test("the row links to the selected profile and omits zero counts", async () => {
  const router = createRouter({ routeTree: createRootRoute(), history: createMemoryHistory() });
  const from = "2025-04-01";
  const to = "2026-04-01";
  const review: YearReview = {
    from,
    to,
    reportCount: 2,
    labCount: 1,
    score: { from: null, to: null },
    intro: null,
    moved: [],
    measuredOnce: [],
    stillAtRisk: [
      {
        markerKey: "sample",
        name: "Sample",
        precision: 1,
        unit: null,
        from: { date: from, value: 12, status: "risk" },
        to: { date: to, value: 11, status: "risk" },
      },
    ],
  };
  await renderInApp(
    <RouterContextProvider router={router}>
      <YearReviewRow review={review} profileId={memberProfile.id} />
    </RouterContextProvider>,
  );
  const link = screen.getByRole("link");
  const t = messages.en.yearReview;
  expect(link.getAttribute("href")).toBe(`/year-review?profileId=${memberProfile.id}`);
  expect(link.textContent).toContain(t.card.stillAtRisk(1));
  expect(link.textContent).not.toContain(t.card.moved(0));
});
