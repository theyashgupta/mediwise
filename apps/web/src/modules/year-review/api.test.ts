/** @vitest-environment jsdom */
import { afterEach, expect, test } from "vitest";
import { fakeNetwork, problem, resetApp, selfProfile } from "@/test/render-app";
import { getYearReview, writeYearReviewIntro } from "./api";
import type { YearReview } from "./types";

const path = `/profiles/${selfProfile.id}/year-review`;
const review: YearReview = {
  from: "2025-02-01",
  to: "2026-02-01",
  reportCount: 2,
  labCount: 1,
  score: { from: 64, to: 72 },
  intro: null,
  moved: [],
  stillAtRisk: [],
  measuredOnce: [],
};

afterEach(resetApp);

test("loading the review only reads it and writing the intro returns the updated review", async () => {
  const updated = { ...review, intro: ["This review covers two reports."] };
  const requests = fakeNetwork({
    [`GET ${path}`]: () => review,
    [`POST ${path}/intro`]: () => updated,
  });
  expect(await getYearReview(selfProfile.id)).toEqual(review);
  expect(requests).toHaveLength(1);
  expect(await writeYearReviewIntro(selfProfile.id)).toEqual(updated);
  expect(requests).toHaveLength(2);
});

test("only a missing review becomes an empty result", async () => {
  fakeNetwork({
    [`GET ${path}`]: () => problem(404),
    [`POST ${path}/intro`]: () => problem(404),
  });
  expect(await getYearReview(selfProfile.id)).toBeNull();
  await expect(writeYearReviewIntro(selfProfile.id)).rejects.toMatchObject({ status: 404 });
});

test("a failed review load preserves the problem status and title", async () => {
  fakeNetwork({ [`GET ${path}`]: () => problem(403, "Access denied") });
  await expect(getYearReview(selfProfile.id)).rejects.toMatchObject({
    status: 403,
    message: "Access denied",
  });
});
