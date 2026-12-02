import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type BrowserContext,
  chromium,
  expect,
  type Locator,
  type Page,
  test,
} from "@playwright/test";
import lighthouse from "lighthouse";
import { pageFunctions } from "lighthouse/core/lib/page-functions.js";
import { apiEnv, landingOrigin, webOrigin } from "../local-env";

type Scores = Record<"performance" | "accessibility" | "best-practices" | "seo", number>;

const email = `e2e-perf-${Date.now()}@example.com`;
const password = "e2e-Password-1";
const debugPort = 9333;
const runs = 3;
const referenceBenchmark = 2000;
const referenceRunner = 3100;
const maxInpMs = 250;
const maxRunMs = 400;

const appBudget = { accessibility: 100, "best-practices": 95, seo: 58 };
const landingBudget = { performance: 75, accessibility: 100, "best-practices": 95, seo: 95 };

let context: BrowserContext;
let page: Page;
let reportPath: string;
let cpuSlowdown: number;

/**
 * Returns the best of 3 Lighthouse benchmark index samples of this machine.
 *
 * @remarks
 * The best sample ignores a moment of load.
 */
async function benchmarkIndex() {
  let benchmark = 0;
  for (let sample = 0; sample < 3; sample++) {
    benchmark = Math.max(benchmark, await page.evaluate(pageFunctions.computeBenchmarkIndex));
  }
  return benchmark;
}

/**
 * Returns the Lighthouse CPU slowdown that makes this machine as slow as the reference phone.
 *
 * @remarks
 * Lighthouse simulates CPU time as the real CPU time times the slowdown, so a slower CI runner scores lower with a fixed 4x.
 * Scaling 4x by the benchmark index (4x at 2000) gives the same phone on every machine.
 */
async function calibratedSlowdown() {
  const benchmark = await benchmarkIndex();
  process.stdout.write(
    `benchmark index ${benchmark}, CPU slowdown ${((4 * benchmark) / referenceBenchmark).toFixed(2)}x\n`,
  );
  return (4 * benchmark) / referenceBenchmark;
}

/**
 * Opens a signed-in browser on the dense history profile and finds its latest report.
 *
 * @remarks
 * It runs in `beforeAll`, not in a test, so a failed budget restarts the worker with a new user and the next page still runs.
 */
test.beforeAll(async () => {
  context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), "mediwise-perf-")), {
    channel: "chromium",
    args: [`--remote-debugging-port=${debugPort}`],
    viewport: { width: 1440, height: 900 },
  });
  page = context.pages()[0] ?? (await context.newPage());
  cpuSlowdown = await calibratedSlowdown();

  await page.goto(`${webOrigin}/signup`);
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(password);
  await page.getByTestId("auth-consent-terms").check();
  await page.getByTestId("auth-consent-health_data").check();
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("profile-menu")).toBeVisible();

  const seeded = execFileSync("pnpm", ["--filter", "@mediwise/api", "db:seed-history", email], {
    env: { ...process.env, ...apiEnv },
    encoding: "utf8",
  });
  const profileId = /seeded profile=([0-9a-f-]+)/.exec(seeded)?.[1];
  if (!profileId) throw new Error(`db:seed-history printed no profile id: ${seeded}`);
  await page.evaluate((id) => localStorage.setItem("activeProfileId", id), profileId);

  await page.addInitScript(() => {
    const slow: Interaction[] = [];
    Object.assign(window, { slowInteractions: slow });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as PerformanceEventTiming[]) {
        if (!entry.interactionId) continue;
        const target = entry.target instanceof Element ? entry.target : null;
        slow.push({
          duration: entry.duration,
          event: entry.name,
          target: target?.closest("[data-testid]")?.getAttribute("data-testid") ?? "page",
        });
      }
    }).observe({ type: "event", durationThreshold: 16, buffered: true } as PerformanceObserverInit);
  });

  await page.goto(webOrigin);
  const link = page.getByTestId("latest-report-link");
  await expect(link).toBeVisible();
  reportPath = (await link.getAttribute("href")) ?? "";
  expect(reportPath).toMatch(/^\/reports\/[0-9a-f-]+$/);
});

test.afterAll(async () => {
  await context.close();
});

/** Returns the median of an odd number of values. */
function median(values: number[]) {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
}

