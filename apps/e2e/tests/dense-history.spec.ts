import {
  expect,
  type Locator,
  type Page,
  type PlaywrightTestOptions,
  test,
} from "@playwright/test";
import { apiEnv, apiPort } from "../local-env";
import { runCommand } from "../run-command";

const password = "e2e-Password-1";
const profileName = "Dense History";
const dayMs = 86_400_000;

let seededState: PlaywrightTestOptions["storageState"];

test.use({
  storageState: async ({ storageState }, provide) => provide(seededState ?? storageState),
});

/** Fails when two of the text boxes in a chart overlap: value labels, date ticks and value ticks. */
async function expectNoOverlap(texts: Locator) {
  const boxes = (await texts.evaluateAll((nodes) =>
    nodes
      .filter((node) => node.textContent?.trim())
      .map((node) => {
        const { x, y, width, height } = node.getBoundingClientRect();
        return { x, y, width, height };
      }),
  )) as { x: number; y: number; width: number; height: number }[];
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      const apart =
        a.x + a.width <= b.x ||
        b.x + b.width <= a.x ||
        a.y + a.height <= b.y ||
        b.y + b.height <= a.y;
      expect(apart, `labels at x=${a.x} and x=${b.x} overlap`).toBe(true);
    }
  }
}

test.beforeAll(async ({ browser }) => {
  const email = `e2e-dense-${Date.now()}@example.com`;
  const page = await browser.newPage();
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
    seededState = await page.context().storageState();
  } finally {
    await page.close();
  }
});

/** Formats the day `days` before today as Home prints it, for example "6 Oct". */
function daysBefore(days: number) {
  return new Date(Date.now() - days * dayMs).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

test("Home compares the full panel with the previous full panel, lists the narrow reports since it and shows no stale line", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("latest-score-change")).toContainText(daysBefore(70));
  const newSince = page.getByTestId("new-since-row");
  await expect(newSince).toHaveCount(3);
  for (const [index, days] of [0, 7, 14].entries()) {
    await expect(newSince.nth(index)).toContainText(daysBefore(days));
  }
  await expect(page.getByTestId("retest-row-hba1c")).toHaveCount(0);
  const row = page.getByTestId("family-row").filter({ hasText: profileName });
  await expect(row).toBeVisible();
  await expect(row.getByTestId("family-stale")).toHaveCount(0);
});

test("Home lists what needs attention across every report, and the risk chip keeps B12 and drops watch rows", async ({
  page,
}) => {
  await page.goto("/");
  const rows = page.getByTestId("attention-row");
  await showAll(page, "Needs attention");
  await expect(rows.filter({ hasText: "Vitamin B12" })).toHaveCount(1);
  await expect(rows.filter({ hasText: /^HbA1c/ })).toHaveCount(0);
  const all = await rows.count();
  const risk = page.getByTestId("attention-filter-risk");
  await risk.click();
  await expect(risk).toHaveAttribute("aria-pressed", "true");
  await expect(rows.filter({ hasText: "Vitamin B12" })).toHaveCount(1);
  expect(await rows.count()).toBeLessThan(all);
  await page.getByTestId("attention-filter-all").click();
  await expect(rows).toHaveCount(all);
});

test("Home leads with what needs attention, puts the advice in one Next steps card and ends each panel with one disclaimer line", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByTestId("attention-row").first()).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Next steps" }).getByRole("tab").first(),
  ).toBeVisible();
  const titles = ["Needs attention", "Next steps", "Your family", "More"];
  for (const name of titles) {
    await expect(page.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  const headings = await page.getByRole("heading", { level: 2 }).allTextContents();
  const order = titles.map((title) => headings.indexOf(title));
  expect(
    order.every((index) => index >= 0),
    headings.join(" | "),
  ).toBe(true);
  expect(order).toEqual(order.toSorted((a, b) => a - b));

  const steps = page.getByRole("region", { name: "Next steps" });
  await steps.getByRole("tab", { name: /^Patterns across reports/ }).click();
  const patterns = steps.getByRole("tabpanel");
  await expect(
    patterns.getByTestId("pattern-row").filter({ hasText: "B12 deficiency" }),
  ).toHaveCount(1);
  await expect(
    patterns.getByTestId("pattern-row").filter({ hasText: "Prediabetes" }),
  ).toContainText("Cleared");

  for (const tab of await steps.getByRole("tab").all()) {
    await tab.click();
    const name = (await tab.textContent()) ?? "";
    const note = /^Due for retest/.test(name)
      ? "Ask your doctor before you book a retest."
      : "MediWise is for information. Ask your doctor before you act on this.";
    const panel = steps.getByRole("tabpanel");
    await expect(panel.getByTestId("next-steps-note"), name).toHaveCount(1);
    await expect(panel.getByTestId("next-steps-note"), name).toHaveText(note);
  }
});

