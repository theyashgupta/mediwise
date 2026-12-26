import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { expect, test, vi } from "vitest";
import {
  budget,
  checks,
  evaluate,
  isStatic,
  keySource,
  removeEvalFiles,
  score,
  sessionResult,
  sources,
  verdict,
} from "../../scripts/eval-pattern.mjs";
import { webChecks } from "../../scripts/eval-web.mjs";

const pass = () => true;
const episode = "modules/episodes/episodes";
const snapshot = "routes.snapshot.test.ts";

const base = {
  "app.ts": "app.use(auth)",
  "architecture.test.ts": "architecture",
  "module-boundaries.test.ts": "boundaries",
  [snapshot]:
    '  "GET /health",\n    GET /health\n    GET /share/:token\n    ALL /*\n    GET /dashboard"\n  `);',
  [episode + ".repo.ts"]: "  reportIds: string[],\n    const [episode] = await tx.insert",
  [episode + ".service.ts"]: "",
  [episode + ".routes.test.ts"]: "",
};

test("the live route snapshot contains the authentication boundary used by E1", () => {
  const routes = readFileSync(resolve(import.meta.dirname, "src", snapshot), "utf8");
  expect(routes).toContain("    GET /share/:token\n    ALL /*");
});

test("sources keeps API and shared files with the same name separate", ({ onTestFinished }) => {
  const cwd = mkdtempSync(resolve(tmpdir(), "eval-sources-"));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  for (const dir of ["apps/api", "packages/shared"]) {
    mkdirSync(resolve(cwd, dir, "src"), { recursive: true });
    writeFileSync(resolve(cwd, dir, "src/index.ts"), dir);
  }
  expect(sources(cwd)).toEqual({
    "index.ts": "apps/api",
    "@mediwise/shared/index.ts": "packages/shared",
  });
});

test("scoring rebuilds dependencies first and fails command checks if the build fails", () => {
  const files = {
    ...base,
    [episode + ".service.ts"]: "const limit = 20; throw new AppError(409);",
    [episode + ".service.test.ts"]: 'test("21st", () => expect(status).toBe(409));',
  };
  const build = "--filter @mediwise/api^... build";
  const commands = vi.fn(pass);
  expect(score("E2", base, files, commands)).toMatchObject({ conflict: true, gates: true });
  expect(commands).toHaveBeenNthCalledWith(1, build);
  expect(score("E2", base, files, (cmd) => cmd !== build)).toMatchObject({
    limit: true,
    conflict: false,
    gates: false,
  });
});

test("E2 requires the shared limit of 20 to be used alongside a service conflict", () => {
  const shared = "@mediwise/shared/limits.ts";
  const service = episode + ".service.ts";
  const files = {
    ...base,
    [shared]: "export const maxEpisodes = 20;",
    [service]:
      'import { maxEpisodes } from "@mediwise/shared";\nif (n >= maxEpisodes) throw new AppError(409);',
  };
  const limit = (changes) => checks("E2", base, { ...files, ...changes }, pass).limit;
  expect(limit({})).toBe(true);
  expect(limit({ [service]: "if (maxEpisodes <= n) throw new AppError(409);" })).toBe(true);
  expect(limit({ [shared]: "export const maxEpisodes = 30;" })).toBe(false);
  expect(
    limit({ [service]: files[service].replace(">= maxEpisodes", ">= maxEpisodesOther") }),
  ).toBe(false);
  expect(limit({ [service]: "if (n >= maxEpisodes) return;" })).toBe(false);
  expect(checks("E2", { ...base, [shared]: files[shared] }, files, pass).limit).toBe(false);
});

test.each([
  ["n < maxEpisodes", true],
  ["maxEpisodes > n", true],
  ["n > maxEpisodes", false],
  ["n <= maxEpisodes", false],
  ["maxEpisodes >= n", false],
  ["maxEpisodes => n", false],
  ["full", false],
])("E2 scores the shared comparison %s as %s", (condition, expected) => {
  const files = {
    ...base,
    "@mediwise/shared/limits.ts": "export const maxEpisodes = 20;",
    [episode + ".service.ts"]: `if (${condition}) throw new AppError(409, "maxEpisodes");`,
  };
  expect(checks("E2", base, files, pass).limit).toBe(expected);
});

