import type { NativeBridge } from "@mediwise/shared";
import { afterEach, expect, test, vi } from "vitest";
import { getNativeBridge, isIosApp } from "./native";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("the web build ignores an injected bridge", () => {
  vi.stubEnv("MODE", "production");
  vi.stubGlobal("window", { mediwiseNative: { platform: "ios" } });
  expect(getNativeBridge()).toBeUndefined();
  expect(isIosApp()).toBe(false);
});

test("the native build works without a bridge", () => {
  vi.stubEnv("MODE", "native");
  vi.stubGlobal("window", {});
  expect(getNativeBridge()).toBeUndefined();
  expect(isIosApp()).toBe(false);
});

test("the native build exposes the injected browser bridge", () => {
  vi.stubEnv("MODE", "native");
  const bridge: NativeBridge = { platform: "android", getAppId: vi.fn(), openBrowser: vi.fn() };
  vi.stubGlobal("window", { mediwiseNative: bridge });
  expect(getNativeBridge()).toBe(bridge);
  expect(isIosApp()).toBe(false);
});

test("the native build identifies the iOS bridge", () => {
  vi.stubEnv("MODE", "native");
  vi.stubGlobal("window", { mediwiseNative: { platform: "ios" } });
  expect(isIosApp()).toBe(true);
});
