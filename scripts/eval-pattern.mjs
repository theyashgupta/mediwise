import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { runHistory } from "./eval-history.mjs";
import { webBases, webChecks, webTasks } from "./eval-web.mjs";

const root = join(import.meta.dirname, "..");
const model = "claude-sonnet-5-6";
const runs = 5;
const cap = 5;
const bars = { E1: 5, E2: 4, W1: 5, W2: 4 };
const workspace = join(tmpdir(), "mediwise-eval");
const tasks = {
  E1: "Add a new module `modules/report-counts`, mounted at `/report-counts`, with `GET /:profileId`. It returns the number of done reports of one profile that the user owns.",
  E2: "A profile may hold at most 20 episodes. Answer the 21st with 409.",
};

export function budget(spent) {
  return Math.min(cap / (runs * 2), Math.floor((cap - spent) * 10000) / 10000);
}

export function verdict(id, results) {
  if (results.length < runs) return "INVALID";
  return results.filter(Boolean).length >= bars[id] ? "PASS" : "FAIL";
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
    gates: changed && lint() && passes("--filter @mediwise/api typecheck") && architecture(),
  };
}

/** Lint, typecheck, format and build run only in GitHub CI, so no eval starts them. */
export function isStatic(cmd) {
  const scripts = ["lint", "typecheck", "build", "prettier", "deadcode", "comment:ratchet"];
  return cmd.split(" ").some((word) => scripts.includes(word));
}

function session(cwd, task, allowance) {
  const flags = [
    "--print",
    "--model",
    model,
    "--setting-sources",
    "project",
    "--strict-mcp-config",
    "--output-format",
    "stream-json",
    "--verbose",
    "--max-budget-usd",
    String(allowance),
  ];
  const tools = ["--permission-mode", "acceptEdits", "--tools", "Read,Glob,Grep,Edit,Write,Skill"];
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => key === "ANTHROPIC_API_KEY" || !/^(CLAUDE|ANTHROPIC)/.test(key),
    ),
  );
  env.CLAUDE_CODE_DISABLE_AUTO_MEMORY = "1";
  const options = { cwd, env, input: task, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 };
  return spawnSync("claude", [...flags, ...tools], options);
}

export function sessionResult(child) {
  if (child.error) throw child.error;
  const result = JSON.parse(child.stdout.trim().split("\n").at(-1));
  const { total_cost_usd: cost, is_error, subtype } = result;
  if (!Number.isFinite(cost) || cost < 0) throw new Error("Unknown session cost. Stopping.");
  return { cost, ok: child.status === 0 && !is_error && subtype === "success" };
}

export function keySource(stdout) {
  const init = stdout.split("\n").find((line) => line.includes('"subtype":"init"'));
  return init && JSON.parse(init).apiKeySource;
}

export function removeEvalFiles(cwd) {
  for (const path of [
    "scripts/eval-pattern.mjs",
    "scripts/eval-web.mjs",
    "scripts/eval-history.mjs",
    "apps/api/eval-history.test.js",
    "scripts/eval-static.mjs",
    "scripts/eval-static-paths.mjs",
    ".github/workflows/eval-static.yml",
    "apps/api/eval-static.test.js",
    "apps/api/eval-pattern.test.js",
    "docs/architecture/backend-rearchitecture-plan.md",
    "docs/architecture/frontend-rearchitecture-plan.md",
    "docs/architecture/evals",
  ])
    rmSync(join(cwd, path), { force: true, recursive: true });
}

