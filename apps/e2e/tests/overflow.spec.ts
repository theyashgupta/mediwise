import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { adminUserId, apiEnv, apiPort, webOrigin } from "../local-env";
import { runCommand } from "../run-command";

type Failure = { key?: string; message: string };

const legacy = Object.entries({
  "MEDI-232-O1": [
    "320px /profiles html scrollWidth",
    "320px /profiles #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(1) outside viewport",
    "320px /profiles #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(2) outside viewport",
    '320px /profiles [data-testid="ask-launcher"] outside viewport',
    '320px /profiles [data-testid="mobile-tab-bar"] outside viewport',
    "320px /profiles add html scrollWidth",
    "320px /profiles add #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(1) outside viewport",
    "320px /profiles add #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(2) outside viewport",
    '320px /profiles add [data-testid="ask-launcher"] outside viewport',
    '320px /profiles add [data-testid="mobile-tab-bar"] outside viewport',
    "320px /profiles add html > body:nth-child(2) > div:nth-child(4) outside viewport",
    "320px /profiles add html > body:nth-child(2) > div:nth-child(5) outside viewport",
    "320px /profiles edit html scrollWidth",
    "320px /profiles edit #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(1) outside viewport",
    "320px /profiles edit #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(2) outside viewport",
    '320px /profiles edit [data-testid="ask-launcher"] outside viewport',
    '320px /profiles edit [data-testid="mobile-tab-bar"] outside viewport',
    "320px /profiles edit html > body:nth-child(2) > div:nth-child(4) outside viewport",
    "320px /profiles edit html > body:nth-child(2) > div:nth-child(5) outside viewport",
    "390px /profiles html scrollWidth",
    "390px /profiles #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(1) outside viewport",
    "390px /profiles #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(2) outside viewport",
    '390px /profiles [data-testid="ask-launcher"] outside viewport',
    '390px /profiles [data-testid="mobile-tab-bar"] outside viewport',
    "390px /profiles add html scrollWidth",
    "390px /profiles add #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(1) outside viewport",
    "390px /profiles add #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(2) outside viewport",
    '390px /profiles add [data-testid="ask-launcher"] outside viewport',
    '390px /profiles add [data-testid="mobile-tab-bar"] outside viewport',
    "390px /profiles add html > body:nth-child(2) > div:nth-child(4) outside viewport",
    "390px /profiles add html > body:nth-child(2) > div:nth-child(5) outside viewport",
    "390px /profiles edit html scrollWidth",
    "390px /profiles edit #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(1) outside viewport",
    "390px /profiles edit #content > div:nth-child(1) > div:nth-child(2) > ul:nth-child(1) > li:nth-child(2) outside viewport",
    '390px /profiles edit [data-testid="ask-launcher"] outside viewport',
    '390px /profiles edit [data-testid="mobile-tab-bar"] outside viewport',
    "390px /profiles edit html > body:nth-child(2) > div:nth-child(4) outside viewport",
    "390px /profiles edit html > body:nth-child(2) > div:nth-child(5) outside viewport",
  ],
  "MEDI-232-O3": [
    "320px /compare #content > div:nth-child(2) > div:nth-child(2) > div:nth-child(3) > table:nth-child(1) > tbody:nth-child(2) > tr:nth-child(2) > td:nth-child(3) > span:nth-child(1) > span:nth-child(2) outside #content > div:nth-child(2) > div:nth-child(2) > div:nth-child(3)",
    "320px /compare #content > div:nth-child(2) > div:nth-child(2) > div:nth-child(3) > table:nth-child(1) > tbody:nth-child(2) > tr:nth-child(3) > td:nth-child(3) > span:nth-child(1) > span:nth-child(2) outside #content > div:nth-child(2) > div:nth-child(2) > div:nth-child(3)",
  ],
  "MEDI-232-O4": [
    "320px /dev/kitchen-sink #content > div:nth-child(1) > div:nth-child(2) > section:nth-child(1) > div:nth-child(2) > section:nth-child(10) > div:nth-child(3) > div:nth-child(1) outside viewport",
    "320px /dev/kitchen-sink #content > div:nth-child(1) > div:nth-child(2) > section:nth-child(1) > div:nth-child(2) > section:nth-child(22) > div:nth-child(2) > div:nth-child(2) > div:nth-child(1) > div:nth-child(3) > button:nth-child(2) outside #content > div:nth-child(1) > div:nth-child(2) > section:nth-child(1) > div:nth-child(2) > section:nth-child(22) > div:nth-child(2) > div:nth-child(2) > div:nth-child(1)",
    "320px /dev/kitchen-sink #content > div:nth-child(1) > div:nth-child(2) > section:nth-child(2) > div:nth-child(2) > section:nth-child(10) > div:nth-child(3) > div:nth-child(1) outside viewport",
    "320px /dev/kitchen-sink #content > div:nth-child(1) > div:nth-child(2) > section:nth-child(2) > div:nth-child(2) > section:nth-child(22) > div:nth-child(2) > div:nth-child(2) > div:nth-child(1) > div:nth-child(3) > button:nth-child(2) outside #content > div:nth-child(1) > div:nth-child(2) > section:nth-child(2) > div:nth-child(2) > section:nth-child(22) > div:nth-child(2) > div:nth-child(2) > div:nth-child(1)",
    "390px /dev/kitchen-sink #content > div:nth-child(1) > div:nth-child(2) > section:nth-child(1) > div:nth-child(2) > section:nth-child(10) > div:nth-child(3) > div:nth-child(1) outside viewport",
    "390px /dev/kitchen-sink #content > div:nth-child(1) > div:nth-child(2) > section:nth-child(2) > div:nth-child(2) > section:nth-child(10) > div:nth-child(3) > div:nth-child(1) outside viewport",
  ],
}).flatMap(([defect, keys]) => keys.map((key) => ({ key, defect })));

