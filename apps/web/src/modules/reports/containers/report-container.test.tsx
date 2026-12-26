/** @vitest-environment jsdom */
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { messages } from "@/config/messages";
import {
  fakeNetwork,
  familyNetwork,
  me,
  memberProfile,
  renderApp,
  resetApp,
  selfProfile,
  switchProfile,
  switcherText,
} from "@/test/render-app";

/** Each test renders the whole app, and the first one loads its route, which can pass 5 s on a loaded 8 GB Mac. */
vi.setConfig({ testTimeout: 15_000 });

const report = {
  id: "00000000-0000-4000-8000-0000000000c1",
  profileId: "00000000-0000-4000-8000-0000000000b2",
  status: "done",
  error: null,
  createdAt: "2026-10-13T20:41:52.055Z",
  header: {
    title: "Blood panel",
    titleEdited: false,
    labName: "Made-up Labs B",
    collectedAt: "2026-08-04",
    reportedAt: null,
    markerCount: 2,
    score: null,
    tier: null,
    coverage: {
      measured: 2,
      core: 16,
      pct: null,
    },
    capped: true,
    formula:
      "A marker in its optimal range scores 100. A marker in watch scores 60. A marker in risk scores 20. A core marker counts two times. Your score is the weighted mean of these points. When the report has fewer than half of the core markers, the highest score is 70. When the report has fewer than a quarter of the core markers, the highest score is 50.",
  },
  verdict: null,
  note: null,
  moveFirst: [],
  categories: [],
  derived: [],
  unmapped: [],
  followUps: [],
  unmeasured: [],
  patterns: [],
  doctorQuestions: [],
  narrative: null,
  findings: [],
  settled: [],
  studies: [],
  labs: ["Made-up Labs B"],
  files: {
    otherDocuments: [],
    images: [],
    duplicates: [],
    identityRemoved: false,
  },
  links: [],
};
const meOn = {
  ...me,
  questionsLeft: 12,
  assistant: { enabled: true, outOfQuestions: null, reviewRequired: false, consented: false },
};

function network(assistantMe: object) {
  return fakeNetwork({
    "GET /me": () => assistantMe,
    "GET /profiles": () => [selfProfile, memberProfile],
    [`GET /reports/${report.id}`]: () => report,
    "GET /reports": () => ({ items: [], nextCursor: null }),
    [`GET /profiles/${memberProfile.id}/questions`]: () => [],
  });
}

afterEach(resetApp);

describe.each(["en", "hi"] as const)("the report header in %s", (locale) => {
  const t = messages[locale].assistant;

  test("a done report offers Ask about this report while the assistant is on", async () => {
    network(meOn);
    await renderApp(`/reports/${report.id}`, { locale });

    const link = await screen.findByRole("link", { name: t.askReport });
    expect(link.getAttribute("href")).toBe(`/ask?report=${report.id}`);
  });

  test("the header has no ask link while the assistant is off", async () => {
    network(me);
    await renderApp(`/reports/${report.id}`, { locale });

    expect(await screen.findByRole("link", { name: messages[locale].report.compare })).toBeTruthy();
    expect(screen.queryByRole("link", { name: t.askReport })).toBeNull();
  });

  test("delete is only in the more actions menu, and opens the confirm dialog", async () => {
    network(me);
    await renderApp(`/reports/${report.id}`, { locale });
    const text = messages[locale];

    const more = await screen.findByRole("button", { name: text.shell.moreActions });
    expect(screen.getByRole("button", { name: text.reports.share.button })).toBeTruthy();
    expect(screen.getByRole("link", { name: text.report.export })).toBeTruthy();
    expect(screen.queryByRole("button", { name: text.report.delete })).toBeNull();

    await userEvent.click(more);
    await userEvent.click(await screen.findByRole("menuitem", { name: text.report.delete }));

    expect(
      await screen.findByRole("dialog", { name: text.report.deleteDialog.title }),
    ).toBeTruthy();
  });
});

test("asking about a family family member's report switches to that profile and opens its chat", async () => {
  const requests = network(meOn);
  await renderApp(`/reports/${report.id}`);

  await userEvent.click(
    await screen.findByRole("link", { name: messages.en.assistant.askReport }, { timeout: 10_000 }),
  );

  expect(
    await screen.findByRole(
      "heading",
      { name: messages.en.assistant.titleFor("Ravi Rao") },
      { timeout: 10_000 },
    ),
  ).toBeTruthy();
  await waitFor(() =>
    expect(requests.some(({ path }) => path === `/profiles/${memberProfile.id}/questions`)).toBe(
      true,
    ),
  );
  expect(requests.some(({ path }) => path === `/profiles/${selfProfile.id}/questions`)).toBe(false);
});

