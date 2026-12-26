/** @vitest-environment jsdom */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { fakeNetwork, renderInApp, resetApp } from "@/test/render-app";
import { ShareReportContainer } from "./share-report-container";

afterEach(() => {
  vi.unstubAllEnvs();
  resetApp();
});

test("share links use the page origin on web and the configured site in native mode", async () => {
  for (const mode of ["production", "native"]) {
    vi.stubEnv("MODE", mode);
    fakeNetwork({
      "POST /reports/r1/share": () => ({
        id: "s1",
        token: "sample",
        expiresAt: "2027-01-01T00:00:00Z",
      }),
    });
    await renderInApp(
      <TooltipProvider>
        <ShareReportContainer reportId="r1" />
      </TooltipProvider>,
    );
    await userEvent.click(screen.getByTestId("report-share"));
    const link = await screen.findByTestId("share-link");
    const origin = mode === "native" ? import.meta.env.VITE_APP_ORIGIN : window.location.origin;
    expect(link.getAttribute("value")).toBe(`${origin}/share/sample`);
    resetApp();
  }
});
