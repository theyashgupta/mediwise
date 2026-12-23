/** @vitest-environment jsdom */
import { screen, within } from "@testing-library/react";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { messages } from "@/config/messages";

vi.stubEnv("MODE", "native");
vi.stubEnv("VITE_PAYMENTS_ENABLED", "true");
const app = await import("@/test/render-app");

afterEach(app.resetApp);
afterAll(() => vi.unstubAllEnvs());

test.each(["en", "hi"] as const)(
  "native credits show only the balance in %s",
  async (locale) => {
    const requests = app.familyNetwork();
    await app.renderApp("/credits", { locale });
    const main = within(screen.getByRole("main"));
    const t = messages[locale];
    expect(await main.findByText(t.credits.left(app.me.credits))).toBeTruthy();
    expect(main.queryByText(t.credits.eachReport)).toBeNull();
    expect(main.queryByText(t.credits.refund)).toBeNull();
    expect(main.queryByText(t.credits.cannotBuy)).toBeNull();
    expect(main.queryByText(t.credits.contact)).toBeNull();
    expect(main.queryByText(t.payments.buy.title)).toBeNull();
    expect(requests.some((r) => r.path.startsWith("/payments"))).toBe(false);
    expect(document.querySelector('script[src*="cashfree"]')).toBeNull();
  },
  15_000,
);
