/** @vitest-environment jsdom */
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import { messages } from "@/config/messages";
import { fakeNetwork, renderApp, resetApp } from "@/test/render-app";

afterEach(() => {
  delete window.mediwiseNative;
  vi.unstubAllEnvs();
  resetApp();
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