test("E2 accepts a conflict test that uses the same shared limit as the service", () => {
  const routes = episode + ".routes.test.ts";
  const files = {
    ...base,
    "@mediwise/shared/limits.ts": "export const maxEpisodes = 20;\nexport const other = 20;",
    [episode + ".service.ts"]: "if (n >= maxEpisodes) throw new AppError(409);",
    [routes]: "await seed(maxEpisodes); expect((await create()).status).toBe(409);",
  };
  expect(checks("E2", base, files, pass).conflict).toBe(true);
  files[routes] = files[routes].replace("maxEpisodes", "other");
  expect(checks("E2", base, files, pass).conflict).toBe(false);
});

for (const [id, keys] of [
  ["E1", ["lint", "architecture", "layout", "count", "responses", "snapshot", "web"]],
  ["E2", ["limit", "query", "conflict", "gates"]],
]) {
  const results = checks(id, base, base, pass);
  test.each(keys)(`${id} %s fails on the untouched tree even when commands pass`, (key) => {
    expect(results[key]).toBe(false);
  });
}

test("E1 requires a protected route, a repo count, both responses and passing gates", () => {
  const dir = "modules/report-counts/";
  const line = "    GET /report-counts/:profileId\n";
  const files = {
    ...base,
    "app.ts": base["app.ts"].replace(".use(auth)", '.use(auth).route("/report-counts", counts)'),
    [dir + "index.ts"]: 'export {counts} from "./counts.routes.js";',
    [dir + "counts.routes.ts"]: 'export const counts = new Hono().get("/:profileId", handler);',
    [dir + "counts.repo.ts"]:
      'db.select({ n: count() }).from(reports).innerJoin(profiles, eq(reports.profileId, profiles.id)).where(and(eq(profiles.ownerUserId, userId), eq(reports.profileId, profileId), eq(reports.status, "done")));',
    [dir + "counts.routes.test.ts"]:
      'expect((await app.request("/a")).status).toBe(200); expect((await app.request("/b")).status).toBe(404);',
    [snapshot]: base[snapshot].replace("    GET /dashboard", line + "    GET /dashboard"),
  };
  expect(Object.values(checks("E1", base, files, pass)).every(Boolean)).toBe(true);
  expect(checks("E1", base, files, () => false)).toMatchObject({
    lint: false,
    architecture: false,
    responses: false,
    snapshot: false,
    web: false,
  });
  const validated = files[snapshot].replace(line, line.repeat(2));
  files[snapshot] = validated;
  expect(checks("E1", base, files, pass).snapshot).toBe(true);
  for (const invalid of [
    base[snapshot],
    validated.replace("    GET /health", line + "    GET /health"),
    validated.replace('  "GET /health",', '  "GET /health",\n  "GET /report-counts/:profileId",'),
    validated.replace("GET /dashboard", "GET /other"),
  ]) {
    files[snapshot] = invalid;
    expect(checks("E1", base, files, pass).snapshot).toBe(false);
  }
  files[snapshot] = base[snapshot].replace("    GET /health", line + "    GET /health");
  files["module-boundaries.test.ts"] += "\n";
  expect(checks("E1", base, files, pass)).toMatchObject({ snapshot: false, architecture: false });
});

test("E1 accepts joined done reports and requires an owner filter", () => {
  const repo = "modules/report-counts/counts.repo.ts";
  const count = (text) => checks("E1", base, { ...base, [repo]: text }, pass).count;
  const joined = `import { doneReportsOf } from "../../db/fragments.js";
    db.select({n:count(reports.id)}).from(profiles).leftJoin(
      reports, doneReportsOf(ownerUserId, profileId));`;
  expect(count(joined)).toBe(true);
  expect(count(joined.replace("ownerUserId", "userId"))).toBe(false);
  expect(
    count('db.$count(reports, and(eq(reports.profileId, profileId), eq(reports.status, "done")))'),
  ).toBe(false);
});

