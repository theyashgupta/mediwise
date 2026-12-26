/** @vitest-environment jsdom */
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, test } from "vitest";
import { queryClient } from "@/config/query-client";
import { fakeNetwork, memberProfile, problem, resetApp, selfProfile } from "@/test/render-app";
import type { YearReview } from "../types";
import { useWriteYearReviewIntro, useYearReview } from "./use-year-review";

afterEach(resetApp);

test("writing an intro updates only the requested profile without reloading either review", async () => {
  const review: YearReview = {
    from: "2025-11-01",
    to: "2026-08-01",
    reportCount: 3,
    labCount: 1,
    score: { from: null, to: null },
    moved: [],
    stillAtRisk: [],
    measuredOnce: [],
    intro: null,
  };
  const intro = ["This review covers three reports."];
  const requests = fakeNetwork({
    [`GET /profiles/${selfProfile.id}/year-review`]: () => problem(404),
    [`GET /profiles/${memberProfile.id}/year-review`]: () => review,
    [`POST /profiles/${memberProfile.id}/year-review/intro`]: () => ({ ...review, intro }),
  });
  const { result } = renderHook(
    () => ({
      self: useYearReview(selfProfile.id),
      member: useYearReview(memberProfile.id),
      missing: useYearReview(undefined),
      write: useWriteYearReviewIntro(),
    }),
    {
      wrapper: ({ children }) =>
        createElement(QueryClientProvider, { client: queryClient }, children),
    },
  );
  await waitFor(() => {
    expect(result.current.self.data).toBeNull();
    expect(result.current.member.data?.intro).toBeNull();
  });
  await act(async () => {
    await result.current.write.mutateAsync(memberProfile.id);
  });
  await waitFor(() => expect(result.current.member.data?.intro).toEqual(intro));
  expect(result.current.self.data).toBeNull();
  expect(result.current.missing.fetchStatus).toBe("idle");
  expect(requests).toHaveLength(3);
});
