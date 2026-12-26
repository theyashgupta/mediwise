/** @vitest-environment jsdom */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import * as catalogs from "@/config/messages";
import { fakeNetwork, familyNetwork, renderApp, resetApp } from "@/test/render-app";

const { messages } = catalogs;

afterEach(() => {
  delete window.mediwiseNative;
  vi.unstubAllEnvs();
  resetApp();
});

test("login wakes the API once across a trip to signup and back", async () => {
  const requests = fakeNetwork({ "GET /health": () => ({}) });
  const healthRequests = () => requests.filter(({ path }) => path === "/health");
  const { login, signup } = messages.en.auth;
  await renderApp("/login", { signedIn: false });
  const createAccount = await screen.findByRole("link", { name: login.createAccount });
  expect(healthRequests()).toMatchObject([{ method: "GET" }]);

  await userEvent.click(createAccount);
  await userEvent.click(await screen.findByRole("link", { name: signup.signIn }));
  await screen.findByRole("link", { name: login.createAccount });
  expect(healthRequests()).toHaveLength(1);
});

test("forgot password stays in the app without a bridge and opens the site with one", async () => {
  vi.stubEnv("MODE", "native");
  fakeNetwork({});
  const name = messages.en.auth.fields.forgotPassword;
  await renderApp("/login", { signedIn: false });
  await userEvent.click(await screen.findByRole("link", { name }));
  expect(await screen.findByText(messages.en.auth.forgot.title)).toBeTruthy();
  resetApp();

  fakeNetwork({});
  const openBrowser = vi.fn();
  window.mediwiseNative = { platform: "android", getAppId: vi.fn(), openBrowser };
  await renderApp("/login", { signedIn: false });
  await userEvent.click(await screen.findByRole("link", { name }));
  expect(openBrowser).toHaveBeenCalledExactlyOnceWith(
    `${import.meta.env.VITE_APP_ORIGIN}/forgot-password`,
  );
  expect(screen.getByTestId("auth-password")).toBeTruthy();
}, 15_000);

test("a browser failure keeps the login page open and shows the translated error", async () => {
  vi.stubEnv("MODE", "native");
  fakeNetwork({});
  window.mediwiseNative = {
    platform: "android",
    getAppId: vi.fn(),
    openBrowser: vi.fn().mockRejectedValue(new Error("unavailable")),
  };
  await renderApp("/login", { signedIn: false });
  const name = messages.en.auth.fields.forgotPassword;
  await userEvent.click(await screen.findByRole("link", { name }));
  expect(await screen.findByText(messages.en.auth.errorFallback)).toBeTruthy();
  expect(screen.getByTestId("auth-password")).toBeTruthy();
});

test.each([
  ["native", "ios", false],
  ["native", "android", true],
  ["production", "ios", true],
] as const)(
  "login in %s mode with an %s bridge shows Google = %s",
  async (mode, platform, visible) => {
    vi.stubEnv("MODE", mode);
    window.mediwiseNative = { platform, getAppId: vi.fn(), openBrowser: vi.fn() };
    fakeNetwork({});
    await renderApp("/login", { signedIn: false });
    await screen.findByTestId("auth-password");
    const button = screen.queryByRole("button", { name: messages.en.auth.google.continue });
    expect(Boolean(button)).toBe(visible);
  },
);

test.each([
  { outcome: "loads", locale: "hi" },
  { outcome: "fails", locale: "en" },
] as const)(
  "the first signed-in shell uses $locale when the Hindi catalog $outcome",
  async ({ outcome, locale }) => {
    const requests = familyNetwork({
      "POST /auth/v1/token": () => ({
        access_token: "test-access-token",
        refresh_token: "test-refresh-token",
        expires_in: 3600,
        token_type: "bearer",
        user: { id: "u1", email: "asha@example.com", user_metadata: { locale: "hi" } },
      }),
    });
    await renderApp("/login?next=%2Fsettings", { signedIn: false });
    await userEvent.type(await screen.findByTestId("auth-email"), "asha@example.com");
    await userEvent.type(screen.getByTestId("auth-password"), "password");
    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    const load = vi.spyOn(catalogs, "loadHindi").mockImplementation(async () => {
      await pending;
      if (outcome === "fails") throw new Error("offline");
    });
    const renders: string[] = [];
    const observer = new MutationObserver(() => {
      const skip = document.querySelector('a[href="#content"]');
      if (skip) renders.push(skip.textContent ?? "");
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    try {
      await userEvent.click(screen.getByTestId("auth-submit"));
      await vi.waitFor(() => expect(load).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 300));
      const signIn = requests.findIndex(({ path }) => path.startsWith("/auth/v1/token"));
      expect(signIn).toBeGreaterThanOrEqual(0);
      expect(requests.slice(signIn).some(({ path }) => path === "/me")).toBe(false);
      release();
      await screen.findByTestId("app-top-bar");
      expect(renders[0]).toBe(messages[locale].shell.skipToContent);
      expect(new Set(renders)).toEqual(new Set([messages[locale].shell.skipToContent]));
    } finally {
      release();
      load.mockRestore();
      observer.disconnect();
    }
  },
  15_000,
);