test("Home at 1280 px puts Your family, Recent reports and More in one row", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const family = page.getByRole("region", { name: "Your family", exact: true });
  const recent = page.getByRole("region", { name: "Recent reports", exact: true });
  const more = page.getByRole("region", { name: "More", exact: true });
  await expect(page.getByTestId("episode-proposal")).toBeVisible();
  for (const region of [family, recent, more]) {
    await expect(region).toBeVisible();
  }

  const row = family.or(recent).or(more);
  const tops = await row.evaluateAll((regions) =>
    regions.map((region) => region.getBoundingClientRect().top),
  );
  expect(tops).toHaveLength(3);
  expect(new Set(tops).size, tops.join(", ")).toBe(1);
});

/** Sets the root text to 200 percent and returns the page width and the first elements past the right edge. */
async function widthAt200Percent(page: Page) {
  const wide = await page.evaluate(() => {
    document.documentElement.style.fontSize = "32px";
    const result = {
      scroll: document.documentElement.scrollWidth,
      view: window.innerWidth,
      past: [...document.querySelectorAll("main *")]
        .filter((node) => node.getBoundingClientRect().right > window.innerWidth + 1)
        .map((node) => `${node.tagName} "${node.textContent?.trim().slice(0, 40)}"`)
        .slice(0, 5),
    };
    document.documentElement.style.fontSize = "";
    return result;
  });
  expect(
    wide.scroll,
    `page is ${wide.scroll} px wide: ${wide.past.join(" | ")}`,
  ).toBeLessThanOrEqual(wide.view);
}

/** Gives the id of the newest full panel, the report the Home attention rows point at. */
async function fullPanelId(page: Page) {
  await page.goto("/");
  const href = await page.getByTestId("attention-row").first().getAttribute("href");
  return /\/reports\/([0-9a-f-]{36})/.exec(href ?? "")![1]!;
}

test("Home at 390 px with 200 percent text has no sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Needs attention" })).toBeVisible();
  await widthAt200Percent(page);
});

for (const width of [1280, 390]) {
  test(`the report header and the Trends toolbar at ${width} px with 200 percent text wrap with no sideways scroll`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    const reportId = await fullPanelId(page);
    await page.goto(`/reports/${reportId}`);
    await expect(page.getByTestId("report-done")).toBeVisible();
    await widthAt200Percent(page);

    await page.goto("/trends");
    await expect(page.getByTestId("trend-row").first()).toBeAttached();
    await widthAt200Percent(page);
  });
}

test("at 390 px every Trends filter combination shows its rows or the empty state, never neither", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const rows = page.getByTestId("trend-row");
  const empty = page.getByTestId("trend-clear-filters");
  for (const direction of ["worsening", "improving", "stable"]) {
    for (const status of ["risk", "watch", "optimal"]) {
      await page.goto(`/trends?direction=${direction}&status=${status}`);
      await expect(rows.or(empty).first()).toBeAttached();
      const shown = { rows: await rows.count(), empty: await empty.count() };
      expect(shown.rows > 0 !== shown.empty > 0, `${direction} and ${status}`).toBe(true);
    }
  }
  await page.goto("/trends?direction=improving&status=risk");
  await expect(rows.first()).toBeAttached();
  expect(await rows.count()).toBeGreaterThan(0);
});

