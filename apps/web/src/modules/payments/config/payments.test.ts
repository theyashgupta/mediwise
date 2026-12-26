import { afterEach, expect, test, vi } from "vitest";
import { formatRupees } from "./payments";

afterEach(() => vi.unstubAllEnvs());

test("an amount in paise shows as rupees, with paise only when there are some", () => {
  expect(formatRupees(19900)).toBe("₹199");
  expect(formatRupees(59900)).toBe("₹599");
  expect(formatRupees(4950)).toBe("₹49.50");
});

test("the native build disables payments even when enabled on the web", async () => {
  vi.stubEnv("MODE", "native");
  vi.stubEnv("VITE_PAYMENTS_ENABLED", "true");
  vi.resetModules();
  const { paymentsEnabled } = await import("./payments");
  expect(paymentsEnabled).toBe(false);
});
