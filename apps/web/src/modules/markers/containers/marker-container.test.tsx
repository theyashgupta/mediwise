/** @vitest-environment jsdom */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import {
  familyNetwork,
  memberProfile,
  problem,
  renderApp,
  resetApp,
  selfProfile,
  switchProfile,
  switcherText,
} from "@/test/render-app";

vi.setConfig({ testTimeout: 15_000 });

const reportId = "00000000-0000-4000-8000-0000000000c1";
const path = `/reports/${reportId}/markers/tsh`;

const markerPage = {
  report: {
    id: reportId,
    title: "Thyroid panel",
    labName: "Made-up Labs B",
    collectedAt: "2026-08-04",
    createdAt: "2026-08-05T10:00:00.000Z",
  },
  profile: { id: memberProfile.id, sex: "male", ancestry: "south_asian" },
  marker: {
    markerKey: "tsh",
    name: "Thyroid stimulating hormone",
    shortName: "TSH",
    description: "",
    value: null,
    valueText: null,
    printed: null,
    equation: null,
    unit: "µIU/mL",
    precision: 2,
    status: "unknown",
    deviation: null,
    labRange: null,
    calibratedRange: null,
    labName: "Made-up Labs B",
  },
  watchRange: null,
  calibratedSource: null,
  history: [],
  knowledge: {
    whatItIs: "Made-up text.",
    whyItMatters: "Made-up text.",
    whatMovesIt: "Made-up text.",
  },
  southAsianNote: null,
  sources: [],
  followUps: [],
  previous: null,
  next: null,
};

const network = (marker: () => object | Response) => familyNetwork({ [`GET ${path}`]: marker });

afterEach(resetApp);

test("opening a family member's marker page makes that member the active profile", async () => {
  network(() => markerPage);
  await renderApp(path);

  expect(await screen.findByRole("heading", { name: markerPage.marker.name })).toBeTruthy();
  await waitFor(() => expect(switcherText()).toContain(memberProfile.name));
});

test("a marker page that returns 404 keeps the active profile", async () => {
  network(() => problem(404));
  await renderApp(path);

  await waitFor(() => expect(switcherText()).toContain(selfProfile.name));
  expect(switcherText()).not.toContain(memberProfile.name);
});

test("switching profile on a family member's marker page opens the new profile's reports", async () => {
  const requests = network(() => markerPage);
  await renderApp(path);
  await waitFor(() => expect(switcherText()).toContain(memberProfile.name));

  await switchProfile(/Asha Rao/);

  await waitFor(() => expect(window.location.pathname).toBe("/reports"));
  expect(switcherText()).toContain(selfProfile.name);
  await waitFor(() =>
    expect(screen.queryByRole("heading", { name: markerPage.marker.name })).toBeNull(),
  );
  await waitFor(() =>
    expect(requests.some(({ path }) => path === `/reports?profileId=${selfProfile.id}`)).toBe(true),
  );
});

const albumin = {
  ...markerPage,
  marker: {
    ...markerPage.marker,
    markerKey: "tsh",
    name: "Urine albumin",
    shortName: null,
    description: "Made-up description.",
    value: 273,
    unit: "mg/L",
    precision: 0,
    status: "risk",
    deviation: 1.2,
    labRange: { low: null, high: 1.9 },
    calibratedRange: { low: null, high: 19 },
  },
  watchRange: { low: null, high: 200 },
  calibratedSource: { id: "tietz", title: "Made-up Textbook", year: 2022 },
  sources: [
    { id: "guide", title: "Made-up Guideline", year: 2024 },
    { id: "tietz", title: "Made-up Textbook", year: 2022 },
  ],
  knowledge: {
    whatItIs: "Made-up what it is.",
    whyItMatters: "Made-up why it matters.",
    whatMovesIt: "Made-up what moves it.",
  },
  followUps: [
    {
      kind: "retest",
      markerKey: "tsh",
      title: "Retest Urine albumin in 8 to 12 weeks",
      why: "Your Urine albumin is well outside your calibrated range. Made-up why it matters.",
      next: "Made-up what moves it. Take both reports to your doctor.",
      rank: 1,
    },
  ],
};

test("the retest card keeps its own sentences and leaves the catalog text to The knowledge", async () => {
  network(() => albumin);
  await renderApp(path);

  const title = await screen.findByRole("heading", { name: /^Retest Urine albumin/ });
  const card = title.closest("li");
  expect(card?.textContent).toContain("well outside your calibrated range.");
  expect(card?.textContent).toContain("Take both reports to your doctor.");
  expect(card?.textContent).not.toContain("Made-up why it matters.");
  expect(card?.textContent).not.toContain("Made-up what moves it.");
  expect(
    screen.getByText(
      "Your urine albumin is above the watch range. Speak with a doctor about this value.",
    ),
  ).toBeTruthy();
});

test("the range bar names each band and the calibrated source shows once, first in Sources", async () => {
  network(() => albumin);
  await renderApp(path);

  const bar = await screen.findByRole("img", { name: /^Value 273 mg\/L, Risk\./ });
  expect(bar.getAttribute("aria-label")).toContain(
    "Optimal below 19 mg/L. Watch 19 to 200 mg/L. Risk above 200 mg/L.",
  );
  const sources = screen.getByRole("region", { name: "Sources" });
  const items = within(sources).getAllByRole("listitem");
  expect(items[0]?.textContent).toBe("Made-up Textbook (2022)Calibrated range source");
  expect(screen.getAllByText(/Made-up Textbook/)).toHaveLength(1);
});

test("on a phone each knowledge block starts collapsed and opens on a tap", async () => {
  network(() => albumin);
  await renderApp(path);

  const [heading] = await screen.findAllByRole("heading", { name: "Why it matters" });
  const row = heading?.closest("details");
  if (!row) throw new Error("The knowledge row is not a details element.");
  expect(row.open).toBe(false);
  await userEvent.click(within(row).getByText("Why it matters"));
  expect(row.open).toBe(true);
});