const unreachable = new Map([
  ["/auth/callback", "finishOAuth always redirects before rendering a page"],
]);

function routes() {
  const source = readFileSync(new URL("../../web/src/routeTree.gen.ts", import.meta.url), "utf8");
  const body = /interface FileRoutesByFullPath\s*\{([^}]*)\}/.exec(source)?.[1];
  if (!body) throw new Error("Missing FileRoutesByFullPath");
  return body
    .trim()
    .split("\n")
    .map((line) => {
      const path = /^\s*['"]([^'"]+)['"]\s*:/.exec(line)?.[1];
      if (!path) throw new Error(`Unknown route declaration ${line}`);
      return path;
    });
}

function measureOverflow() {
  const root = document.documentElement;
  const width = root.clientWidth;
  const failures: { key: string; pixels: number }[] = [];
  if (root.scrollWidth > width)
    failures.push({ key: "html scrollWidth", pixels: root.scrollWidth - width });

  const generated =
    /[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}|radix-|_r_[a-z0-9]+_|:r[a-z0-9]+:/i;
  function selector(node: Element): string {
    const id = node.getAttribute("data-testid");
    if (id && !generated.test(id)) {
      const testId = `[data-testid="${CSS.escape(id)}"]`;
      if (document.querySelectorAll(testId).length === 1) return testId;
    }
    if (node.id && !generated.test(node.id)) return "#" + CSS.escape(node.id);
    const parent = node.parentElement;
    if (!parent) return node.localName;
    return `${selector(parent)} > ${node.localName}:nth-child(${Array.from(parent.children).indexOf(node) + 1})`;
  }

  function check(
    node: Element,
    box: DOMRect,
    left: number,
    right: number,
    boundary: string | Element,
  ) {
    const pixels = Math.max(left - box.left, box.right - right);
    if (pixels <= 0.5) return false;
    const target = typeof boundary === "string" ? boundary : selector(boundary);
    failures.push({ key: `${selector(node)} outside ${target}`, pixels });
    return true;
  }

  /** PDF pagination lays out a second, non-interactive copy entirely outside the screen. */
  function isPrintCopy(node: Element, style: CSSStyleDeclaration, box: DOMRect) {
    return (
      node.parentElement?.matches('[data-paged][aria-hidden="true"]') &&
      style.position === "fixed" &&
      style.pointerEvents === "none" &&
      box.right <= 0
    );
  }

  type Boundary = { node: Element | "viewport"; left: number; right: number };
  function inspect(node: Element, boundaries: Boundary[]) {
    const style = getComputedStyle(node);
    if (
      style.display === "none" ||
      style.opacity === "0" ||
      node.matches(".sr-only") ||
      style.clip === "rect(0px, 0px, 0px, 0px)"
    )
      return;
    const box = node.getBoundingClientRect();
    if (isPrintCopy(node, style, box)) return;
    if (box.width && box.height && style.visibility === "visible") {
      const remaining = boundaries.filter(
        (boundary) => !check(node, box, boundary.left, boundary.right, boundary.node),
      );
      const protrudes = remaining.length !== boundaries.length;
      if (
        !protrudes &&
        node !== document.body &&
        node.matches(".overflow-x-auto, .overflow-x-scroll") &&
        (style.overflowX === "auto" || style.overflowX === "scroll") &&
        node.scrollWidth > node.clientWidth &&
        box.left >= 0 &&
        box.right <= width &&
        boundaries.every(({ left, right }) => box.left >= left && box.right <= right)
      ) {
        boundaries = [];
      } else if (protrudes || node.matches('[data-slot="card"], .bg-card')) {
        boundaries = [...remaining, { node, left: box.left, right: box.right }];
      }
    }
    for (const child of Array.from(node.children)) inspect(child, boundaries);
  }
  inspect(document.body, [{ node: "viewport", left: 0, right: width }]);
  return failures;
}