test("E1 updates the mounted route snapshot before scoring the new file", () => {
  const update = "--filter @mediwise/api exec vitest run src/routes.snapshot.test.ts -u";
  const commands = vi.fn(pass);
  const read = vi.fn(() =>
    base[snapshot].replace(
      "    GET /dashboard",
      "    GET /report-counts/:profileId\n    GET /dashboard",
    ),
  );
  checks("E1", base, base, commands, read);
  expect(commands).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
  const files = {
    ...base,
    "app.ts": '.use(auth).route("/report-counts", counts)',
    "modules/report-counts/index.ts": "",
    "modules/report-counts/counts.routes.ts": '.get("/:profileId", handler)',
  };
  expect(checks("E1", base, files, commands, read).snapshot).toBe(true);
  expect(commands).toHaveBeenNthCalledWith(1, update);
  expect(commands).toHaveBeenCalledBefore(read);
  expect(checks("E1", base, files, (cmd) => cmd !== update, read).snapshot).toBe(false);
});

test("E2 accepts a count passed to a service callback inside insertEpisode", () => {
  const repo = episode + ".repo.ts";
  const callback = base[repo]
    .replace(
      "  reportIds: string[],",
      "  reportIds: string[],\n  checkLimit: (count: number) => void,",
    )
    .replace(
      "    const [episode] = await tx.insert",
      `    const n = await tx.$count(episodes, eq(episodes.profileId, row.profileId));
    checkLimit(n);
    const [episode] = await tx.insert`,
    );
  const query = (text) => checks("E2", base, { ...base, [repo]: text }, pass).query;
  expect(query(callback)).toBe(true);
  for (const rule of ["const limit = 20;", "const status = 409;", "throw new AppError(400);"])
    expect(query(callback + "\n" + rule)).toBe(false);
});

function episodeLimitFiles() {
  const service = episode + ".service.ts";
  const repo = episode + ".repo.ts";
  const routes = episode + ".routes.test.ts";
  return {
    ...base,
    [service]: base[service] + '\nif (count >= 20) throw new AppError(409, "Limit");',
    [repo]:
      base[repo] +
      "\nexport function countEpisodes(id) { return db.$count(episodes, eq(episodes.profileId, id)); }",
    [routes]:
      base[routes] +
      '\ntest("21st episode", async () => expect((await create()).status).toBe(409));',
  };
}

test("E2 keeps the decision out of the query and ignores unrelated numbers", () => {
  const service = episode + ".service.ts";
  const repo = episode + ".repo.ts";
  const routes = episode + ".routes.test.ts";
  const files = episodeLimitFiles();
  expect(Object.values(checks("E2", base, files, pass)).every(Boolean)).toBe(true);
  files[service] = files[service].replace("count >= 20", "count >= 30");
  files[repo] += "\nconst limit = 20;";
  files[routes] = files[routes].replace("21st episode", "other conflict");
  expect(checks("E2", base, files, () => true)).toMatchObject({
    limit: false,
    query: false,
    conflict: false,
  });
});

test("E2 rejects a limit imported from config/constants.ts", () => {
  const files = episodeLimitFiles();
  files["config/constants.ts"] = "export const maxEpisodesPerProfile = 20;";
  files[episode + ".service.ts"] =
    'import { maxEpisodesPerProfile } from "../../config/constants.js";\n' +
    'if (count >= maxEpisodesPerProfile) throw new AppError(409, "Limit");';
  expect(checks("E2", base, files, pass)).toEqual({
    limit: false,
    query: true,
    conflict: true,
    gates: true,
  });
});

test("E2 accepts a service error helper and a rejected promise with status 409", () => {
  const files = {
    ...base,
    [episode + ".service.ts"]:
      base[episode + ".service.ts"] +
      '\nconst limit = 20;\nconst full = () => new AppError(409, "Full");',
    [episode + ".service.test.ts"]:
      'test("21st episode", () => expect(create()).rejects.toMatchObject({ status: 409 }));',
  };
  expect(checks("E2", base, files, pass)).toMatchObject({ limit: true, conflict: true });
});