test("opening a family family member's report makes that memberProfile the active profile", async () => {
  network(me);
  await renderApp(`/reports/${report.id}`);

  await waitFor(() => expect(switcherText()).toContain(memberProfile.name), { timeout: 10_000 });
});

test("switching profile on a family family member's report opens the new profile's reports", async () => {
  network(me);
  await renderApp(`/reports/${report.id}`);
  await waitFor(() => expect(switcherText()).toContain(memberProfile.name), { timeout: 10_000 });

  await switchProfile(/Asha Rao/);

  await waitFor(() => expect(window.location.pathname).toBe("/reports"));
  expect(switcherText()).toContain(selfProfile.name);
});

test("a fold the reader opens stays open the next time a report renders", async () => {
  network(me);
  await renderApp(`/reports/${report.id}`);
  const title = () =>
    screen.findByRole("heading", { name: messages.en.report.note.label }, { timeout: 10_000 });
  const fold = async () => (await title()).closest("details");

  expect((await fold())?.open).toBe(false);
  await userEvent.click(await title());
  await waitFor(async () => expect((await fold())?.open).toBe(true));

  cleanup();
  await renderApp(`/reports/${report.id}`);
  expect((await fold())?.open).toBe(true);
});

test("a marker filter keeps each matching group mounted and opens it, so no group flashes out and back", async () => {
  const row = (markerKey: string, name: string, status: "risk" | "watch" | "optimal") => ({
    markerKey,
    name,
    shortName: null,
    description: "",
    value: 1,
    valueText: null,
    printed: null,
    equation: null,
    unit: "mg/dL",
    precision: 0,
    status,
    deviation: null,
    labRange: null,
    calibratedRange: null,
    labName: "Made-up Labs B",
  });
  fakeNetwork({
    "GET /me": () => me,
    "GET /profiles": () => [selfProfile, memberProfile],
    [`GET /reports/${report.id}`]: () => ({
      ...report,
      categories: [
        {
          key: "heart",
          label: "Heart",
          labNames: [],
          markers: [
            row("homocysteine", "Homocysteine", "risk"),
            row("hs_crp", "High-sensitivity CRP", "watch"),
          ],
        },
        {
          key: "kidney",
          label: "Kidney",
          labNames: [],
          markers: [row("creatinine", "Creatinine", "optimal")],
        },
      ],
    }),
    "GET /reports": () => ({ items: [], nextCursor: null }),
  });
  await renderApp(`/reports/${report.id}`);
  const group = async () =>
    (await screen.findByRole("heading", { name: /^Heart/ }, { timeout: 10_000 })).closest(
      "details",
    );
  const before = await group();
  expect(before?.open).toBe(false);

  await userEvent.click(screen.getByTestId("marker-filter-risk"));
  await waitFor(() => expect(screen.queryByRole("heading", { name: /^Kidney/ })).toBeNull());
  expect(await group()).toBe(before);
  expect(before?.open).toBe(true);

  before!.open = false;
  await userEvent.click(screen.getByTestId("marker-filter-watch"));
  await waitFor(() => expect(before?.open).toBe(true));
  expect(await group()).toBe(before);
});

test("Rename sits in the more actions menu and opens the title field", async () => {
  network(me);
  await renderApp(`/reports/${report.id}`);
  const text = messages.en.report;

  await userEvent.click(
    await screen.findByRole("button", { name: messages.en.shell.moreActions }, { timeout: 10_000 }),
  );
  await userEvent.click(await screen.findByRole("menuitem", { name: text.rename.open }));

  const field = await screen.findByRole("textbox", { name: text.rename.label });
  expect((field as HTMLInputElement).value).toBe("Blood panel");
  await waitFor(() => expect(document.activeElement).toBe(field));
});

