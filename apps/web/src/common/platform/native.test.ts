import type { NativeBridge } from "@mediwise/shared";
import { afterEach, expect, test, vi } from "vitest";
import { getNativeBridge } from "./native";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("the web build ignores an injected bridge", () => {
  vi.stubEnv("MODE", "production");
  vi.stubGlobal("window", { mediwiseNative: {} });
  expect(getNativeBridge()).toBeUndefined();
});

test("the native build works without a bridge", () => {
  vi.stubEnv("MODE", "native");
  vi.stubGlobal("window", {});
  expect(getNativeBridge()).toBeUndefined();
});

test("the native build exposes the injected browser bridge", () => {
  vi.stubEnv("MODE", "native");
  const bridge: NativeBridge = { openBrowser: vi.fn() };
  vi.stubGlobal("window", { mediwiseNative: bridge });
  expect(getNativeBridge()).toBe(bridge);
});