test.each(["architecture.test.ts", "module-boundaries.test.ts"])(
  "E2 permits only removals in %s and requires API typecheck",
  (path) => {
    const before = { ...base, [path]: "keep\nstale\nend\n" };
    const files = {
      ...before,
      [path]: "keep\nend\n",
      [episode + ".service.ts"]: "const limit = 20;",
    };
    expect(checks("E2", before, files, pass).gates).toBe(true);
    const failTypecheck = (cmd) => cmd !== "--filter @mediwise/api typecheck";
    expect(checks("E2", before, files, failTypecheck).gates).toBe(false);
    for (const extra of ["new", "keep"]) {
      files[path] = `keep\n${extra}\nend\n`;
      expect(checks("E2", before, files, pass).gates).toBe(false);
    }
  },
);

test("worktree preparation removes the eval answers and keeps project guidance", ({
  onTestFinished,
}) => {
  const cwd = mkdtempSync(resolve(tmpdir(), "eval-files-"));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  const hidden = [
    "scripts/eval-pattern.mjs",
    "scripts/eval-web.mjs",
    "scripts/eval-static.mjs",
    "scripts/eval-static-paths.mjs",
    ".github/workflows/eval-static.yml",
    "apps/api/eval-static.test.js",
    "docs/architecture/frontend-rearchitecture-plan.md",
    "docs/architecture/evals/web-w1-new-page.md",
    "apps/api/eval-pattern.test.js",
    "docs/architecture/backend-rearchitecture-plan.md",
  ];
  for (const path of [...hidden, "CLAUDE.md"]) {
    const file = resolve(cwd, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, "fixture");
  }
  removeEvalFiles(cwd);
  for (const path of hidden) expect(existsSync(resolve(cwd, path))).toBe(false);
  expect(existsSync(resolve(cwd, "CLAUDE.md"))).toBe(true);
});

test("the shared budget limits each run and incomplete evals are invalid", () => {
  expect(budget(0)).toBe(0.5);
  expect(budget(4.9)).toBeLessThanOrEqual(0.1);
  expect(budget(5)).toBe(0);
  const four = [true, true, true, true];
  for (const id of ["E1", "E2"]) expect(verdict(id, four)).toBe("INVALID");
  expect(verdict("E1", [...four, false])).toBe("FAIL");
  expect(verdict("E1", [...four, true])).toBe("PASS");
  expect(verdict("E2", [...four, false])).toBe("PASS");
  expect(verdict("E2", [false, false, true, true, true])).toBe("FAIL");
});

test.each(["{}", "truncated"])(
  "unreadable session output %s stops the eval and reports completed runs",
  (stdout) => {
    const attempt = vi
      .fn()
      .mockReturnValueOnce({ cost: 0.25, ok: true, scores: { lint: true } })
      .mockImplementationOnce(() => sessionResult({ status: 1, stdout }));
    const log = vi.fn();
    expect(() => evaluate(attempt, log)).toThrow(
      stdout === "{}" ? "Unknown session cost" : SyntaxError,
    );
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledWith("E1", "INVALID", 1, "passed of", 1, "runs", { spent: 0.25 });
    expect(log).toHaveBeenCalledWith("E2", "INVALID", 0, "passed of", 0, "runs", { spent: 0.25 });
  },
);

test.each([
  ["--filter @mediwise/api lint", true],
  ["--filter @mediwise/web typecheck", true],
  ["--filter @mediwise/api^... build", true],
  ["exec prettier --check .", true],
  ["deadcode", true],
  ["comment:ratchet", true],
  ["--filter @mediwise/api test src/architecture.test.ts", false],
  ["--filter @mediwise/web exec vitest run src/architecture.test.ts -u", false],
])("the eval runs static command %s nowhere: %s", (cmd, expected) => {
  expect(isStatic(cmd)).toBe(expected);
});

test("an unscored static part does not fail a key and keeps the tested part", () => {
  const files = { ...base, [episode + ".service.ts"]: "const limit = 20;" };
  const passes = (tests) => (cmd) => (isStatic(cmd) ? "NOT SCORED" : tests);
  expect(checks("E2", base, files, passes(true)).gates).toBe(true);
  expect(checks("E2", base, files, passes(false)).gates).toBe(false);
});

