/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("native startup skips worker registration and install tracking", async () => {
  vi.stubEnv("MODE", "native");
  const register = vi.fn(async () => new EventTarget());
  const serviceWorker = { register };
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { serviceWorker }));
  await import("./providers");
  window.dispatchEvent(new Event("load"));
  expect.soft(register).not.toHaveBeenCalled();
  expect(localStorage.getItem("visits")).toBeNull();
});