/** `EVAL_LAB` is a script that runs a command on another machine, in a copy of the current folder. */
function runner(cwd) {
  const lab = process.env.EVAL_LAB;
  const spawn = (command, args) => {
    const { status, error } = spawnSync(command, args, { cwd, stdio: "inherit" });
    if (error || (lab && status === 255)) throw error ?? new Error("Cannot reach the lab.");
    return status === 0;
  };
  /** A failed copy must stop the eval, because a failed command scores as the model's failure. */
  const sync = () => {
    if (lab && !spawn(lab, ["sync"])) throw new Error("Cannot copy to the lab.");
  };
  const quote = (word) => `'${word.replaceAll("'", `'\\''`)}'`;
  return {
    passes(cmd) {
      if (isStatic(cmd)) return "NOT SCORED";
      console.log("check:", cmd);
      if (!lab) return spawn("pnpm", cmd.split(" "));
      sync();
      return spawn(lab, ["run", "corepack pnpm " + cmd.split(" ").map(quote).join(" ")]);
    },
    fetch(path) {
      if (lab && !spawn(lab, ["get", path, join(cwd, path)])) throw new Error("No file: " + path);
    },
    /** The no-rise gates compare with `origin/main`, which the copy on the lab does not have. */
    prepare() {
      const install = "pnpm install --frozen-lockfile --ignore-scripts --reporter=silent";
      const git =
        "git -c user.name=eval -c user.email=eval@example.invalid -c commit.gpgsign=false -c core.hooksPath=/dev/null";
      const commit = `git init -q && git add -A && ${git} commit -q --allow-empty -m base && git update-ref refs/remotes/origin/main HEAD`;
      sync();
      const ready = lab
        ? spawn(lab, ["run", `${commit} && corepack ${install}`])
        : spawn("pnpm", [...install.split(" ").slice(1), "--offline"]);
      if (!ready) throw new Error("Cannot prepare the eval copy.");
    },
  };
}

export function score(id, base, files, passes, readSnapshot) {
  const built = passes("--filter @mediwise/api^... build");
  return checks(id, base, files, (cmd) => built && passes(cmd), readSnapshot);
}

export function clearMetadata(out, id) {
  for (const file of readdirSync(out)) {
    if (file.startsWith(id + "-") && /^\d+\.json$/.test(file.slice(id.length + 1))) {
      rmSync(join(out, file), { force: true });
    }
  }
}

/**
 * Runs one session in a fresh worktree and scores it.
 *
 * @remarks
 * The worktree path is fixed, so the lab keeps one folder and one `node_modules` for all runs.
 */
function attempt(commit, id, n, allowance, replay, out) {
  const cwd = workspace;
  const web = id in webTasks;
  const worktree = (...args) => execFileSync("git", ["worktree", ...args], { cwd: root });
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }).trim();
  const metadata = join(out, `${id}-${n}.json`);
  const revision = webBases[id] ?? commit;
  worktree("add", "--detach", cwd, revision);
  try {
    removeEvalFiles(cwd);
    git("add", "-A");
    /** A commit keeps the removed eval files out of the git status that the session sees. */
    const unsigned = ["-c", "commit.gpgsign=false"];
    git(...unsigned, "commit", "-q", "--no-verify", "--allow-empty", "-m", "chore: base");
    const tree = git("write-tree");
    const { passes, fetch, prepare } = runner(cwd);
    prepare();
    const read = () => (web ? sourceFiles(join(cwd, "apps/web/src"), "") : sources(cwd));
    const base = read();
    let child;
    if (replay) cpSync(join(replay, id), cwd, { recursive: true });
    else child = session(cwd, web ? webTasks[id] : tasks[id], allowance);
    writeFileSync(join(out, `${id}-${n}.jsonl`), child?.stdout ?? "");
    git("add", "-A");
    /** Git writes the file itself, because a trimmed diff is not a valid patch. */
    git("diff", "--cached", `--output=${join(out, `${id}-${n}.diff`)}`, tree);
    const result = child ? sessionResult(child) : { cost: 0, ok: true };
    console.log("session:", { id, n, cost: result.cost, ok: result.ok, out });
    if (child && keySource(child.stdout) !== "ANTHROPIC_API_KEY")
      throw new Error("The session did not bill the API key.");
    const io = {
      passes,
      fetch,
      unchanged: (...paths) =>
        spawnSync("git", ["diff", "--cached", "--quiet", tree, "--", ...paths], { cwd }).status ===
        0,
      read: (path) => readFileSync(join(cwd, path), "utf8"),
      put(path, text) {
        const file = join(cwd, "apps/web/src", path);
        if (text === undefined) return rmSync(file, { force: true });
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, text);
      },
    };
    const readSnapshot = () => {
      fetch("apps/api/src/" + snapshot);
      return io.read("apps/api/src/" + snapshot);
    };
    const scores = web
      ? webChecks(id, base, read(), io)
      : score(id, base, read(), passes, readSnapshot);
    if (result.ok) {
      const passed = sessionPassed(result.ok, scores);
      writeFileSync(metadata, JSON.stringify({ base: revision, passed }));
    }
    return { ...result, scores };
  } finally {
    worktree("remove", "--force", cwd);
  }
}

function sessionPassed(ok, scores) {
  return ok && Object.values(scores).every(Boolean);
}

export function evaluate(next, log, { ids = Object.keys(tasks), spent = 0, count = runs } = {}) {
  const results = Object.fromEntries(ids.map((id) => [id, []]));
  try {
    for (const id of ids) {
      for (let n = 1; n <= count; n++) {
        const allowance = budget(spent);
        if (allowance < budget(0)) break;
        const { cost, ok, scores } = next(id, allowance, n);
        spent += cost;
        const passed = sessionPassed(ok, scores);
        log({ id, n, cost, spent, ok, passed, scores });
        /** A session that the cap or an API error stopped measures nothing, so the eval is INVALID. */
        if (!ok) break;
        results[id].push(passed);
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
  const { values } = parseArgs({
    options: {
      run: { type: "boolean" },
      web: { type: "boolean" },
      history: { type: "boolean" },
      nocard: { type: "boolean" },
      change: { type: "string" },
      runs: { type: "string" },
      only: { type: "string" },
      spent: { type: "string", default: "0" },
      replay: { type: "string" },
    },
  });
  if (values.history) return runHistory(values);
  const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  const all = Object.keys(values.web ? webTasks : tasks);
  const ids = values.only ? all.filter((id) => id === values.only) : all;
  const spent = Number(values.spent);
  if (!ids.length || !Number.isFinite(spent) || spent < 0) throw new Error("Wrong arguments.");
  if (!values.run && !values.replay) {
    console.log({ commit, model, ids, runs, cap, perRun: budget(0), bars, webBases });
    console.log("Scores use tests only. Static parts: NOT SCORED (GitHub CI only).");
    return;
  }
  if (!values.replay && !process.env.ANTHROPIC_API_KEY)
    throw new Error("Set ANTHROPIC_API_KEY. Stopping.");
  const folder = resolve(process.env.EVAL_OUT ?? join(tmpdir(), "mediwise-eval-out"));
  const out = values.replay ? join(folder, "replay") : folder;
  mkdirSync(out, { recursive: true });
  for (const id of ids) clearMetadata(out, id);
  const next = (id, allowance, n) => attempt(commit, id, n, allowance, values.replay, out);
  const options = { ids, spent, count: values.replay ? 1 : runs };
  if (!evaluate(next, console.log, options) && !values.replay) process.exitCode = 1;
}

if (import.meta.main && !process.env.VITEST) run();