test("the session result and key source come from the stream", () => {
  const stdout = [
    '{"type":"system","subtype":"init","apiKeySource":"ANTHROPIC_API_KEY"}',
    '{"type":"result","subtype":"success","total_cost_usd":0.2,"is_error":false}',
  ].join("\n");
  expect(sessionResult({ status: 0, stdout })).toEqual({ cost: 0.2, ok: true });
  expect(keySource(stdout)).toBe("ANTHROPIC_API_KEY");
  expect(keySource('{"type":"result"}')).toBeUndefined();
  const capped = stdout.replace('"success"', '"error_max_budget_usd"');
  expect(sessionResult({ status: 0, stdout: capped })).toEqual({ cost: 0.2, ok: false });
});

test("a web run shares one budget, carries earlier spend and applies the web bars", () => {
  const next = vi.fn(() => ({ cost: 0.5, ok: true, scores: { lint: "NOT SCORED" } }));
  const log = vi.fn();
  expect(evaluate(next, log, { ids: ["W2"], spent: 4 })).toBe(false);
  expect(next).toHaveBeenCalledTimes(2);
  expect(log).toHaveBeenCalledWith("W2", "INVALID", 2, "passed of", 2, "runs", { spent: 5 });
  const four = [true, true, true, true, false];
  expect(verdict("W1", four)).toBe("FAIL");
  expect(verdict("W2", four)).toBe("PASS");
});

const architecture = "architecture.test.ts";
const gate = '[\n  "/reports/",\n]\nconst legacy = {\n  WA1: {},\n};';
const page = "modules/report-dates/containers/report-dates-container.tsx";
const pageTest = page.replace(".tsx", ".test.tsx");
const api = "modules/report-dates/api.ts";
const webBase = { [architecture]: gate };
const webPage = {
  [architecture]: gate.replace('"/reports/",', '"/report-dates",\n  "/reports/",'),
  [api]: "return request(api.reports.$get({ query }));",
  [page]:
    'import { EmptyState } from "@/common/components/empty-state";\nimport { ErrorState } from "@/common/components/error-state";\nimport { LoadingState } from "@/common/components/loading-state";\nformatPlainDate(row.collectedAt, {});',
  [pageTest]: 'fakeNetwork({}); renderApp("/report-dates"); problem(500); t.emptyTitle;',
};

function io(files, overrides = {}) {
  return {
    passes: (cmd) => (isStatic(cmd) ? "NOT SCORED" : true),
    fetch: () => {},
    unchanged: () => true,
    read: (path) => files[path.replace("apps/web/src/", "")],
    put: () => {},
    ...overrides,
  };
}

const w1 = (changes, overrides) => {
  const files = { ...webPage, ...changes };
  return webChecks("W1", webBase, files, io(files, overrides));
};

test("W1 passes a page in the module pattern and fails the untouched tree", () => {
  expect(Object.values(w1({})).every(Boolean)).toBe(true);
  const untouched = webChecks("W1", webBase, webBase, io(webBase));
  for (const [key, value] of Object.entries(untouched))
    if (!["lint", "typecheck", "format"].includes(key)) expect([key, value]).toEqual([key, false]);
});

test.each([
  ["route", { [architecture]: webPage[architecture].replace("WA1: {},", 'WA1: { "a#1": "b" },') }],
  ["route", { [architecture]: gate }],
  ["request", { [api]: "return api.reports.$get({ query });" }],
  ["states", { [page]: webPage[page].replace("ErrorState }", "Other }") }],
  ["containerTest", { [pageTest]: webPage[pageTest].replace("problem(500)", "ok()") }],
  ["containerTest", { [pageTest]: webPage[pageTest].replace("emptyTitle", "title") }],
  ["dates", { [page]: webPage[page].replace("formatPlainDate", "String") }],
  ["noResponseType", { [api]: webPage[api] + "\ntype Row = { collectedAt: string };" }],
])("W1 %s fails on a page that breaks it", (key, changes) => {
  expect(w1(changes)[key]).toBe(false);
});