test("the marker crumb at 390 px keeps the whole marker name and truncates the report title first", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const reportId = await fullPanelId(page);
  await page.goto(`/reports/${reportId}`);
  const heading = page.getByRole("heading", { level: 1 });
  const longTitle = "Fasting lipid thyroid vitamin and urine albumin panel";
  const titleInput = page.getByLabel("Report title");

  /**
   * Opens Rename and waits for the title input to receive focus.
   *
   * @remarks
   * The menu moves focus as it closes, which can interrupt a fill.
   */
  async function openRename() {
    await page.getByTestId("overflow-menu").click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(titleInput).toBeFocused();
  }

  await openRename();
  await titleInput.fill(longTitle);
  await page.getByRole("button", { name: "Save title" }).click();
  await expect(heading).toHaveText(longTitle);

  for (const markerKey of ["urine_specific_gravity", "urine_epithelial_cells", "vitamin_b12"]) {
    await page.goto(`/reports/${reportId}/markers/${markerKey}`);
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" }).filter({ visible: true });
    const current = crumbs.locator('li[aria-current="page"]');
    await expect(crumbs.getByRole("link", { name: /^Fasting lipid/ })).toBeVisible();
    const cut = await current.evaluate((node) => node.scrollWidth > node.clientWidth);
    expect(cut, `${markerKey} crumb is cut`).toBe(false);
  }

  await page.goto(`/reports/${reportId}`);
  await expect(heading).toHaveText(longTitle);
  await openRename();
  await page.getByRole("button", { name: "Use the title MediWise made" }).click();
  await expect(titleInput).toHaveCount(0);
  await expect(heading).not.toHaveText(longTitle);
});

/**
 * Waits for a list's Show all button, clicks it and waits until it disappears.
 *
 * @remarks
 * A one-shot visibility check can return false while a menu is still closing.
 */
async function showAll(page: Page, region: string) {
  const more = page
    .getByRole("region", { name: region })
    .getByRole("button", { name: /^Show all/ });
  await expect(more).toBeVisible();
  await more.click();
  await expect(more).toHaveCount(0);
}

/** Opens the Sort and filter sheet of Trends, runs the steps and closes the sheet. */
async function inFilterSheet(page: Page, steps: () => Promise<void>) {
  await page.getByTestId("trend-filters").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await steps();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test("Trends keeps an eye on B12, filters by direction and status through the URL and shows the suggestion with the doctor line on the trend page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/trends");
  await showAll(page, "Keep an eye on");
  const b12 = page.getByTestId("watch-row").filter({ hasText: "Vitamin B12" });
  await expect(b12).toHaveCount(1);
  await expect(page.getByTestId("trend-suggestion")).toHaveCount(0);
  const rows = page.getByTestId("trend-row");
  await showAll(page, "All markers");
  const all = await rows.count();

  await b12.click();
  await expect(page).toHaveURL(/\/trends\/vitamin_b12/);
  await expect(page.getByTestId("trend-detail-suggestion")).toHaveText(
    /Ask your doctor before you act on this\.$/,
  );

  await page.goto("/trends");
  await inFilterSheet(page, async () => {
    await page.getByTestId("trend-direction-worsening").click();
    await expect(page).toHaveURL(/direction=worsening/);
    await page.getByTestId("trend-status-watch").click();
    await expect(page).toHaveURL(/status=watch/);
  });
  await page.reload();
  await inFilterSheet(page, async () => {
    await expect(page.getByTestId("trend-direction-worsening")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(page.getByTestId("trend-status-watch")).toHaveAttribute("aria-pressed", "true");
  });
  await expect(rows.first().or(page.getByTestId("trend-clear-filters"))).toBeVisible();
  expect(await rows.count()).toBeLessThan(all);

  await page.goto("/trends?category=none&direction=stable");
  await expect(page.getByTestId("trend-clear-filters")).toBeVisible();
  await expect(rows).toHaveCount(0);
  await page.getByTestId("trend-clear-filters").click();
  await showAll(page, "All markers");
  await expect(rows).toHaveCount(all);
  await expect(page).not.toHaveURL(/direction=/);
});