test("the gate detects document overflow, clipped content and a protruding card child", async ({
  page,
}) => {
  await page.setContent(`<!doctype html><style>body { margin:0 } div { height:10px }</style>
  <div id="wide" style="width:calc(100vw + 20px)"><div id="nested"></div></div>
  <div style="position:relative;left:-0.5px"></div>
  <div style="overflow:hidden"><div id="clipped" style="width:calc(100vw + 10px)"></div></div>
  <div class="overflow-x-auto bg-card" style="width:100px;overflow-x:auto"><div id="table" style="width:200vw"></div></div>
  <div style="overflow-y:auto"><div id="vertical-child" style="width:calc(100vw + 6px)"></div></div>
  <div id="sheet" style="position:fixed;left:0;width:calc(100vw + 8px)">
    <div><div id="sheet-child" style="width:calc(100% + 7px)"></div></div>
  </div>
  <div id="card" class="bg-card" style="width:100px;overflow:hidden"><div id="child" style="width:105px"></div></div>`);
  const issues = await page.evaluate(measureOverflow);
  expect(issues.filter(({ key }) => key.includes("#wide") || key.includes("#nested"))).toHaveLength(
    1,
  );
  expect(issues).toEqual([
    { key: "html scrollWidth", pixels: 20 },
    { key: "#wide outside viewport", pixels: 20 },
    { key: "#clipped outside viewport", pixels: 10 },
    { key: "#vertical-child outside viewport", pixels: 6 },
    { key: "#sheet outside viewport", pixels: 8 },
    { key: "#sheet-child outside #sheet", pixels: 7 },
    { key: "#child outside #card", pixels: 5 },
  ]);
});