/**
 * Runs Lighthouse on one URL `runs` times with mobile settings and returns the median score of each category.
 *
 * @remarks
 * Lighthouse opens its own tab in the signed-in browser, so `disableStorageReset` keeps the Supabase session.
 * Each HTML report is attached to the test, so a failing run shows the audits in the Playwright report.
 */
async function measure(name: string, url: string) {
  const all: Scores[] = [];
  for (let run = 1; run <= runs; run++) {
    const result = await lighthouse(url, {
      port: debugPort,
      output: "html",
      logLevel: "error",
      disableStorageReset: true,
      onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
      throttling: { cpuSlowdownMultiplier: cpuSlowdown },
    });
    if (!result) throw new Error(`Lighthouse returned no result for ${url}`);
    const { categories } = result.lhr;
    all.push({
      performance: Math.round((categories.performance?.score ?? 0) * 100),
      accessibility: Math.round((categories.accessibility?.score ?? 0) * 100),
      "best-practices": Math.round((categories["best-practices"]?.score ?? 0) * 100),
      seo: Math.round((categories.seo?.score ?? 0) * 100),
    });
    const path = test.info().outputPath(`lighthouse-${name}-${run}.html`);
    writeFileSync(path, result.report as string);
    await test.info().attach(`lighthouse-${name}-${run}`, { path, contentType: "text/html" });
  }
  const scores = Object.fromEntries(
    (Object.keys(all[0]!) as (keyof Scores)[]).map((key) => [key, median(all.map((s) => s[key]))]),
  ) as Scores;
  process.stdout.write(
    `lighthouse ${name}: ${JSON.stringify(scores)}, performance runs ${all.map((s) => s.performance).join(" ")}\n`,
  );
  return scores;
}

/** Fails for each category that scores under its budget, and names the page, the score and the budget. */
function expectWithinBudget(scores: Scores, budget: Scores) {
  for (const key of Object.keys(budget) as (keyof Scores)[]) {
    expect
      .soft(scores[key], `${key} ${scores[key]} is under the budget of ${budget[key]}`)
      .toBeGreaterThanOrEqual(budget[key]);
  }
}

/**
 * Waits two frames.
 *
 * @remarks
 * Event Timing reports an interaction only after the paint that follows it.
 */
async function afterNextPaint(target: Page) {
  await target.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

for (const { name, url, budget } of [
  { name: "home", url: () => webOrigin, budget: { ...appBudget, performance: 76 } },
  {
    name: "report",
    url: () => `${webOrigin}${reportPath}`,
    budget: { ...appBudget, performance: 78 },
  },
  { name: "trends", url: () => `${webOrigin}/trends`, budget: { ...appBudget, performance: 77 } },
  { name: "landing", url: () => landingOrigin, budget: landingBudget },
  { name: "landing-hi", url: () => `${landingOrigin}/hi`, budget: landingBudget },
]) {
  test(`Lighthouse on ${name} stays within its budget on a phone`, async () => {
    expectWithinBudget(await measure(name, url()), budget);
  });
}

type Interaction = { duration: number; event: string; target: string };

/**
 * Measures an interaction `runs` times at 4x the CPU of the median CI runner and checks the median and the worst run.
 *
 * @remarks
 * With a fixed 4x the tab tap followed the runner, from 120 ms at benchmark index 4774 to 296 ms at 2545, and INP times the index stayed within 11%.
 * Scaling 4x by the index over 3100, the median index of the CI runners, measures the same device on every machine, so a slow runner no longer fails a fast tap.
 * The worst-run ceiling fails a regression that shows in only one run of three, which the median hides.
 */
async function expectInpWithinBudget(name: string, measureRun: () => Promise<Interaction>) {
  const rate = (4 * (await benchmarkIndex())) / referenceRunner;
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  const all: Interaction[] = [];
  for (let run = 0; run < runs; run++) all.push(await measureRun());
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });

  const sorted = all.toSorted((a, b) => a.duration - b.duration);
  const inp = sorted[Math.floor(runs / 2)]!;
  const worst = sorted.at(-1)!;
  process.stdout.write(
    `inp ${name}: ${inp.duration} ms, CPU slowdown ${rate.toFixed(2)}x, runs ${all.map((i) => `${i.duration} (${i.target})`).join(" ")}\n`,
  );
  expect
    .soft(inp.duration, `INP ${inp.duration} ms, ${inp.event} on ${inp.target}`)
    .toBeLessThan(maxInpMs);
  expect(
    worst.duration,
    `worst run ${worst.duration} ms, ${worst.event} on ${worst.target}`,
  ).toBeLessThan(maxRunMs);
}

