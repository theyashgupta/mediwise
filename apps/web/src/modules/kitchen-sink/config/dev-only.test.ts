import { notFound } from "@tanstack/react-router";
import { afterEach, expect, test, vi } from "vitest";
import { devOnly } from "./dev-only";

afterEach(() => vi.unstubAllEnvs());

test("the kitchen sink opens in development", () => {
  vi.stubEnv("DEV", true);
  expect(devOnly).not.toThrow();
});

test("the kitchen sink returns not found outside development", () => {
  vi.stubEnv("DEV", false);
  expect(devOnly).toThrow(notFound());
});