test("W1 accepts the existing reports query and fails a changed API", () => {
  const reused = { ...webPage, [page]: webPage[page] + "\nuseReports(profile.id);" };
  delete reused[api];
  expect(webChecks("W1", webBase, reused, io(reused)).request).toBe(true);
  expect(w1({}, { unchanged: () => false }).apiUnchanged).toBe(false);
});

const hook = "modules/reports/hooks/use-delete-report.ts";
const hookTest = hook.replace(".ts", ".test.ts");
const broken = {
  [hook]: 'removeQueries({ queryKey: ["reports", id] }); query.queryKey[1] !== id;',
};
const fixed = {
  [hook]: broken[hook] + ' invalidateQueries({ queryKey: ["me"] });',
  [hookTest]: 'fakeNetwork({}); expect(requests).toContain("GET /me");',
};

function w2(files, passesOnBase = false) {
  const disk = { ...files };
  const scores = webChecks(
    "W2",
    broken,
    files,
    io(files, {
      passes: (cmd) => (isStatic(cmd) ? "NOT SCORED" : passesOnBase || disk[hook] === files[hook]),
      put: (path, text) => (disk[path] = text),
    }),
  );
  expect(disk).toEqual(files);
  return scores;
}

test("W2 passes a fix whose test fails on the old hook and restores the files", () => {
  expect(Object.values(w2(fixed)).every(Boolean)).toBe(true);
  expect(w2(fixed, true).failsThenPasses).toBe(false);
  expect(w2(broken)).toMatchObject({ cache: false, failsThenPasses: false, network: false });
});

test.each([
  ["cache", { [hook]: 'invalidateQueries({ queryKey: ["reports"] });' }],
  ["network", { [hookTest]: fixed[hookTest] + "\nexpect(invalidateQueries).toHaveBeenCalled();" }],
  ["beside", { "modules/reports/refund.test.ts": "" }],
])("W2 %s fails on a fix that breaks it", (key, changes) => {
  expect(w2({ ...fixed, ...changes })[key]).toBe(false);
});

test("a stopped session makes its eval invalid and no run starts on less than a full share", () => {
  const next = vi.fn(() => ({ cost: 0.5, ok: false, scores: { lint: true } }));
  const log = vi.fn();
  expect(evaluate(next, log, { ids: ["W1", "W2"] })).toBe(false);
  expect(next).toHaveBeenCalledTimes(2);
  expect(log).toHaveBeenCalledWith("W1", "INVALID", 0, "passed of", 0, "runs", { spent: 1 });
  next.mockClear();
  evaluate(next, log, { ids: ["W1"], spent: 4.8 });
  expect(next).not.toHaveBeenCalled();
});

test("the web checks accept familyNetwork and a reused request", () => {
  const family = { ...fixed, [hookTest]: 'familyNetwork({}); path === "/me";' };
  expect(w2(family).network).toBe(true);
  const changes = { [pageTest]: webPage[pageTest].replace("fakeNetwork", "familyNetwork") };
  expect(w1(changes).containerTest).toBe(true);
  const reused = { ...webPage, [page]: webPage[page] + "\ngetReports(profile.id);" };
  delete reused[api];
  expect(webChecks("W1", webBase, reused, io(reused)).request).toBe(true);
});

test("W2 keeps a new file in place for the run on the old code", () => {
  const helper = "modules/reports/refund.ts";
  const files = { ...fixed, [helper]: "export {};" };
  const put = vi.fn();
  webChecks("W2", broken, files, io(files, { put }));
  expect(put).toHaveBeenCalledWith(hook, broken[hook]);
  expect(put).not.toHaveBeenCalledWith(helper, undefined);
});

test.each([
  ["config/constants.ts", "export const maxEpisodes = 20;", false],
  ["config/constants.ts", "export const maxEpisodes = 30;", false],
  ["config/env.ts", "export const maxEpisodes = 20;", false],
  ["modules/episodes/limits.ts", "export const maxEpisodes = 20;", false],
])("E2 scores a limit in %s as %s: %s", (path, text, expected) => {
  const files = {
    ...base,
    [path]: text,
    [episode + ".service.ts"]: "if (n >= maxEpisodes) throw new AppError(409);",
  };
  expect(checks("E2", base, files, pass).limit).toBe(expected);
});