test("Findings shows its first 2 cards in the sections list, and Show all reveals the rest", async () => {
  const finding = (index: number) => ({
    kind: "change",
    severity: "watch",
    title: `Marker ${index} worsening`,
    body: `Marker ${index} rose by ${index}.5 mg/dL.`,
    citedKeys: [],
    citedStudyIds: [],
    sequence: null,
  });
  fakeNetwork({
    "GET /me": () => me,
    "GET /profiles": () => [selfProfile, memberProfile],
    [`GET /reports/${report.id}`]: () => ({ ...report, findings: [1, 2, 3, 4].map(finding) }),
    "GET /reports": () => ({ items: [], nextCursor: null }),
  });
  await renderApp(`/reports/${report.id}`);
  const sections = await screen.findByRole(
    "region",
    { name: messages.en.report.sections.nav },
    { timeout: 10_000 },
  );

  expect(screen.queryByRole("navigation", { name: messages.en.report.sections.nav })).toBeNull();
  expect(screen.getAllByRole("heading", { name: /^Marker \d worsening$/ })).toHaveLength(2);
  expect(sections.contains(screen.getByRole("heading", { name: "Marker 1 worsening" }))).toBe(true);

  await userEvent.click(screen.getByRole("button", { name: messages.en.common.showAll(4) }));

  expect(screen.getAllByRole("heading", { name: /^Marker \d worsening$/ })).toHaveLength(4);
  expect(screen.queryByRole("button", { name: messages.en.common.showAll(4) })).toBeNull();
});

test("the fold titles sit as level 3 headings under the Report sections heading", async () => {
  network(me);
  await renderApp(`/reports/${report.id}`);

  expect(
    await screen.findByRole(
      "heading",
      { level: 2, name: messages.en.report.sections.nav },
      { timeout: 10_000 },
    ),
  ).toBeTruthy();
  expect(
    screen.getByRole("heading", { level: 3, name: messages.en.report.note.label }),
  ).toBeTruthy();
});

test("the other report picker lists done reports from both pages in page order", async () => {
  const newer = {
    id: "00000000-0000-4000-8000-0000000000c2",
    status: "done",
    title: "Thyroid panel",
    collectedAt: "2026-07-01",
    createdAt: "2026-07-02T12:00:00.000Z",
  };
  const older = {
    id: "00000000-0000-4000-8000-0000000000c3",
    status: "done",
    title: "Lipid panel",
    collectedAt: "2026-06-01",
    createdAt: "2026-06-02T12:00:00.000Z",
  };
  const nextCursor = "older-reports";
  fakeNetwork({
    "GET /me": () => me,
    "GET /profiles": () => [selfProfile, memberProfile],
    [`GET /reports/${report.id}`]: () => report,
    "GET /reports": ({ path }) =>
      new URL(path, window.location.origin).searchParams.get("cursor") === nextCursor
        ? { items: [older], nextCursor: null }
        : { items: [newer], nextCursor },
  });
  await renderApp(`/reports/${report.id}`);
  const text = messages.en.report.links;

  await userEvent.click(
    await screen.findByRole("heading", { name: text.title }, { timeout: 10_000 }),
  );
  await userEvent.click(await screen.findByRole("combobox", { name: text.otherReport }));

  const first = await screen.findByRole("option", { name: newer.title });
  const second = await screen.findByRole("option", { name: older.title });
  expect(screen.getAllByRole("option")).toEqual([first, second]);
});

test("an open title field closes when the reader moves to another report", async () => {
  const otherId = "00000000-0000-4000-8000-0000000000c2";
  fakeNetwork({
    "GET /me": () => me,
    "GET /profiles": () => [selfProfile, memberProfile],
    [`GET /reports/${report.id}`]: () => ({
      ...report,
      links: [
        {
          id: "00000000-0000-4000-8000-0000000000d1",
          kind: "repeat",
          state: "confirmed",
          createdBy: "user",
          role: "later",
          other: { id: otherId, title: "Second panel", date: "2026-07-01" },
        },
      ],
    }),
    [`GET /reports/${otherId}`]: () => ({
      ...report,
      id: otherId,
      header: { ...report.header, title: "Second panel" },
    }),
    "GET /reports": () => ({ items: [], nextCursor: null }),
  });
  await renderApp(`/reports/${report.id}`);
  const text = messages.en.report;

  await userEvent.click(
    await screen.findByRole("button", { name: messages.en.shell.moreActions }, { timeout: 10_000 }),
  );
  await userEvent.click(await screen.findByRole("menuitem", { name: text.rename.open }));
  expect(await screen.findByRole("textbox", { name: text.rename.label })).toBeTruthy();

  await userEvent.click(
    await screen.findByRole("link", { name: text.links.repeatOf("Second panel") }),
  );

  expect(
    await screen.findByRole("heading", { level: 1, name: "Second panel" }, { timeout: 10_000 }),
  ).toBeTruthy();
  expect(screen.queryByRole("textbox", { name: text.rename.label })).toBeNull();
});