test("the Sort and filter sheet has no overlay blur at 1440 px and keeps it on a phone", async ({
  page,
}) => {
  const overlay = page.locator('[data-slot="sheet-overlay"]');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/trends");
  await inFilterSheet(page, async () => {
    await expect(overlay).toHaveCSS("backdrop-filter", "none");
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await inFilterSheet(page, async () => {
    await expect(overlay).not.toHaveCSS("backdrop-filter", "none");
  });
});

test("a trend page shows the suggestion with the doctor line", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/trends/glucose_fasting");
  await expect(page.getByTestId("trend-detail-suggestion")).toContainText(
    "Ask your doctor before you act on this.",
  );
});

test("a report opened low on Home starts at the top, and back restores the Home scroll offset", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const link = page.getByTestId("recent-report-link").last();
  await link.scrollIntoViewIfNeeded();
  const offset = await page.evaluate(() => window.scrollY);
  expect(offset).toBeGreaterThan(500);

  await page.evaluate(() => {
    const frames: { y: number; home: boolean }[] = [];
    Object.assign(window, { reportFrames: frames });
    const sample = () => {
      frames.push({
        y: window.scrollY,
        home: document.querySelector('[data-testid="recent-report-link"]') !== null,
      });
      if (frames.length < 90) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await link.click();
  await expect(page).toHaveURL(/\/reports\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId("report-done")).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  const frames = await page.evaluate(
    () => (window as unknown as { reportFrames: { y: number; home: boolean }[] }).reportFrames,
  );
  expect(frames.filter(({ home }) => !home).map(({ y }) => y)).toEqual(
    frames.filter(({ home }) => !home).map(() => 0),
  );
  await page.goBack();

  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(offset);
});

for (const width of [390, 1440]) {
  test(`the glucose trend at ${width} px shows one point per day without overlapping labels`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/trends/glucose_fasting");
    await expect(page.getByTestId("value-chart")).toBeVisible();
    await expect(page.locator('[data-testid^="trend-point-"]')).toHaveCount(12);
    const chart = page.getByTestId("value-chart");
    await expect(chart.locator(".recharts-line-dots circle").first()).toBeVisible();
    const texts = chart.locator("text");
    await expect.poll(() => texts.count()).toBeGreaterThan(8);
    await expectNoOverlap(texts);
  });
}

for (const width of [360, 390]) {
  test(`the phone tab bar at ${width} px is centred with Upload in the middle, shows each label on one line and stays clear of the Ask launcher`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const bar = page.getByTestId("mobile-tab-bar");
    const launcher = page.getByTestId("ask-launcher");
    await expect(bar).toBeVisible();
    await expect(launcher).toBeVisible();

    const box = await bar.boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    expect(Math.abs(box.x - (width - box.x - box.width))).toBeLessThanOrEqual(1);

    const tabs = bar.getByRole("link");
    await expect(tabs).toHaveCount(5);
    const { left, right } = await bar.locator("ul").evaluate((list) => {
      const [first, , upload, , last] = [...list.children].map((item) =>
        item.getBoundingClientRect(),
      );
      return { left: upload!.left - first!.left, right: last!.right - upload!.right };
    });
    expect(Math.abs(left - right), `left ${left} px, right ${right} px`).toBeLessThanOrEqual(2);
    const labels = await tabs.evaluateAll((links) =>
      links.map((link) => {
        const label = link.lastElementChild as HTMLElement;
        const outer = link.getBoundingClientRect();
        const inner = label.getBoundingClientRect();
        return {
          text: label.textContent ?? "",
          lines: Math.round(inner.height / parseFloat(getComputedStyle(label).lineHeight)),
          inside: inner.left >= outer.left && inner.right <= outer.right,
          clipped: label.scrollWidth > label.clientWidth,
        };
      }),
    );
    for (const label of labels) {
      expect(label, label.text).toMatchObject({ lines: 1, inside: true, clipped: false });
    }

    const corner = await launcher.boundingBox();
    expect(corner).not.toBeNull();
    for (const tab of await tabs.all()) {
      const tabBox = await tab.boundingBox();
      if (!corner || !tabBox) continue;
      const apart =
        corner.x + corner.width <= tabBox.x ||
        tabBox.x + tabBox.width <= corner.x ||
        corner.y + corner.height <= tabBox.y ||
        tabBox.y + tabBox.height <= corner.y;
      expect(apart, (await tab.getAttribute("href")) ?? "").toBe(true);
    }
  });
}

/** Lists the links and buttons that elementsFromPoint finds under the Ask launcher, on a 3 by 3 grid inside it. */
function controlsUnderLauncher(page: Page) {
  return page.getByTestId("ask-launcher").evaluate((launcher) => {
    const { left, top, width, height } = launcher.getBoundingClientRect();
    const found = new Set<string>();
    for (const x of [0.1, 0.5, 0.9]) {
      for (const y of [0.1, 0.5, 0.9]) {
        for (const node of document.elementsFromPoint(left + width * x, top + height * y)) {
          const control = node.closest("a, button, summary, [role=button]");
          if (control && control !== launcher) found.add(control.outerHTML.slice(0, 120));
        }
      }
    }
    return [...found];
  });
}

for (const width of [390, 1280]) {
  test(`at ${width} px no link or button sits under the Ask launcher at the bottom of Home and a report, and the footer links stay above it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.getByTestId("latest-report-link")).toBeVisible();
    const report = await page.getByTestId("latest-report-link").getAttribute("href");
    for (const path of ["/", report ?? ""]) {
      await page.goto(path);
      await expect(page.getByTestId("site-footer")).toBeVisible();
      if (path !== "/") await expect(page.getByTestId("report-done")).toBeVisible();
      await page.waitForLoadState("networkidle");
      await expect
        .poll(() =>
          page.evaluate(() => {
            const before = document.documentElement.scrollHeight;
            window.scrollTo(0, before);
            return window.scrollY + window.innerHeight >= before - 1;
          }),
        )
        .toBe(true);
      expect.soft(await controlsUnderLauncher(page), path).toEqual([]);

      const launcherTop = (await page.getByTestId("ask-launcher").boundingBox())?.y ?? 0;
      const links = page.getByTestId("site-footer").getByRole("link");
      for (const link of await links.all()) {
        const box = await link.boundingBox();
        expect
          .soft(box && launcherTop - (box.y + box.height), `${path} ${await link.textContent()}`)
          .toBeGreaterThanOrEqual(8);
      }
    }
  });
}

test("at 390 px the last footer link of every page sits clear of the tab bar and the Ask launcher", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const report = await page.getByTestId("latest-report-link").getAttribute("href");
  const paths = [
    "/",
    "/reports",
    report ?? "",
    "/trends",
    "/trends/glucose_fasting",
    "/profiles",
    "/settings",
    "/credits",
  ];
  for (const path of paths) {
    await page.goto(path);
    await expect(page.getByTestId("site-footer")).toBeVisible();
    await page.waitForLoadState("networkidle");
    await page.evaluate(() =>
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }),
    );
    await page.waitForTimeout(500);
    await page.mouse.wheel(0, -20);
    await expect(page.getByTestId("mobile-tab-bar")).not.toHaveAttribute("data-hidden");
    await expect(page.getByTestId("mobile-tab-bar")).toHaveCSS("translate", "none");
    const last = page.getByTestId("site-footer").getByRole("link").last();
    const hit = await last.evaluate((link) => {
      const { x, y, width, height } = link.getBoundingClientRect();
      return link.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    });
    expect.soft(hit, path).toBe(true);
  }
});

test("a pressed button and a pressed tab move with motion and stay still with reduced motion", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/profiles");
  const targets = [
    page.getByTestId("profile-add"),
    page.getByTestId("mobile-tab-bar").getByRole("link").first(),
  ];
  /** Presses the target, reads its translate and scale, and releases the pointer away from it so nothing opens. */
  const pressed = async (target: Locator) => {
    const box = (await target.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(300);
    const style = await target.evaluate((node) => {
      const { translate, scale, transform } = getComputedStyle(node);
      return { translate, scale, transform };
    });
    await page.mouse.move(1, 1);
    await page.mouse.up();
    return style;
  };
  const still = { translate: "none", scale: "none", transform: "none" };

  expect(await pressed(targets[0]!)).toMatchObject({ translate: "0px 1px" });
  expect((await pressed(targets[1]!)).scale).not.toBe("none");

  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const target of targets) expect(await pressed(target)).toEqual(still);
  await page.emulateMedia({ reducedMotion: null });
});

for (const width of [320, 1280]) {
  test(`the Ask panel title at ${width} px shows the whole profile name with the first name on one line`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await page.getByTestId("ask-launcher").click();
    const title = page
      .getByTestId("ask-panel")
      .getByRole("heading", { name: `Ask about ${profileName}'s reports` });
    await expect(title).toBeVisible();
    const shown = await title.evaluate((node, first) => {
      const text = node.firstChild!;
      const range = document.createRange();
      const start = (text.textContent ?? "").indexOf(first);
      range.setStart(text, start);
      range.setEnd(text, start + first.length);
      return {
        clipped: node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight,
        firstNameLines: range.getClientRects().length,
      };
    }, profileName.split(" ")[0]!);
    expect(shown).toEqual({ clipped: false, firstNameLines: 1 });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("ask-panel")).toBeHidden();
  });
}

