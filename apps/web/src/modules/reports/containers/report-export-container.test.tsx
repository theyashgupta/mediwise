/** @vitest-environment jsdom */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { familyNetwork, renderApp, resetApp, selfProfile } from "@/test/render-app";

vi.mock("../components/report-export", () => ({
  ReportExport: ({ actions }: { actions: ReactNode }) => actions,
}));

afterEach(resetApp);

test("the standalone export opens the share tooltip on hover", async () => {
  familyNetwork({
    "GET /reports/r1": () => ({ status: "done", profileId: selfProfile.id }),
    "GET /compare/earlier": () => [],
  });
  await renderApp("/reports/r1/export");
  const trigger = await screen.findByTestId("report-share");
  await userEvent.hover(trigger);
  expect(await screen.findByRole("tooltip")).toBeTruthy();
  expect(trigger.getAttribute("data-state")).toBe("delayed-open");
});