describe("loading reports for the link picker", () => {
  const text = messages.en.report.links;
  const loadError = "We could not load all your reports.";
  const retry = { name: messages.en.common.retry };
  const picker = { name: text.otherReport };
  const newer = {
    id: "00000000-0000-4000-8000-0000000000c2",
    status: "done",
    title: "Thyroid panel",
  };
  const older = {
    id: "00000000-0000-4000-8000-0000000000c3",
    status: "done",
    title: "Lipid panel",
  };

  async function openLinks() {
    await renderApp(`/reports/${report.id}`);
    await userEvent.click(
      await screen.findByRole("heading", { name: text.title }, { timeout: 10_000 }),
    );
    expect(await screen.findByText(loadError)).toBeTruthy();
    expect(screen.getByRole("button", retry)).toBeTruthy();
  }

  test("the picker offers page one when page two fails and both pages after retry", async () => {
    let available = false;
    familyNetwork({
      [`GET /reports/${report.id}`]: () => report,
      "GET /reports": ({ path }) => {
        if (!new URL(path, window.location.origin).searchParams.has("cursor")) {
          return { items: [newer], nextCursor: "older-reports" };
        }
        return available
          ? { items: [older], nextCursor: null }
          : new Response(null, { status: 500 });
      },
    });
    await openLinks();
    await userEvent.click(screen.getByRole("combobox", picker));
    expect(await screen.findByRole("option", { name: newer.title })).toBeTruthy();
    expect(screen.queryByRole("option", { name: older.title })).toBeNull();
    await userEvent.keyboard("{Escape}");

    available = true;
    await userEvent.click(screen.getByRole("button", retry));
    await waitFor(() => expect(screen.queryByText(loadError)).toBeNull());
    expect(screen.queryByRole("button", retry)).toBeNull();
    await userEvent.click(screen.getByRole("combobox", picker));
    expect(await screen.findByRole("option", { name: older.title })).toBeTruthy();
    expect(screen.getByRole("option", { name: newer.title })).toBeTruthy();
  });

  test("the links section offers retry without a picker when page one fails", async () => {
    familyNetwork({
      [`GET /reports/${report.id}`]: () => report,
      "GET /reports": () => new Response(null, { status: 500 }),
    });
    await openLinks();
    expect(screen.queryByRole("combobox", picker)).toBeNull();
  });

  test("the links section and error stay visible while page one retries", async () => {
    let startRetry!: () => void;
    const started = new Promise<void>((resolve) => {
      startRetry = resolve;
    });
    let retrying = false;
    familyNetwork({
      [`GET /reports/${report.id}`]: () => report,
      "GET /reports": () =>
        retrying ? new Promise<never>(() => startRetry()) : new Response(null, { status: 500 }),
    });
    await openLinks();

    retrying = true;
    await userEvent.click(screen.getByRole("button", retry));
    await act(async () => {
      await started;
      await new Promise<number>((resolve) => {
        requestAnimationFrame(resolve);
      });
    });
    expect(screen.getByRole("heading", { name: text.title })).toBeTruthy();
    expect(screen.getByText(loadError)).toBeTruthy();
    expect(screen.getByRole("button", retry)).toBeTruthy();
  });

  test("the links section offers retry when only the current report loaded", async () => {
    familyNetwork({
      [`GET /reports/${report.id}`]: () => report,
      "GET /reports": ({ path }) =>
        new URL(path, window.location.origin).searchParams.has("cursor")
          ? new Response(null, { status: 500 })
          : { items: [report], nextCursor: "older-reports" },
    });
    await openLinks();
    expect(screen.queryByRole("combobox", picker)).toBeNull();
  });

  test("an existing link stays visible alongside the load error and retry button", async () => {
    const link = {
      id: "00000000-0000-4000-8000-0000000000d1",
      kind: "repeat",
      state: "confirmed",
      createdBy: "user",
      role: "later",
      other: { id: newer.id, title: newer.title, date: "2026-07-01" },
    };
    familyNetwork({
      [`GET /reports/${report.id}`]: () => ({ ...report, links: [link] }),
      "GET /reports": () => new Response(null, { status: 500 }),
    });
    await renderApp(`/reports/${report.id}`);
    expect(await screen.findByText(loadError, {}, { timeout: 10_000 })).toBeTruthy();
    expect(screen.getByRole("link", { name: text.repeatOf(newer.title) })).toBeTruthy();
    expect(screen.getByRole("button", retry)).toBeTruthy();
  });
});
