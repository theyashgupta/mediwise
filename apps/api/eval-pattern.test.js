import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { expect, test, vi } from "vitest";
import {
  budget,
  checks,
  evaluate,
  removeEvalFiles,
  sessionResult,
  sources,
  verdict,
} from "../../scripts/eval-pattern.mjs";

const base = sources(resolve(import.meta.dirname, "../.."));
const pass = () => true;
const episode = "modules/episodes/episodes";
const snapshot = "routes.snapshot.test.ts";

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

test("E2 keeps the decision out of the query and ignores unrelated numbers", () => {
  const service = episode + ".service.ts";
  const repo = episode + ".repo.ts";
  const routes = episode + ".routes.test.ts";
  const files = {
    ...base,
    [service]: base[service] + '\nif (count >= 20) throw new AppError(409, "Limit");',
    [repo]:
      base[repo] +
      "\nexport function countEpisodes(id) { return db.$count(episodes, eq(episodes.profileId, id)); }",
    [routes]:
      base[routes] +
      '\ntest("21st episode", async () => expect((await create()).status).toBe(409));',
  };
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
