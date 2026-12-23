import { expect, test } from "@playwright/test";
import { nativeOrigin, webEnv } from "../local-env";

test.use({ baseURL: nativeOrigin, serviceWorkers: "allow" });

test("the native build works without a bridge and offers no checkout or installation", async ({
  page,
  request,
}) => {
  const violations: string[] = [];
  const checkoutRequests: string[] = [];
  page.on("console", (message) => {
    if (/content.security.policy|\bCSP\b/i.test(message.text())) violations.push(message.text());
  });
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.pathname === "/payments/packs" || url.hostname.endsWith(".cashfree.com")) {
      checkoutRequests.push(req.url());
    }
  });
  await page.addInitScript(() => {
    const register = navigator.serviceWorker.register.bind(navigator.serviceWorker);
    navigator.serviceWorker.register = (...args) => {
      sessionStorage.setItem("workerRegistration", "attempted");
      return register(...args);
    };
  });

  await page.goto("/signup");
  expect(await page.evaluate(() => "mediwiseNative" in window)).toBe(false);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(0);
  const meta = page.locator('head meta[http-equiv="Content-Security-Policy"]');
  await expect(meta).toHaveCount(1);
  const policy = (await meta.getAttribute("content")) ?? "";
  const api = new URL(webEnv.VITE_API_URL).origin;
  const supabase = new URL(webEnv.VITE_SUPABASE_URL).origin;
  expect(policy.split("; ")).toContain(`connect-src 'self' ${api} ${supabase}`);
  expect(policy.split("; ")).toContain(`img-src 'self' data: blob: ${supabase}`);
  expect(policy).not.toMatch(/cashfree|frame-ancestors|\*/);

  await page.getByTestId("auth-email").fill(`e2e-native-${Date.now()}@example.com`);
  await page.getByTestId("auth-password").fill("e2e-Password-1");
  await page.getByTestId("auth-consent-terms").check();
  await page.getByTestId("auth-consent-health_data").check();
  await page.getByTestId("auth-submit").click();
  await expect(page).toHaveURL("/");
  await expect(page.getByTestId("profile-menu")).toBeVisible();

  await page.goto("/credits");
  await expect(page.getByTestId("credits-balance")).toBeVisible();
  await expect(page.getByTestId(/^pack-buy-/)).toHaveCount(0);
  expect(checkoutRequests).toEqual([]);
  expect(await page.evaluate(() => sessionStorage.getItem("workerRegistration"))).toBeNull();
  expect(
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
  ).toBe(0);
  const worker = await request.get("/sw.js", { headers: { Accept: "application/javascript" } });
  expect(worker.status()).toBe(404);
  expect(violations).toEqual([]);
});
