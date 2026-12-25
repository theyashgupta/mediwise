import { expect, test } from "@playwright/test";
import { nativeOrigin, shellOrigin } from "../local-env";

test("a landing link with ?lang=hi opens the sign-in page in Hindi and drops the parameter", async ({
  page,
}) => {
  await page.goto("/login?lang=hi");
  await expect(page.getByRole("heading", { name: "साइन इन करें" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  expect(new URL(page.url()).search).toBe("");
  expect(await page.evaluate(() => localStorage.getItem("locale"))).toBe("hi");

  await page.reload();
  await expect(page.getByRole("heading", { name: "साइन इन करें" })).toBeVisible();
});

for (const origin of [shellOrigin, nativeOrigin]) {
  test(`Hindi waits for its catalog at ${origin}`, async ({ page }) => {
    const catalog = /\/assets\/hi-[\w-]+\.js$/;
    const requested = page.waitForRequest(catalog);
    let release!: () => void;
    const delay = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(catalog, async (route) => {
      await delay;
      await route.continue();
    });
    await page.addInitScript(() => {
      localStorage.setItem("locale", "hi");
      new MutationObserver(() => {
        const root = document.getElementById("root");
        if (
          root &&
          /Sign in|Password|Forgot your password|Create an account/.test(root.innerText)
        ) {
          document.documentElement.dataset.english = "seen";
        }
      }).observe(document, { childList: true, subtree: true, characterData: true });
    });
    await page.goto(`${origin}/login`, { waitUntil: "commit" });
    await requested;
    try {
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      await expect(page.locator("#root")).toBeEmpty();
    } finally {
      release();
    }
    await expect(page.getByRole("heading", { name: "साइन इन करें" })).toBeVisible();
    await expect(page.locator("html")).not.toHaveAttribute("data-english", "seen");
  });
}
