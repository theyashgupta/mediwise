/** @vitest-environment jsdom */
import { screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { fakeNetwork, never, renderInApp, resetApp, selfProfile } from "@/test/render-app";
import { ReportEpisodeContainer } from "./report-episode-container";

afterEach(resetApp);

const reportId = "00000000-0000-4000-8000-0000000000a1";
const path = `GET /profiles/${selfProfile.id}/episodes`;

test("the episode fold shows the loading state while the episodes have not loaded", async () => {
  fakeNetwork({ [path]: never });
  await renderInApp(<ReportEpisodeContainer reportId={reportId} profileId={selfProfile.id} bare />);

  expect(screen.getByRole("status").textContent).toContain("Loading");
  expect(screen.queryByText("Choose an episode")).toBeNull();
});

test("the episode fold shows the episode form when the episodes load", async () => {
  fakeNetwork({ [path]: () => ({ episodes: [], proposals: [] }) });
  await renderInApp(<ReportEpisodeContainer reportId={reportId} profileId={selfProfile.id} bare />);

  expect(await screen.findByText("Choose an episode")).toBeTruthy();
  expect(screen.queryByRole("status")).toBeNull();
});
