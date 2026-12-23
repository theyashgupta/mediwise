/** @vitest-environment jsdom */
import type { ParsedLocation } from "@tanstack/react-router";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

test("a full callback page load exchanges the stored verifier before redirecting", async () => {
  const href = "/auth/callback?code=sample&next=%2Freports";
  history.replaceState(null, "", href);
  localStorage.setItem("sb-localhost-auth-token-code-verifier", JSON.stringify("verifier"));
  const token = vi.fn(async () =>
    Response.json({
      access_token: "test-token",
      refresh_token: "test-refresh",
      expires_in: 3600,
      token_type: "bearer",
      user: { id: "test-user" },
    }),
  );
  vi.stubGlobal("fetch", token);
  const { finishOAuth } = await import("@/modules/auth");
  await expect(finishOAuth({ location: { href } as ParsedLocation })).rejects.toMatchObject({
    options: { href: "/reports" },
  });
  expect(token).toHaveBeenCalledWith(
    expect.stringContaining("/auth/v1/token?grant_type=pkce"),
    expect.objectContaining({ body: expect.stringContaining('"code_verifier":"verifier"') }),
  );
});