test("on a phone the avatar menu opens Settings in two taps", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.getByTestId("user-menu").click();
  await page.getByTestId("menu-settings").click();
  await expect(page).toHaveURL(/\/settings$/);
});

test("compare takes the first and the last report, and one report never sits on both sides", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/compare");
  await page.getByTestId("report-a").click();
  await page.getByTestId("report-a-option").last().click();
  await page.getByTestId("report-b").click();
  await expect(page.getByTestId("report-b-option").last()).toHaveAttribute("data-disabled");
  await page.getByTestId("report-b-option").first().click();
  await expect(page.getByTestId("compare-summary")).toBeVisible();
});

/** Counts the pages of a PDF that Chromium wrote, from its page objects. */
function pdfPages(pdf: Buffer) {
  return pdf.toString("latin1").match(/\/Type\s*\/Page\b(?!s)/g)?.length ?? 0;
}

/**
 * Returns the full panel with the most markers and an earlier full panel, so the export has the widest rows.
 *
 * @remarks
 * The reports list response gives the ids. The seeded reports have no title, so the page text cannot pick the report.
 */
async function latestFullPanelId(page: Page) {
  const listed = page.waitForResponse(
    (response) =>
      response.request().method() === "GET" &&
      new URL(response.url()).port === String(apiPort) &&
      new URL(response.url()).pathname === "/reports",
  );
  await page.goto("/reports");
  const { items } = (await (await listed).json()) as {
    items: { id: string; markerCount: number; collectedAt: string }[];
  };
  const panels = items
    .filter((item) => item.markerCount >= 80)
    .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt));
  expect(panels.length, "two full panels in the dense history").toBe(2);
  return panels[0]!.id;
}

