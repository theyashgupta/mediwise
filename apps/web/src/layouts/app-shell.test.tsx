/** @vitest-environment jsdom */
import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { messages } from "@/config/messages";
import {
  familyNetwork,
  fakeNetwork,
  me,
  memberProfile,
  renderApp,
  resetApp,
  selfProfile,
} from "@/test/render-app";

/** Each test renders the whole app, and the first one loads its route, which can pass 5 s on a loaded 8 GB Mac. */
vi.setConfig({ testTimeout: 15_000 });

afterEach(() => {
  vi.restoreAllMocks();
  resetApp();
});

describe.each(["en", "hi"] as const)("the shell in %s", (locale) => {
  const t = messages[locale];

  test("offline, the shell shows the offline state and no page content", async () => {
    const onLine = vi.spyOn(Navigator.prototype, "onLine", "get").mockReturnValue(false);
    fakeNetwork({ "GET /me": () => me, "GET /profiles": () => [selfProfile] });
    await renderApp("/settings", { locale });

    expect(await screen.findByRole("heading", { name: t.shell.offline.title })).toBeTruthy();
    expect(screen.queryByRole("heading", { level: 1, name: t.settings.title })).toBeNull();

    onLine.mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("online")));
    expect(await screen.findByRole("heading", { level: 1, name: t.settings.title })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: t.shell.offline.title })).toBeNull();
  });

  test("the top bar marks the active place and holds the four places, the upload link and the profile menu", async () => {
    familyNetwork();
    await renderApp("/trends", { locale });

    const bar = await screen.findByTestId("app-top-bar");
    const nav = within(bar).getByRole("navigation", { name: t.shell.mainNav });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      t.shell.nav.home,
      t.shell.nav.reports,
      t.shell.nav.trends,
      t.shell.nav.profiles,
    ]);
    expect(links.filter((link) => link.getAttribute("aria-current") === "page")).toEqual([
      within(nav).getByRole("link", { name: t.shell.nav.trends }),
    ]);
    expect(within(bar).getByRole("link", { name: t.shell.upload }).getAttribute("href")).toBe(
      "/reports/upload",
    );
    expect(within(bar).getByTestId("profile-menu")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /sidebar/i })).toBeNull();
  });

  test("the top bar hides the upload link on the upload page", async () => {
    familyNetwork();
    await renderApp("/reports/upload", { locale });

    const bar = await screen.findByTestId("app-top-bar");
    expect(within(bar).queryByRole("link", { name: t.shell.upload })).toBeNull();
  });

  test("the profile menu holds every profile, Settings, the credits, the theme, the account and sign out", async () => {
    familyNetwork();
    await renderApp("/", { locale });

    await userEvent.click(await screen.findByTestId("profile-menu"));
    const menu = await screen.findByRole("menu");
    const profiles = within(menu).getAllByRole("menuitemradio");
    expect(profiles.map((item) => item.textContent)).toEqual([
      expect.stringContaining(selfProfile.name),
      expect.stringContaining(memberProfile.name),
    ]);
    expect(profiles[0]!.getAttribute("aria-checked")).toBe("true");
    expect(within(menu).getByRole("menuitem", { name: t.profiles.switcher.manage })).toBeTruthy();
    expect(within(menu).getByTestId("menu-settings").getAttribute("href")).toBe("/settings");
    const credits = within(menu).getByTestId("menu-credits");
    expect(credits.getAttribute("href")).toBe("/credits");
    expect(credits.textContent).toContain(t.credits.left(me.credits));
    expect(within(menu).getByTestId("menu-theme").textContent).toContain(t.me.menu.theme);
    expect(within(menu).getByText(me.email)).toBeTruthy();
    expect(within(menu).getByTestId("sign-out").textContent).toBe(t.me.menu.signOut);
  });

  test("the theme submenu in the profile menu changes the theme", async () => {
    familyNetwork();
    await renderApp("/", { locale });

    await userEvent.click(await screen.findByTestId("profile-menu"));
    (await screen.findByTestId("menu-theme")).focus();
    await userEvent.keyboard("{ArrowRight}");
    await userEvent.click(await screen.findByRole("menuitemradio", { name: t.me.menu.dark }));
    expect(localStorage.getItem("theme")).toBe("dark");
  });

  test("the top bar drops its at-top state once the page scrolls away from the top", async () => {
    let report: (entries: { isIntersecting: boolean }[]) => void = () => undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof report) {
          report = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    familyNetwork();
    await renderApp("/", { locale });

    const bar = await screen.findByTestId("app-top-bar");
    expect(bar.hasAttribute("data-at-top")).toBe(true);
    act(() => report([{ isIntersecting: false }]));
    expect(bar.hasAttribute("data-at-top")).toBe(false);
    act(() => report([{ isIntersecting: true }]));
    expect(bar.hasAttribute("data-at-top")).toBe(true);
  });
});

test("the shell opens the profile tooltip on hover", async () => {
  familyNetwork();
  await renderApp("/settings");
  const trigger = await screen.findByTestId("profile-menu");
  await userEvent.hover(trigger);
  expect(await screen.findByRole("tooltip")).toBeTruthy();
  expect(trigger.getAttribute("data-state")).toBe("delayed-open");
});

test.each([
  ["invalid", 204],
  ["deleted account", 403],
] as const)("a 401 clears the session and opens login for a token marked %s", async (_, status) => {
  const tokens: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    switch (new URL(request.url).pathname) {
      case "/me":
        tokens.push(request.headers.get("Authorization") ?? "");
        return Response.json({ title: "Unauthorized" }, { status: 401 });
      case "/auth/v1/logout":
        return new Response(null, { status });
      case "/profiles":
        return Response.json([selfProfile]);
      default:
        return Response.json({}, { status: 404 });
    }
  });
  await renderApp("/settings");
  await screen.findByTestId("auth-password");
  expect(tokens).toContain("Bearer test-access-token");
  expect(localStorage.getItem("sb-localhost-auth-token")).toBeNull();
  expect(location.pathname).toBe("/login");
});