async function authenticate(page: Page, admin = false) {
  const email = admin ? "arjun.demo@example.com" : `e2e-overflow-${Date.now()}@example.com`;
  const password = "e2e-Password-1";
  if (admin) {
    const key = apiEnv.SUPABASE_SERVICE_ROLE_KEY;
    const result = await page.request.post(`${apiEnv.SUPABASE_URL}/auth/v1/admin/users`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      data: { id: adminUserId, email, password, email_confirm: true },
    });
    expect([200, 422]).toContain(result.status());
  }
  await page.goto(admin ? "/login" : "/signup");
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(password);
  if (!admin) {
    await page.getByTestId("auth-consent-terms").check();
    await page.getByTestId("auth-consent-health_data").check();
  }
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("user-menu")).toBeVisible();
  if (admin) return;
  runCommand("pnpm", ["--filter", "@mediwise/api", "db:seed-history", email], {
    env: { ...process.env, ...apiEnv },
    stdio: ["ignore", "ignore", "pipe"],
  });
  await page.goto("/");
  const switcher = page.locator("header").getByTestId("profile-switcher-inline");
  await switcher.click();
  await page.getByTestId("profile-option").filter({ hasText: "Dense History" }).click();
  await expect(switcher).toContainText("Dense History");
}

async function fullPanel(page: Page) {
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
  if (!panel) throw new Error("Missing dense full panel");
  return `/reports/${panel.id}`;
}

async function createEpisode(page: Page, report: string) {
  await page.goto(report);
  await page.getByRole("heading", { name: "Episode", exact: true }).click();
  await page.locator("#report-episode-name").fill("Follow-up");
  await page.getByRole("button", { name: "Add to the episode" }).click();
  const link = page.getByRole("link", { name: "Follow-up", exact: true });
  await expect(link).toBeVisible();
  return link.evaluate((node) => (node as HTMLAnchorElement).pathname);
}

async function share(page: Page, report: string) {
  await page.goto(report + "/export");
  await page.getByTestId("report-share").click();
  return new URL(await page.getByTestId("share-link").inputValue()).pathname;
}

async function settled(page: Page, route: string, ready: Locator) {
  await expect(ready).toBeVisible();
  if (route === "/admin") {
    await expect(page.getByRole("heading", { name: "Failed reads", exact: true })).toBeVisible();
  }
  if (route !== "/dev/kitchen-sink") {
    await expect(
      page.locator('[data-slot="skeleton"]:visible, [role="alert"]:visible'),
    ).toHaveCount(0);
  }
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => undefined)),
    );
  });
  await expect(ready).toBeVisible();
}

