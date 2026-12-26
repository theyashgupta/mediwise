/** @vitest-environment jsdom */
import { lazyRouteComponent } from "@tanstack/react-router";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { router } from "@/app/router";
import { queryClient } from "@/config/query-client";
import { messages } from "@/config/messages";
import { formatCount } from "@/config/messages/locales";
import {
  familyNetwork,
  fakeNetwork,
  me,
  memberProfile,
  problem,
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
    expect(credits.textContent).toBe(`${t.shell.pages.credits}${formatCount(locale, me.credits)}`);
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
  fakeNetwork({
    "GET /me": () => problem(401, "Unauthorized"),
    "POST /auth/v1/logout": () => new Response(null, { status }),
    "GET /profiles": () => [selfProfile],
  });
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  await renderApp("/settings");
  await screen.findByTestId("auth-password");
  const tokens = fetchSpy.mock.calls
    .map(([input, init]) => new Request(input, init))
    .filter((request) => new URL(request.url).pathname === "/me")
    .map((request) => request.headers.get("Authorization"));
  expect(tokens).toContain("Bearer test-access-token");
  expect(localStorage.getItem("sb-localhost-auth-token")).toBeNull();
  expect(location.pathname).toBe("/login");
});

test("sign-out clears the cache when the login page fails to load", async ({ onTestFinished }) => {
  familyNetwork({ "POST /auth/v1/logout": () => new Response(null, { status: 204 }) });
  await renderApp("/settings");
  await userEvent.click(await screen.findByTestId("profile-menu"));

  const login = router.routesById["/_auth/login"];
  const original = login.options.component;
  const importLogin = vi
    .fn<() => Promise<{ default: () => null }>>()
    .mockRejectedValue(new TypeError("Failed to fetch dynamically imported module"));
  login.update({ ...login.options, component: lazyRouteComponent(importLogin) });
  onTestFinished(() => {
    login.update({ ...login.options, component: original });
  });

  queryClient.setQueryData(["private-record"], { id: "sample-report" });
  await userEvent.click(await screen.findByTestId("sign-out"));
  await waitFor(() => expect(importLogin).toHaveBeenCalled());
  await waitFor(() => expect(queryClient.getQueryCache().getAll()).toEqual([]));
});