for (const locale of ["en", "hi"] as const) {
  test(`the doctor export in ${locale} keeps every marker row whole and the footer on each A4 and Letter page`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    if (locale === "hi") {
      await page.goto("/settings");
      await page.getByTestId("language-select").click();
      await page.getByTestId("language-option-hi").click();
      await expect(page.locator("html")).toHaveAttribute("lang", "hi");
    }
    const reportId = await latestFullPanelId(page);
    await page.goto(`/reports/${reportId}/export`);
    await expect(page.getByTestId("export-download-pdf")).toBeVisible();

    const boxes = page.getByTestId("export-pages").locator("[data-page]");
    await expect(boxes.first()).toBeAttached();
    const layout = await page.evaluate(() => {
      const empty = document.querySelector<HTMLElement>("[data-flow] ~ [data-page]")!;
      const pages = [...document.querySelectorAll<HTMLElement>('[data-testid="export-pages"] > *')];
      return {
        rows: document.querySelectorAll("[data-flow] tr[data-atom]").length,
        placed: pages.flatMap((box) =>
          [...box.querySelectorAll<HTMLElement>("[data-atom]")].map((atom) => atom.dataset.atom),
        ),
        atoms: document.querySelectorAll("[data-flow] [data-atom]").length,
        pagedRows: pages.reduce(
          (sum, box) => sum + box.querySelectorAll("tr[data-atom]").length,
          0,
        ),
        tallest: Math.max(...pages.map((box) => box.offsetHeight)),
        limit: empty.offsetHeight,
        footers: pages.map((box) => box.querySelector("footer")?.textContent ?? ""),
      };
    });
    expect(layout.rows, "the dense full panel has its marker rows").toBeGreaterThan(80);
    expect(layout.pagedRows).toBe(layout.rows);
    expect(new Set(layout.placed).size).toBe(layout.atoms);
    expect(layout.placed).toHaveLength(layout.atoms);
    expect(layout.tallest, "no page box grows past one page").toBeLessThanOrEqual(layout.limit);
    expect(layout.footers.length).toBeGreaterThan(1);
    for (const footer of layout.footers) expect(footer).toContain("Moon Labs");

    for (const format of ["A4", "Letter"] as const) {
      const pdf = await page.pdf({
        format,
        margin: { top: "12mm", right: "12mm", bottom: "12mm", left: "12mm" },
      });
      expect(pdfPages(pdf), `${format}: one PDF page per page box`).toBe(layout.footers.length);
    }
  });
}
