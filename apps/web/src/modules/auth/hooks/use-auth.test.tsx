/** @vitest-environment jsdom */
import { QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { messages } from "@/config/messages";
import { queryClient } from "@/config/query-client";
import { supabase } from "@/lib/supabase";
import { fakeNetwork, resetApp } from "@/test/render-app";
import {
  useForgotPasswordLink,
  useGoogleSignIn,
  useSendResetLink,
  useSignOut,
  useSignUp,
} from "./use-auth";

function Providers({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

afterEach(() => {
  delete window.mediwiseNative;
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  resetApp();
});

const email = "new@example.com";
const appOrigin = import.meta.env.VITE_APP_ORIGIN;

test("sign-up confirmation uses the configured site only in native mode", async () => {
  const requests = fakeNetwork({ "POST /auth/v1/signup": () => ({ id: "new" }) });
  const { result } = renderHook(useSignUp, { wrapper: Providers });
  for (const mode of ["production", "native"]) {
    vi.stubEnv("MODE", mode);
    await result.current.mutateAsync({ email, password: "example-password" });
  }
  expect(requests.map((r) => new URL(r.path, appOrigin).searchParams.get("redirect_to"))).toEqual([
    `${window.location.origin}/`,
    `${appOrigin}/`,
  ]);
});

test("password reset email uses the configured site only in native mode", async () => {
  const requests = fakeNetwork({ "POST /auth/v1/recover": () => ({}) });
  const { result } = renderHook(useSendResetLink, { wrapper: Providers });
  for (const mode of ["production", "native"]) {
    vi.stubEnv("MODE", mode);
    await result.current.mutateAsync({ email });
  }
  expect(requests.map((r) => new URL(r.path, appOrigin).searchParams.get("redirect_to"))).toEqual([
    `${window.location.origin}/reset-password`,
    `${appOrigin}/reset-password`,
  ]);
});

test("only native Google sign-in with a bridge opens the provider in the system browser", async () => {
  fakeNetwork({ "GET /auth/v1/settings": () => ({ external: { google: true } }) });
  const url = "https://example.test/authorize";
  const oauth = vi.spyOn(supabase.auth, "signInWithOAuth").mockResolvedValue({
    data: { provider: "google", url },
    error: null,
  });
  const next = "/reports?tab=all#first";
  const { result } = renderHook(() => useGoogleSignIn(next), { wrapper: Providers });
  const openBrowser = vi.fn();
  vi.stubEnv("MODE", "native");
  await result.current.mutateAsync();
  window.mediwiseNative = {
    platform: "android",
    getAppId: vi.fn().mockResolvedValue("me.theyashgupta.mediwise.test"),
    openBrowser,
  };
  vi.stubEnv("MODE", "production");
  await result.current.mutateAsync();
  const path = `/auth/callback?next=${encodeURIComponent(next)}`;
  const web = { provider: "google", options: { redirectTo: window.location.origin + path } };
  expect(oauth.mock.calls).toEqual([[web], [web]]);
  expect(openBrowser).not.toHaveBeenCalled();

  vi.stubEnv("MODE", "native");
  await result.current.mutateAsync();
  expect(oauth).toHaveBeenLastCalledWith({
    provider: "google",
    options: { redirectTo: "me.theyashgupta.mediwise.test:/" + path, skipBrowserRedirect: true },
  });
  expect(openBrowser).toHaveBeenCalledExactlyOnceWith(url);
});

test.each(["getAppId", "openBrowser"])(
  "%s failure during Google sign-in returns the translated sign-in error",
  async (operation) => {
    vi.stubEnv("MODE", "native");
    fakeNetwork({ "GET /auth/v1/settings": () => ({ external: { google: true } }) });
    vi.spyOn(supabase.auth, "signInWithOAuth").mockResolvedValue({
      data: { provider: "google", url: "https://example.test/authorize" },
      error: null,
    });
    window.mediwiseNative = {
      platform: "android",
      getAppId: vi.fn().mockResolvedValue("example.app"),
      openBrowser: vi.fn(),
      [operation]: vi.fn().mockRejectedValue(new Error("unavailable")),
    };
    const { result } = renderHook(() => useGoogleSignIn(), { wrapper: Providers });
    await expect(result.current.mutateAsync()).rejects.toThrow(
      messages.en.auth.errors.oauth_failed,
    );
  },
);

test("only native login with a bridge overrides the forgot password link", () => {
  vi.stubEnv("MODE", "native");
  const { result, rerender } = renderHook(useForgotPasswordLink);
  expect(result.current).toBeUndefined();

  window.mediwiseNative = { platform: "android", getAppId: vi.fn(), openBrowser: vi.fn() };
  rerender();
  expect(result.current).toBeTypeOf("function");

  vi.stubEnv("MODE", "production");
  rerender();
  expect(result.current).toBeUndefined();
});

test("sign-out clears the local session while the browser is offline", async () => {
  fakeNetwork({
    "POST /auth/v1/token": () => ({
      access_token: "sample-access",
      refresh_token: "sample-refresh",
      token_type: "bearer",
      expires_in: 3600,
      user: { id: "sample-user", email, user_metadata: { locale: "en" } },
    }),
    "POST /auth/v1/logout": () => new Response(null, { status: 204 }),
  });
  await supabase.auth.signInWithPassword({ email, password: "example-password" });
  const key = "sb-localhost-auth-token";
  expect(localStorage.getItem(key)).not.toBeNull();
  const { result } = renderHook(useSignOut, { wrapper: Providers });
  const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
  let pending: Promise<unknown> | undefined;
  try {
    vi.useFakeTimers();
    window.dispatchEvent(new Event("offline"));
    pending = result.current.mutateAsync();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(localStorage.getItem(key)).toBeNull();
  } finally {
    online.mockRestore();
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(0);
      await pending;
    });
  }
});
