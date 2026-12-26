import { type Browser, expect, test as base } from "@playwright/test";
import { apiEnv, webOrigin } from "../local-env";
import { runCommand } from "../run-command";

const password = "e2e-Password-1";
export const profileName = "Dense History";

/** Save the selected profile so fresh contexts can skip signup and seeding. */
async function seedHistory(browser: Browser) {
  const email = `e2e-dense-${Date.now()}@example.com`;
  const page = await browser.newPage({ baseURL: webOrigin });
  try {
    await page.goto("/signup");
    await page.getByTestId("auth-email").fill(email);
    await page.getByTestId("auth-password").fill(password);
    await page.getByTestId("auth-consent-terms").check();
    await page.getByTestId("auth-consent-health_data").check();
    await page.getByTestId("auth-submit").click();
    await expect(page.getByTestId("profile-menu")).toBeVisible();

    runCommand("pnpm", ["--filter", "@mediwise/api", "db:seed-history", email], {
      env: { ...process.env, ...apiEnv },
      stdio: ["ignore", "ignore", "pipe"],
    });

    await page.goto("/");
    const switcher = page.getByTestId("profile-menu");
    await switcher.click();
    await page.getByTestId("profile-option").filter({ hasText: profileName }).click();
    await expect(switcher).toContainText(profileName);
    return await page.context().storageState();
  } finally {
    await page.close();
  }
}

type HistoryWorker = { denseHistory: Awaited<ReturnType<typeof seedHistory>> };

export const test = base.extend<object, HistoryWorker>({
  denseHistory: [
    async ({ browser }, provide) => {
      await provide(await seedHistory(browser));
    },
    { scope: "worker" },
  ],
});

/** Keep sign-in opt-in so public pages can be tested in the same spec. */
export function withDenseHistory() {
  test.use({
    storageState: async ({ denseHistory }, provide) => provide(denseHistory),
  });
}
