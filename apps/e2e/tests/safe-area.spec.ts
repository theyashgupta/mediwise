import { expect, type Locator, type Page, test } from "@playwright/test";
import { apiEnv, apiPort } from "../local-env";
import { runCommand } from "../run-command";

const top = 62;
const phone = { width: 390, height: 844 };

test.use({ viewport: phone });

async function setTopInset(page: Page) {
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setSafeAreaInsetsOverride", { insets: { top } });
}

async function expectSafe(control: Locator, minimum = top) {
  await expect(control).toBeVisible();
  await expect.poll(async () => (await control.boundingBox())?.y).toBeGreaterThanOrEqual(minimum);
}

async function signUp(page: Page) {
  const email = `e2e-safe-${Date.now()}@example.com`;
  await page.goto("/signup");
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill("e2e-Password-1");
  await page.getByTestId("auth-consent-terms").check();
  await page.getByTestId("auth-consent-health_data").check();
  await page.getByTestId("auth-submit").click();
  await expect(
    page.locator('[data-testid="user-menu"]:visible, [data-testid="profile-menu"]:visible'),
  ).toBeVisible();
  return email;
}

test("public pages keep their first link below the status bar", async ({ page }) => {
  await setTopInset(page);
  const logo = page.locator('a[href="/"]').first();
  for (const path of ["/login", "/signup", "/forgot-password", "/reset-password"]) {
    await page.goto(path);
    await expectSafe(logo);
    await expect(logo.locator("..")).toHaveCSS("padding-top", "110px");
  }
  for (const path of ["/privacy", "/terms", "/refunds", "/contact", "/delete-account"]) {
    await page.goto(path);
    await expectSafe(logo);
    if (path === "/privacy") {
      const covered = await logo.evaluate((link) => {
        const { x, y, width } = link.getBoundingClientRect();
        window.scrollBy(0, y - 10);
        return (
          window.scrollY > 0 &&
          [1, 30, 61].every(
            (at) => document.elementFromPoint(x + width / 2, at) === link.parentElement,
          )
        );
      });
      expect(covered).toBe(true);
    }
  }
  await page.goto("/login");
  await expect(page.getByTestId("auth-email")).toBeVisible();
  await page.context().setOffline(true);
  await expectSafe(page.getByTestId("shell-offline"));
  await page.context().setOffline(false);
  await page.goto("/unknown-safe-area-page");
  const notFound = page.getByText("Not Found", { exact: true });
  await expect(notFound).toBeVisible();
  const textTop = await notFound.evaluate((paragraph) => {
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    return range.getBoundingClientRect().top;
  });
  expect(textTop).toBeGreaterThanOrEqual(top);
});

test("without an inset the headers and profile sheet keep their original sizes", async ({
  page,
}) => {
  await signUp(page);
  await page.goto("/profiles");
  await expect(page.locator("header").filter({ has: page.getByTestId("user-menu") })).toHaveCSS(
    "height",
    "48px",
  );
  await page.setViewportSize({ ...phone, width: 820 });
  await expect(page.getByTestId("app-top-bar")).toHaveCSS("height", "64px");
  await page.getByTestId("profile-add").click();
  const sheet = page.getByRole("dialog");
  await expect.poll(() => sheet.boundingBox()).toMatchObject({ y: 0, height: phone.height });
});

for (const width of [390, 820]) {
  test(`the ${width}px header stays usable after scrolling`, async ({ page }) => {
    await page.setViewportSize({ ...phone, width });
    await setTopInset(page);
    await signUp(page);
    await page.goto("/profiles");
    const menu = page.getByTestId(width === 390 ? "user-menu" : "profile-menu");
    const header = page.locator("header").filter({ has: menu });
    await expectSafe(menu);
    await expectSafe(header.getByRole("link").first());
    await expect(header).toHaveCSS("height", `${top + (width === 390 ? 48 : 64)}px`);
    if (width === 820) await expect(header).toHaveAttribute("data-at-top", "true");
    await page.evaluate(() => window.scrollTo(0, 200));
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    if (width === 820) await expect(header).not.toHaveAttribute("data-at-top");
    await expectSafe(menu);
    await menu.click();
    await expectSafe(page.getByTestId("sign-out"));
    await page.keyboard.press("Escape");
    await page.locator('a[href="#content"]').focus();
    await expectSafe(page.locator('a[href="#content"]'));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByTestId("profile-add").click();
    await expectSafe(page.locator('[data-slot="sheet-title"]'));
    await expectSafe(page.getByRole("button", { name: "Close", exact: true }));
  });
}

test("comparison, report anchors, export and shared reports clear the status bar", async ({
  page,
}) => {
  await setTopInset(page);
  const email = await signUp(page);
  runCommand("pnpm", ["--filter", "@mediwise/api", "db:seed-history", email], {
    env: { ...process.env, ...apiEnv },
    stdio: ["ignore", "ignore", "pipe"],
  });
  await page.goto("/");
  const switcher = page.locator("header").getByTestId("profile-switcher-inline");
  await switcher.click();
  await page.getByTestId("profile-option").filter({ hasText: "Dense History" }).click();
  await expect(switcher).toContainText("Dense History");
  await page.goto("/compare");
  await page.getByTestId("report-a").click();
  await page.getByTestId("report-a-option").last().click();
  await page.getByTestId("report-b").click();
  await page.getByTestId("report-b-option").first().click();
  await page.getByTestId("compare-show").click();
  const table = page.getByRole("table").first();
  await table.evaluate((node) => window.scrollBy(0, node.getBoundingClientRect().top + 100));
  const heading = table.getByRole("columnheader").first();
  await expectSafe(heading, top + 48);
  await expect.poll(async () => (await heading.boundingBox())?.y).toBe(top + 48);

  const listed = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === "GET" &&
      url.port === String(apiPort) &&
      url.pathname === "/reports"
    );
  });
  await page.goto("/reports");
  const { items } = (await (await listed).json()) as {
    items: { id: string; markerCount: number }[];
  };
  const panel = items.find((item) => item.markerCount >= 80);
  if (!panel) throw new Error("Missing full panel");
  await page.goto(`/reports/${panel.id}`);
  const section = page.locator("#report-sections");
  await section.evaluate((node) => node.scrollIntoView());
  await expectSafe(section, top + 48);
  await page.goto(`/reports/${panel.id}/export`);
  await expectSafe(page.getByTestId("report-share"));
  await page.getByTestId("report-share").click();
  const url = await page.getByTestId("share-link").inputValue();
  await page.goto(url);
  await expectSafe(page.getByTestId("export-download-pdf"));
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("main")).toHaveCSS("padding-top", "0px");

  await page.emulateMedia({ media: "screen" });
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto("/profiles");
  await page.getByTestId("ask-launcher").click();
  await expectSafe(page.getByTestId("ask-panel"));
  await expect(page.getByTestId("ask-panel")).toHaveCSS("height", "506px");
  await page.goto("/ask");
  const card = page.locator("main aside > .sticky");
  await expectSafe(card, top + 96);
  await expect(card).toHaveCSS("top", `${top + 96}px`);
});
