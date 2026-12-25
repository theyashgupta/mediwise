/** @vitest-environment jsdom */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { messages } from "@/config/messages";
import { renderInApp, resetApp } from "@/test/render-app";
import { YearReviewView } from "./year-review-view";

afterEach(resetApp);

test("an incomplete score shows the fallback and a pending intro cannot be requested twice", async () => {
  const write = vi.fn();
  await renderInApp(
    <YearReviewView
      review={{
        from: "2025-03-12",
        to: "2025-11-09",
        reportCount: 2,
        labCount: 1,
        score: { from: 74, to: null },
        intro: null,
        moved: [],
        stillAtRisk: [],
        measuredOnce: [],
      }}
      writingIntro
      introError={false}
      onWriteIntro={write}
    />,
  );
  const t = messages.en.yearReview;
  expect(screen.getByText(t.noScore)).toBeTruthy();
  await userEvent.click(screen.getByRole("button", { name: t.page.writeIntro }));
  expect(write).not.toHaveBeenCalled();
});