/** Clicks each control in turn and waits for the paint after each click, as a person does. */
async function clickInTurn(controls: Locator[]) {
  for (const control of controls) {
    await control.click();
    await afterNextPaint(page);
  }
}

/**
 * Clicks every category, direction and status chip and both sort buttons twice, then closes the sheet.
 *
 * @remarks
 * From the `md` width the category chips sit in a row on the page and the modal Sort and filter sheet holds the rest,
 * so the row goes first.
 *
 * @param full - Clicks each direction and status chip twice in a row, so the full list returns after each chip.
 */
async function filterPass(full = false) {
  const filters = page.getByTestId("trend-filters");
  const wide = (page.viewportSize()?.width ?? 0) >= 768;
  const chips = page.locator('[data-testid^="trend-category-"]');
  const allChip = page.getByTestId("trend-category-all");
  if (wide) {
    const row = await chips.all();
    await clickInTurn([...row, ...row, allChip]);
  }
  await filters.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await afterNextPaint(page);
  const categories = wide ? [] : await chips.all();
  const toggles = await page
    .locator('[data-testid^="trend-direction-"], [data-testid^="trend-status-"]')
    .all();
  const sorts = [page.getByTestId("trend-sort-name"), page.getByTestId("trend-sort-change")];
  const once = [...categories, ...toggles, ...sorts];
  const order = full
    ? [...categories, ...categories, ...toggles.flatMap((chip) => [chip, chip]), ...sorts, ...sorts]
    : [...once, ...once];
  await clickInTurn([...order, ...(wide ? [] : [allChip])]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/**
 * Returns the slowest Trends interaction over one filter pass on the capped list and one on the full list.
 *
 * @remarks
 * With fewer than 50 interactions on a page, INP is the slowest one.
 */
async function slowestInteraction() {
  const recorded = () =>
    page.evaluate(
      () => (window as unknown as { slowInteractions: Interaction[] }).slowInteractions,
    );
  await page.goto(`${webOrigin}/trends`);
  await expect(page.getByTestId("trend-filters")).toBeVisible();
  await filterPass();
  const capped = await recorded();
  await page.goto(`${webOrigin}/trends`);
  await expect(page.getByTestId("trend-filters")).toBeVisible();
  const more = page
    .getByRole("region", { name: "All markers" })
    .getByRole("button", { name: /^Show all/ });
  await expect(more).toBeVisible();
  await clickInTurn([more]);
  await expect.poll(() => page.getByTestId("trend-row").count()).toBeGreaterThan(10);
  await filterPass(true);
  return [...capped, ...(await recorded())].reduce((a, b) => (b.duration > a.duration ? b : a), {
    duration: 0,
    event: "none",
    target: "none",
  });
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`INP on trends at ${viewport.width} px stays under ${maxInpMs} ms with a 4x CPU throttle`, async () => {
    await page.setViewportSize(viewport);
    await expectInpWithinBudget(`trends ${viewport.width} px`, slowestInteraction);
  });
}

/**
 * Loads Home at 390 px, taps the Reports, Trends and Home tabs, and returns the slowest tap.
 *
 * @remarks
 * Each tap waits for the page it opens and its paint, as a person does before the next tap.
 */
async function slowestTabTap() {
  await page.goto(webOrigin);
  await expect(page.getByTestId("latest-report-link")).toBeVisible();
  const bar = page.getByTestId("mobile-tab-bar");
  for (const [tab, ready] of [
    ["Reports", page.locator('main li a[href^="/reports/"]').first()],
    ["Trends", page.getByTestId("trend-filters").or(page.getByTestId("trend-row")).first()],
    ["Home", page.getByTestId("latest-report-link")],
  ] as const) {
    await bar.getByRole("link", { name: tab, exact: true }).click();
    await expect(ready).toBeVisible();
    await afterNextPaint(page);
  }
  const slow = await page.evaluate(
    () => (window as unknown as { slowInteractions: Interaction[] }).slowInteractions,
  );
  return slow.reduce((a, b) => (b.duration > a.duration ? b : a), {
    duration: 0,
    event: "none",
    target: "none",
  });
}

test(`a tab tap at 390 px stays under ${maxInpMs} ms with a 4x CPU throttle`, async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expectInpWithinBudget("tab tap 390 px", slowestTabTap);
});
