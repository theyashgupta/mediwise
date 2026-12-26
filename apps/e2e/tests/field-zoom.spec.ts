import { execFileSync } from "node:child_process";
import { expect, type Locator, test } from "@playwright/test";
import { adminUserId, apiEnv } from "../local-env";

const password = "e2e-Password-1";

async function expectTouchFields(surface: Locator) {
  const fields = surface
    .locator(
      'input:not([type="checkbox"], [type="radio"], [type="file"], [type="hidden"]), select, textarea, [data-slot="select-trigger"]',
    )
    .filter({ visible: true });
  await expect(fields.first()).toBeVisible();
  const sizes = await fields.evaluateAll((nodes) =>
    nodes.map((node) => ({
      field:
        node.getAttribute("data-testid") || node.id || node.getAttribute("name") || node.tagName,
      size: Number.parseFloat(getComputedStyle(node).fontSize),
    })),
  );
  expect(sizes.length).toBeGreaterThan(0);
  for (const { field, size } of sizes) {
    expect(size, `${surface} field ${field}`).toBeGreaterThanOrEqual(16);
  }
}

for (const viewport of [
  { width: 402, height: 874 },
  { width: 820, height: 1180 },
]) {
  test.describe(`touch at ${viewport.width}px`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test("public and signed-in fields stay large enough to prevent focus zoom", async ({
      page,
    }) => {
      test.setTimeout(120_000);
      const body = page.locator("body");
      const dialog = page.getByRole("dialog");
      const menu = page.getByTestId(viewport.width === 402 ? "user-menu" : "profile-menu");
      await page.goto("/login");
      expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
      await expect(page.getByTestId("auth-password")).toBeVisible();
      await expectTouchFields(body);

      await page.goto("/forgot-password");
      await expect(page.getByRole("textbox", { name: "Email" })).toBeVisible();
      await expectTouchFields(body);

      await page.goto("/signup");
      await expect(page.getByTestId("auth-password")).toBeVisible();
      await expectTouchFields(body);
      const email = `e2e-zoom-${Date.now()}@example.com`;
      await page.getByTestId("auth-email").fill(email);
      await page.getByTestId("auth-password").fill(password);
      await page.getByTestId("auth-consent-terms").check();
      await page.getByTestId("auth-consent-health_data").check();
      await page.getByTestId("auth-submit").click();
      await expect(menu).toBeVisible();
      execFileSync("pnpm", ["--filter", "@mediwise/api", "db:seed-history", email], {
        env: { ...process.env, ...apiEnv },
        stdio: "ignore",
      });

      await page.goto("/settings");
      await page.getByRole("button", { name: /^Name\b/ }).click();
      await expect(page.getByRole("textbox", { name: "Name" })).toBeVisible();
      await expectTouchFields(body);
      await page.getByRole("button", { name: "Delete account" }).click();
      await expectTouchFields(dialog);

      await page.goto("/profiles");
      await page.getByTestId("profile-add").click();
      await expect(dialog.getByTestId("profile-name")).toBeVisible();
      await expect(dialog.getByTestId("profile-dob")).toBeVisible();
      await expectTouchFields(dialog);

      await page.goto("/reports");
      const switcher = viewport.width === 402 ? page.getByTestId("profile-switcher-inline") : menu;
      await switcher.click();
      await page.getByTestId("profile-option").filter({ hasText: "Dense History" }).click();
      await expect(switcher).toContainText("Dense History");
      await page.getByRole("region", { name: "Ready" }).getByRole("link").first().click();
      await page.getByTestId("overflow-menu").click();
      await page.getByTestId("report-rename").click();
      await expect(page.getByRole("textbox", { name: "Report title" })).toBeVisible();
      await page.getByRole("heading", { name: "Notes for this visit" }).click();
      await expect(page.getByRole("textbox", { name: "Notes for this visit" })).toBeVisible();
      await expectTouchFields(body);
      await page.getByTestId("report-share").click();
      await expect(dialog.getByTestId("share-link")).toBeVisible();
      await expectTouchFields(dialog);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();

      await page.getByRole("heading", { name: "Episode", exact: true }).click();
      const name = page.getByRole("textbox", { name: "Name", exact: true });
      await expect(name).toBeVisible();
      await expectTouchFields(body);
      await name.fill("Follow-up");
      await page.getByRole("button", { name: "Add to the episode" }).click();
      await page.getByRole("link", { name: "Follow-up", exact: true }).click();
      await expect(page.getByTestId("episode-settings-name")).toBeVisible();
      await expect(page.getByLabel("Reason (optional)")).toBeVisible();
      await expectTouchFields(body);

      await page.goto("/ask");
      await expect(page.getByTestId("assistant-input")).toBeVisible();
      await expectTouchFields(body);
    });

    test("admin credit filters stay large enough to prevent focus zoom", async ({
      page,
      request,
    }) => {
      const email = "arjun.demo@example.com";
      const key = apiEnv.SUPABASE_SERVICE_ROLE_KEY;
      const result = await request.post(`${apiEnv.SUPABASE_URL}/auth/v1/admin/users`, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        data: { id: adminUserId, email, password, email_confirm: true },
      });
      expect([200, 422]).toContain(result.status());
      await page.goto("/login");
      await page.getByTestId("auth-email").fill(email);
      await page.getByTestId("auth-password").fill(password);
      await page.getByTestId("auth-submit").click();
      await expect(
        page.getByTestId(viewport.width === 402 ? "user-menu" : "profile-menu"),
      ).toBeVisible();
      await page.goto("/admin");
      await expectTouchFields(page.getByTestId("admin-filters"));
    });
  });
}

test("desktop login keeps its 14px field text", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/login");
  await expect(page.getByTestId("auth-email")).toHaveCSS("font-size", "14px");
});