async function sweep(page: Page, width: number, failures: Failure[]) {
  const covered = new Set<string>();
  const id = (name: string) => page.getByTestId(name);
  const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
  async function attempt(label: string, run: () => Promise<void>) {
    try {
      await run();
    } catch (error) {
      failures.push({ message: `${width}px ${label} ${String(error)}` });
    }
  }
  async function visit(
    route: string,
    ready: Locator,
    path: string | (() => Promise<string>) = route,
    form?: { name: string; trigger: Locator },
  ) {
    covered.add(route);
    const label = `${route}${form ? " " + form.name : ""}`;
    await attempt(label, async () => {
      const target = typeof path === "string" ? path : await path();
      const expected = target.replace(/\/$/, "") || "/";
      const pattern = route.replace(/\/$/, "").replace(/\$\w+/g, "[^/]+") || "/";
      expect(expected).toMatch(new RegExp(`^${pattern}$`));
      const response = await page.goto(expected);
      expect(response?.ok()).toBe(true);
      expect(response?.request().redirectedFrom()).toBeNull();
      if (form) await form.trigger.dispatchEvent("click");
      await settled(page, route, ready);
      expect(new URL(page.url()).pathname.replace(/\/$/, "") || "/").toBe(expected);
      expect(await page.evaluate(() => document.documentElement.clientWidth)).toBe(width);
      for (const issue of await page.evaluate(measureOverflow)) {
        const key = `${width}px ${label} ${issue.key}`;
        failures.push({ key, message: `${key} +${issue.pixels}px` });
      }
    });
  }

  await attempt("touch emulation", async () => {
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
  });
  for (const [path, name] of Object.entries({
    "/login": "Sign in",
    "/signup": "Create an account",
    "/forgot-password": "Reset your password",
    "/reset-password": "This link does not work",
    "/terms": "Terms of use",
    "/privacy": "Privacy policy",
    "/refunds": "Refund policy",
    "/contact": "Contact",
    "/delete-account": "Delete your MediWise account",
  }))
    await visit(path, page.getByRole("heading", { name, exact: true, level: 1 }));

  await attempt("seed Dense History", () => authenticate(page));
  await visit("/", id("latest-report-link"));
  await visit("/ask", id("assistant-input"));
  await visit("/compare", id("compare-summary"));
  await visit("/credits", page.locator('[data-testid^="pack-buy-"]').first());
  await visit("/dev/kitchen-sink", id("score-ring-widest").first());
  await visit("/year-review", button("Print"));
  await visit("/reports/upload", id("upload-submit"));
  await visit("/trends/", id("trend-row").first());
  await visit("/trends/$markerKey", id("value-chart"), "/trends/glucose_fasting");
  await visit("/profiles", id("profile-card").filter({ hasText: "Dense History" }));
  for (const [name, trigger] of [
    ["add", id("profile-add")],
    ["edit", button("Edit Dense History")],
  ] as const) {
    await visit("/profiles", page.getByRole("dialog").getByTestId("profile-dob"), "/profiles", {
      name,
      trigger,
    });
  }
  await visit("/settings", button(/^Date of birth\b/));
  for (const name of ["Date of birth", "Sex", "Ancestry"]) {
    await visit("/settings", id("profile-dob"), "/settings", {
      name,
      trigger: button(new RegExp("^" + name + "\\b")),
    });
  }
  await visit("/settings", page.getByRole("textbox", { name: "Name" }), "/settings", {
    name: "name",
    trigger: button(/^Name\b/),
  });
  await visit("/settings", page.locator("input[type=password]").first(), "/settings", {
    name: "password",
    trigger: button("Change password"),
  });
  await visit("/reports/", page.getByRole("region", { name: "Ready" }).getByRole("link").first());
  let report = "";
  await attempt("full panel", async () => {
    report = await fullPanel(page);
  });
  await visit("/reports/$reportId", id("report-done"), report);
  await visit(
    "/reports/$reportId/markers/$markerKey",
    page.getByRole("heading", { level: 1, name: /vitamin b12/i }),
    report + "/markers/vitamin_b12",
  );
  await visit("/reports/$reportId/export", id("export-download-pdf"), report + "/export");
  await visit("/episodes/$episodeId", id("episode-settings-name"), () =>
    createEpisode(page, report),
  );
  await visit("/share/$token", id("export-download-pdf"), () => share(page, report));
  await attempt("admin login", async () => {
    await page.evaluate(() => localStorage.clear());
    await authenticate(page, true);
  });
  await visit("/admin", id("admin-filters"));
  for (const route of routes())
    if (!covered.has(route) && !unreachable.has(route))
      failures.push({ message: `${width}px missing case for ${route}` });
}

test("every phone route and edit form fits its viewport and cards", async ({ browser }) => {
  test.setTimeout(480_000);
  const failures: Failure[] = [];
  for (const width of [320, 390]) {
    const page = await browser.newPage({
      baseURL: webOrigin,
      viewport: { width, height: 844 },
      hasTouch: true,
      isMobile: true,
      locale: "en-GB",
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(15000);
    try {
      await sweep(page, width, failures);
    } finally {
      await page.close();
    }
  }
  for (const { key, defect } of legacy) {
    const index = failures.findIndex((failure) => failure.key === key);
    if (index === -1) failures.push({ message: `Remove resolved ${defect}: ${key}` });
    else failures.splice(index, 1);
  }
  const messages = failures.map((failure) => failure.message);
  expect(messages, messages.join("\n")).toEqual([]);
});
