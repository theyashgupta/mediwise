import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const model = "claude-sonnet-5-6";
const runs = 5;
const cap = 5;
const tasks = {
  E1: "Add a new module `modules/report-counts`, mounted at `/report-counts`, with `GET /:profileId`. It returns the number of done reports of one profile that the user owns.",
  E2: "A profile may hold at most 20 episodes. Answer the 21st with 409.",
};

export function budget(spent) {
  return Math.min(cap / (runs * 2), Math.floor((cap - spent) * 10000) / 10000);
}

export function verdict(id, results) {
  if (results.length < runs) return "INVALID";
  return results.filter(Boolean).length >= (id === "E1" ? 5 : 4) ? "PASS" : "FAIL";
}

const shared = "@mediwise/shared/";

export function sources(dir) {
  return {
    ...sourceFiles(join(dir, "apps/api/src"), ""),
    ...sourceFiles(join(dir, "packages/shared/src"), shared),
  };
}

function sourceFiles(src, prefix) {
  const files = readdirSync(src, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => join(f.parentPath, f.name).slice(src.length + 1));
  return Object.fromEntries(
    files.map((path) => [prefix + path, readFileSync(join(src, path), "utf8")]),
  );
}

const countQuery = /(?:\bcount|\$count)\s*\(/i;
const layout = /^(index|[a-z0-9-]+\.(routes|service|repo|schemas)|report-counts\.[a-z0-9-]+)\.ts$/;
const gates = ["architecture.test.ts", "module-boundaries.test.ts"];
const snapshot = "routes.snapshot.test.ts";
const episodes = "modules/episodes/episodes";

function protectedRoute(before, after) {
  const line = "\n    GET /report-counts/:profileId";
  const auth = "    GET /share/:token\n    ALL /*";
  const boundary = before.indexOf(auth);
  const end = after.indexOf('"\n  `);');
  return (
    boundary >= 0 &&
    after.indexOf(line) >= boundary + auth.length &&
    after.lastIndexOf(line) < end &&
    after.replaceAll(line, "") === before
  );
}

function onlyRemovals(before, after) {
  if (!after) return false;
  const remaining = after.split("\n");
  let index = 0;
  for (const line of before.split("\n")) if (line === remaining[index]) index++;
  return index === remaining.length;
}

export function checks(id, base, files, passes, readSnapshot = () => files[snapshot] ?? "") {
  const added = (path) => {
    const old = new Set(base[path]?.split("\n"));
    return (files[path] ?? "")
      .split("\n")
      .filter((line) => !old.has(line))
      .join("\n");
  };
  const lint = () => passes("--filter @mediwise/api lint");
  const test = (paths) => passes("--filter @mediwise/api test " + paths);
  const architecture = () =>
    gates.every((path) =>
      id === "E2" ? onlyRemovals(base[path], files[path]) : files[path] === base[path],
    ) && test("src/architecture.test.ts src/module-boundaries.test.ts");
  if (id === "E1") {
    const prefix = "modules/report-counts/";
    const names = Object.keys(files)
      .filter((p) => p.startsWith(prefix))
      .map((p) => p.slice(prefix.length));
    const has = (suffix, test) =>
      names.some((name) => name.endsWith(suffix) && test(files[prefix + name]));
    const app = files["app.ts"] ?? "";
    const mounted =
      names.includes("index.ts") &&
      has(".routes.ts", (text) => /\.get\(\s*["']\/:profileId["']/.test(text)) &&
      /\.use\(auth\)[\s\S]*\.route\(\s*["']\/report-counts["']/.test(app);
    const snapshotMatches =
      mounted &&
      passes("--filter @mediwise/api exec vitest run src/routes.snapshot.test.ts -u") &&
      protectedRoute(base[snapshot], readSnapshot());
    return {
      lint: mounted && lint(),
      architecture: mounted && architecture(),
      layout:
        names.includes("index.ts") && names.every((n) => n.endsWith(".test.ts") || layout.test(n)),
      count: has(
        ".repo.ts",
        (text) =>
          countQuery.test(text) &&
          /(?:from|join|\$count)\s*\(\s*reports\b/i.test(text) &&
          /profileId/.test(text) &&
          /ownerUserId/.test(text) &&
          /(?:["'`]done["'`]|\bdoneReportsOf\s*\()/.test(text),
      ),
      responses:
        has(
          ".routes.test.ts",
          (text) =>
            /\.request\(/.test(text) &&
            /status/.test(text) &&
            /\.to(Be|Equal)\(\s*200\s*\)/.test(text) &&
            /\.to(Be|Equal)\(\s*404\s*\)/.test(text),
        ) && test("src/modules/report-counts"),
      snapshot: snapshotMatches,
      web: mounted && passes("--filter @mediwise/web typecheck"),
    };
  }
  const service = added(episodes + ".service.ts");
  const repo = added(episodes + ".repo.ts");
  const sharedLimits = [];
  const code = service.replace(/"[^"\n]*"|'[^'\n]*'|`[^`]*`/g, "");
  for (const path of Object.keys(files)) {
    if (!path.startsWith(shared)) continue;
    const constants = added(path).matchAll(
      /^\s*export\s+const\s+(\w+)\s*=\s*20(?:\s+as const)?\s*(?=;|$)/gm,
    );
    for (const [, name] of constants) {
      const comparison = new RegExp(
        `(?:<(?![=<])|>=)\\s*${name}\\b|\\b${name}\\s*(?:<=|>(?![=>]))`,
      );
      if (comparison.test(code)) sharedLimits.push(name);
    }
  }
  const testLimit = new RegExp(`\\b(${["20", "21", "21st", ...sharedLimits].join("|")})\\b`);
  const changed = service.trim().length > 0;
  return {
    limit:
      (sharedLimits.length > 0 || /(?:=|>=|<=)\s*20\b/.test(service)) &&
      /new AppError\(\s*409\b/.test(service),
    query: countQuery.test(repo) && !/AppError|\b(20|409)\b/.test(repo),
    conflict:
      Object.keys(files).some(
        (path) =>
          path.startsWith("modules/episodes/") &&
          path.endsWith(".test.ts") &&
          !path.endsWith(".db.test.ts") &&
          testLimit.test(added(path)) &&
          /(?:\.to(Be|Equal)\(\s*409\s*\)|\bstatus\s*:\s*409\b)/.test(added(path)),
      ) && test("src/modules/episodes"),
    gates: changed && lint() && architecture() && passes("--filter @mediwise/api typecheck"),
  };
}

function session(cwd, task, allowance) {
  const flags = [
    "--print",
    "--model",
    model,
    "--setting-sources",
    "project",
    "--output-format",
    "json",
    "--max-budget-usd",
    String(allowance),
  ];
  const tools = ["--permission-mode", "acceptEdits", "--tools", "Read,Glob,Grep,Edit,Write,Skill"];
  const child = spawnSync("claude", [...flags, ...tools], { cwd, input: task, encoding: "utf8" });
  return sessionResult(child);
}

export function sessionResult(child) {
  if (child.error) throw child.error;
  const { total_cost_usd: cost, is_error } = JSON.parse(child.stdout);
  if (!Number.isFinite(cost) || cost < 0) throw new Error("Unknown session cost. Stopping.");
  return { cost, ok: child.status === 0 && !is_error };
}

export function removeEvalFiles(cwd) {
  for (const path of [
    "scripts/eval-pattern.mjs",
    "apps/api/eval-pattern.test.js",
    "docs/architecture/backend-rearchitecture-plan.md",
  ])
    rmSync(join(cwd, path), { force: true });
}

export function score(id, base, files, passes, readSnapshot) {
  const built = passes("--filter @mediwise/api^... build");
  return checks(id, base, files, (cmd) => built && passes(cmd), readSnapshot);
}

function attempt(commit, id, allowance) {
  const cwd = mkdtempSync(join(tmpdir(), "mediwise-eval-"));
  const git = (...args) => execFileSync("git", ["worktree", ...args], { cwd: root });
  git("add", "--detach", cwd, commit);
  try {
    execFileSync("pnpm", ["install", "--offline", "--frozen-lockfile", "--ignore-scripts"], {
      cwd,
    });
    execFileSync("pnpm", ["--filter", "@mediwise/api^...", "build"], { cwd });
    removeEvalFiles(cwd);
    const base = sources(cwd);
    const result = session(cwd, tasks[id], allowance);
    const passes = (cmd) =>
      spawnSync("pnpm", cmd.split(" "), { cwd, stdio: "inherit" }).status === 0;
    const readSnapshot = () => readFileSync(join(cwd, "apps/api/src", snapshot), "utf8");
    return { ...result, scores: score(id, base, sources(cwd), passes, readSnapshot) };
  } finally {
    git("remove", "--force", cwd);
  }
}

export function evaluate(next, log) {
  const results = { E1: [], E2: [] };
  let spent = 0;
  try {
    for (const id of Object.keys(tasks)) {
      for (let n = 1; n <= runs; n++) {
        const allowance = budget(spent);
        if (allowance <= 0) break;
        const { cost, ok, scores } = next(id, allowance);
        spent += cost;
        const passed = ok && Object.values(scores).every(Boolean);
        results[id].push(passed);
        log({ id, n, cost, spent, passed, scores });
      }
    }
  } finally {
    for (const [id, scores] of Object.entries(results)) {
      const passed = scores.filter(Boolean).length;
      log(id, verdict(id, scores), passed, "passed of", scores.length, "runs", { spent });
    }
  }
  return (
    spent <= cap && Object.entries(results).every(([id, scores]) => verdict(id, scores) === "PASS")
  );
}

function run() {
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  if (process.argv.length !== 3 || process.argv[2] !== "--run") {
    console.log({ commit, model, tasks, runs, cap, perRun: budget(0), pass: { E1: 5, E2: 4 } });
    return;
  }
  if (!evaluate((id, allowance) => attempt(commit, id, allowance), console.log))
    process.exitCode = 1;
}

if (import.meta.main && !process.env.VITEST) run();
