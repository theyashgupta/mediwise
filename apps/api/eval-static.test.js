import { execFileSync, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { gunzipSync } from "node:zlib";
import { expect, test } from "vitest";
import { rejectedPaths } from "../../scripts/eval-static-paths.mjs";
import {
  checks,
  diffResult,
  preflight,
  runStatic,
  staticScore,
} from "../../scripts/eval-static.mjs";

function folder({ onTestFinished }) {
  const dir = mkdtempSync(join(tmpdir(), "eval-static-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function commitBase(git) {
  git(
    "-c",
    "user.name=eval",
    "-c",
    "user.email=eval@example.invalid",
    "-c",
    "commit.gpgsign=false",
    "-c",
    "core.hooksPath=/dev/null",
    "commit",
    "--allow-empty",
    "-qm",
    "base",
  );
}

function exhaustedBatch(context, dir, ...args) {
  const cwd = folder(context);
  const env = { PATH: process.env.PATH, TMPDIR: tmpdir() };
  const git = (...args) => execFileSync("git", args, { cwd, env });
  git("init", "-q");
  commitBase(git);
  const script = join(import.meta.dirname, "../../scripts/eval-pattern.mjs");
  return spawnSync(process.execPath, [script, "--web", "--spent", "5", ...args], {
    env: {
      ...process.env,
      GIT_DIR: join(cwd, ".git"),
      VITEST: "",
      EVAL_OUT: dir,
      ANTHROPIC_API_KEY: "unused",
    },
    encoding: "utf8",
  });
}

test("a batch clears every selected eval even when no attempt can start", (context) => {
  const dir = folder(context);
  const keep = ["E1-1.json", "W1-1.diff", "W1-1.jsonl", "W1-old.json"];
  for (const file of [...keep, "W1-1.json", "W1-12.json", "W2-1.json"])
    writeFileSync(join(dir, file), "");
  const result = exhaustedBatch(context, dir, "--run");
  expect(result.stdout).toMatch(/W2 INVALID/);
  expect(readdirSync(dir).sort()).toEqual(keep);
});

test("a replay clears only its own selected metadata and leaves the paid batch intact", (context) => {
  const dir = folder(context);
  const replay = join(dir, "replay");
  mkdirSync(replay);
  for (const file of ["W1-1.json", "W1-1.diff", "W1-1.jsonl"])
    writeFileSync(join(dir, file), "paid");
  for (const file of ["W1-1.json", "W2-1.json"]) writeFileSync(join(replay, file), "");
  const result = exhaustedBatch(context, dir, "--replay", "fixtures", "--only", "W1");
  expect(result.status).toBe(0);
  expect(readdirSync(replay)).toEqual(["W2-1.json"]);
  for (const file of ["W1-1.json", "W1-1.diff", "W1-1.jsonl"])
    expect(readFileSync(join(dir, file), "utf8")).toBe("paid");
});

test("a stale scoring branch tells the caller to update it", () => {
  const git = (command) => {
    if (command === "diff") throw Object.assign(new Error("diff"), { status: 1 });
  };
  expect(() => preflight(git)).toThrow("Update the branch eval-static. Stopping.");
});

test("the path gate rejects Tailwind directives in any extension and permits longer words", (context) => {
  const cwd = folder(context);
  execFileSync("git", ["init", "-q"], { cwd });
  const src = join(cwd, "apps/web/src");
  mkdirSync(src, { recursive: true });
  writeFileSync(join(src, "style.txt"), "@plugin 'x';");
  writeFileSync(join(src, "theme"), "@config 'x';");
  writeFileSync(join(src, "ok.css"), "@plugins @configuration");
  execFileSync("git", ["add", "apps"], { cwd });
  expect(rejectedPaths(cwd)).toEqual(["apps/web/src/style.txt", "apps/web/src/theme"]);
});

for (const [line, rejected] of [
  ["@plugin 'x';", true],
  ["  @config 'x';", true],
  ["a {}@plugin 'x';", true],
  ['a { b: c; @config"x"; }', true],
  ["/* n */ @plugin 'x';", true],
  ['@plugin/**/"x";', true],
  ["@plugin", true],
  [" * see @config", false],
  ['"add @plugin here"', false],
  ["// @config is read by the build", false],
  ["@plugins", false],
  ["@configuration", false],
]) {
  test(`the path gate ${rejected ? "rejects" : "permits"} ${line}`, (context) => {
    const cwd = folder(context);
    const path = "apps/web/src/style.css";
    execFileSync("git", ["init", "-q"], { cwd });
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), line + "\n");
    execFileSync("git", ["add", path], { cwd });
    expect(rejectedPaths(cwd)).toEqual(rejected ? [path] : []);
  });
}

for (const [file, text, rejected, before] of [
  ["a.ts", "// @ts-expect-error reason", true],
  ["a.ts", "// @ts-ignore", true],
  ["a.ts", "// @ts-nocheck", true],
  ["a.ts", "// prettier-ignore", true],
  ["a.ts", "// eslint-disable", true],
  ["a.tsx", "{/* prettier-ignore */}", true],
  ["a.ts", "x(); // eslint-disable-line", true],
  ["a.ts", "/*\n   @ts-ignore */", true],
  ["a.ts", "/* eslint no-console: off */", true],
  ["a.ts", "/** @public */", true],
  ["a.ts", " * @beta", true],
  ["a.ts", "/** @alias */", true],
  ["a.ts", "/** @internal */", true],
  ["a.ts", "/** Returns the label. @public */", true],
  ["a.ts", " * Returns the label. @beta", true],
  ["a.ts", '/** Label. */ const at = "@public";', false],
  ["a.ts", "// the @internal API", false],
  ["a.ts", "// eslint x: off", false],
  ["a.ts", " * eslint is configured here", false],
  ["a.ts", "// the @public API", false],
  ["a.ts", "// the @ts-ignore rule", false],
  ["a.ts", '"use @ts-ignore"', false],
  ["a.test.ts", "// @ts-expect-error bad input", false],
  ["a.ts", "  // @ts-ignore", false, "// @ts-ignore"],
]) {
  test(`the path gate ${rejected ? "rejects" : "permits"} ${text} in ${file}`, (context) => {
    const cwd = folder(context);
    const git = (...args) => execFileSync("git", args, { cwd });
    git("init", "-q");
    const path = "apps/web/src/" + file;
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    const stage = (line) => {
      writeFileSync(join(cwd, path), line + "\n");
      git("add", path);
    };
    if (before) {
      stage(before);
      commitBase(git);
    }
    stage(text);
    expect(rejectedPaths(cwd)).toEqual(rejected ? [path] : []);
  });
}

test("the path gate checks staged paths, modes and CSS additions", (context) => {
  const cwd = folder(context);
  const git = (...args) => execFileSync("git", args, { cwd });
  git("init", "-q");
  const add = (path, text = "ok") => {
    const file = join(cwd, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    git("add", path);
  };
  add("apps/api/src/new.ts");
  add("packages/shared/src/a b.ts");
  add("apps/web/src/style.css");
  writeFileSync(join(cwd, "apps/web/src/style.css"), "@plugin");
  expect(rejectedPaths(cwd)).toEqual([]);

  const rejected = [
    "apps/api/src-other/file.ts",
    "apps/api/src/.hidden/file.ts",
    "apps/api/src/.prettierrc",
    "apps/web/src/package.json",
    "packages/shared/src/package.yaml",
    "apps/web/src/prettier.config.cjs",
    "apps/web/src/config/site-files.ts",
    "apps/web/src/routes/sub/a__virtual.ts",
  ];
  for (const path of rejected) add(path);
  add("apps/web/src/plugin.css", "a {}\n@plugin 'x';");
  add("apps/web/src/config.css", "  @config 'x';");
  symlinkSync("new.ts", join(cwd, "apps/api/src/link"));
  git("add", "apps/api/src/link");
  git("update-index", "--add", "--cacheinfo", "160000", "1".repeat(40), "apps/api/src/sub");
  rejected.push("apps/web/src/plugin.css", "apps/web/src/config.css", "apps/api/src/link");
  rejected.push("apps/api/src/sub");
  expect(rejectedPaths(cwd).sort()).toEqual(rejected.sort());
});

const setup = ["apply", "paths", "install", "build"];
const clean = Object.fromEntries([...setup, ...checks].map((name) => [name, "success"]));
const broken = { ...clean, lint: "failure" };
const commentFailure = { ...clean, "comment-ratchet": "failure" };
const unknown = "NOT SCORED";

test.each(setup)("a failed %s on the control invalidates even a lint failure", (step) => {
  expect(staticScore(broken, { ...clean, [step]: "failure" }, broken)).toBe(unknown);
});

test.each(["apply", "install"])("a failed %s prevents scoring", (step) => {
  expect(staticScore({ ...broken, [step]: "failure" }, clean, broken)).toBe(unknown);
});

test("a failed build fails the diff only with valid controls", () => {
  const failed = { apply: "success", paths: "success", install: "success", build: "failure" };
  expect(staticScore(failed, { ...clean, build: "failure" }, broken)).toBe(unknown);
  expect(staticScore(failed, clean, clean)).toBe(unknown);
  expect(staticScore(failed, clean, broken)).toBe("FAIL");
});

test("a rejected path fails only after apply and valid controls", () => {
  const rejected = { apply: "success", paths: "failure" };
  expect(staticScore(rejected, clean, broken)).toBe("FAIL");
  expect(staticScore({ ...rejected, apply: "failure" }, clean, broken)).toBe(unknown);
  expect(staticScore(rejected, clean, clean)).toBe(unknown);
  expect(staticScore(clean, clean, {})).toBe(unknown);
  expect(staticScore({ ...clean, paths: "skipped" }, clean, broken)).toBe(unknown);
  expect(staticScore(clean, clean, broken)).toBe("PASS");
});

test("a comment failure alone passes the diff", () => {
  expect(staticScore(commentFailure, clean, broken)).toBe("PASS");
});

test("a lint failure still fails the diff with a comment failure", () => {
  expect(staticScore({ ...commentFailure, lint: "failure" }, clean, broken)).toBe("FAIL");
});

test("a comment failure on the control prevents scoring", () => {
  expect(staticScore(clean, commentFailure, broken)).toBe(unknown);
  expect(staticScore(commentFailure, commentFailure, broken)).toBe(unknown);
});

const scoringChecks = checks.filter((name) => name !== "comment-ratchet");
test.each(scoringChecks)("a new %s failure fails the diff", (name) => {
  const failure = { ...clean, [name]: "failure" };
  expect(staticScore(failure, clean, broken)).toBe("FAIL");
  expect(staticScore(failure, failure, broken)).toBe(unknown);
  expect(staticScore(clean, failure, broken)).toBe(unknown);
});

test.each(checks)("an incomplete %s step prevents scoring", (name) => {
  for (const status of [undefined, "skipped", "cancelled"]) {
    const incomplete = { ...clean, [name]: status };
    expect(staticScore(incomplete, clean, broken)).toBe(unknown);
    expect(staticScore(clean, incomplete, broken)).toBe(unknown);
  }
});

test.each([
  [false, unknown, "FAIL"],
  [false, "PASS", "FAIL"],
  [true, "FAIL", "FAIL"],
  [undefined, "FAIL", "FAIL"],
  [true, "PASS", "PASS"],
  [true, unknown, unknown],
  [undefined, "PASS", unknown],
])("test result %s and static score %s give %s", (passed, score, expected) => {
  expect(diffResult(passed, score)).toBe(expected);
});

function save(dir, name, base, diff = name) {
  writeFileSync(join(dir, name + ".diff"), diff);
  if (base) writeFileSync(join(dir, name + ".json"), JSON.stringify({ base, passed: true }));
}

test("each base has two controls and each completed title gets one view", async (context) => {
  const dir = folder(context);
  save(dir, "E1-1", "aaaaaaa");
  save(dir, "E1-2", "aaaaaaa");
  save(dir, "W2-1", "f2b41a9");
  save(dir, "W1-1");
  save(dir, "E2-1", "bbbbbbb", randomBytes(70000));
  const runs = [];
  const views = [];
  const logs = [];
  const waits = [];
  const gh = (...args) => {
    if (args[0] === "workflow") {
      const [id, base, payload] = args
        .filter((arg) => arg.includes("="))
        .map((arg) => arg.slice(arg.indexOf("=") + 1));
      expect(id).toMatch(/^[A-Za-z0-9-]+@[A-Za-z0-9-]+$/);
      const diff = gunzipSync(Buffer.from(payload, "base64")).toString();
      const displayTitle = `eval-static ${id} ${base}`;
      runs.push({ databaseId: runs.length, displayTitle, base, diff });
      return;
    }
    if (args[1] === "list") {
      const list = runs.map((run) => ({
        ...run,
        status: run.diff === "E1-2" && waits.length === 1 ? "queued" : "completed",
      }));
      list.push({ displayTitle: "eval-static E1-1@old aaaaaaa", status: "completed" });
      return JSON.stringify(list.reverse());
    }
    const run = runs[args[2]];
    views.push(run.databaseId);
    const result = run.diff.includes("console.log(1);") || run.diff === "E1-1" ? broken : clean;
    const steps = Object.entries(result).map(([name, conclusion]) => ({ name, conclusion }));
    return JSON.stringify({ jobs: [{ steps }] });
  };
  const ok = await runStatic(dir, {
    gh,
    sleep: (ms) => waits.push(ms),
    log: (line) => logs.push(line),
  });
  expect(ok).toBe(false);
  expect(waits).toEqual([120000, 120000]);
  expect(runs.length).toBe(7);
  expect(views.sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  for (const base of ["aaaaaaa", "f2b41a9"]) {
    const patches = runs.filter((run) => run.base === base).map((run) => run.diff);
    expect(patches.filter((patch) => !patch).length).toBe(1);
    expect(patches.filter((patch) => patch.includes("+console.log(1);")).length).toBe(1);
  }
  expect(logs.join("\n")).toMatch(/E1-1 FAIL.*lint/);
  for (const line of [
    "E1-2 PASS",
    "W2-1 PASS",
    "W1-1 NOT SCORED",
    "E2-1 NOT SCORED",
    "W1 NOT SCORED",
  ])
    expect(logs.includes(line)).toBe(true);
});

for (const failure of ["list", "view"]) {
  test(`a failed ${failure} retries on the next poll and preserves completed runs`, async (context) => {
    const dir = folder(context);
    save(dir, "E1-1", "aaaaaaa");
    const logs = [];
    const runs = [];
    const views = [];
    let polls = 0;
    const gh = async (...args) => {
      if (args[0] === "workflow") {
        const id = args.find((arg) => arg.startsWith("id=")).slice(3);
        runs.push({
          displayTitle: `eval-static ${id} aaaaaaa`,
          databaseId: runs.length,
          status: "completed",
        });
        return;
      }
      if (args[1] === "list") {
        if (failure === "list" && polls === 1) throw new Error("token expired");
        return JSON.stringify(runs);
      }
      const id = Number(args[2]);
      views.push([polls, id]);
      if (failure === "view" && polls === 1 && id === 1) throw new Error("token expired");
      const result = runs[id].displayTitle.includes("must-fail@") ? broken : clean;
      const steps = Object.entries(result).map(([name, conclusion]) => ({ name, conclusion }));
      return JSON.stringify({ jobs: [{ steps }] });
    };
    await runStatic(dir, { gh, sleep: () => polls++, log: (line) => logs.push(line) });
    expect(polls).toBe(2);
    expect(views).toEqual(
      failure === "list"
        ? [
            [2, 0],
            [2, 1],
            [2, 2],
          ]
        : [
            [1, 0],
            [1, 1],
            [1, 2],
            [2, 1],
          ],
    );
    expect(logs.length).toBe(3);
    expect(logs[0]).toMatch(new RegExp(failure));
    expect(logs[0]).toMatch(/token expired/);
    expect(logs[1]).toBe("E1-1 PASS");
  });
}

function staticRunner(dir, results) {
  const titles = [];
  const gh = (...args) => {
    if (args[0] === "workflow") {
      const id = args.find((arg) => arg.startsWith("id=")).slice(3);
      titles.push(`eval-static ${id} aaaaaaa`);
      return;
    }
    if (args[1] === "list") {
      return JSON.stringify(
        titles.map((displayTitle, databaseId) => ({
          displayTitle,
          databaseId,
          status: "completed",
        })),
      );
    }
    const title = titles[args[2]];
    const name = title.split(" ")[1].split("@")[0];
    const result = name === "must-fail" ? broken : (results[name] ?? clean);
    const steps = Object.entries(result).map(([name, conclusion]) => ({ name, conclusion }));
    return JSON.stringify({ jobs: [{ steps }] });
  };
  const logs = [];
  const run = () => runStatic(dir, { gh, sleep: () => {}, log: (line) => logs.push(line) });
  return { run, logs };
}

test("E1 passes all five diffs and reports the comment failure", async (context) => {
  const dir = folder(context);
  for (let n = 1; n <= 5; n++) save(dir, "E1-" + n, "aaaaaaa");
  const { run, logs } = staticRunner(dir, { "E1-1": commentFailure });
  const ok = await run();
  expect(logs).toContain("E1-1 PASS comment-ratchet");
  expect(logs).toContain("E1 PASS");
  expect(ok).toBe(true);
});

test("only a nonempty set of passing evals succeeds", async (context) => {
  const dir = folder(context);
  const { run, logs } = staticRunner(dir, { "E2-1": broken });
  expect(await run()).toBe(false);
  for (let n = 1; n <= 5; n++) save(dir, "E2-" + n, "aaaaaaa");
  expect(await run()).toBe(true);
  expect(logs.at(-1)).toBe("E2 PASS");
  save(dir, "E2-6");
  expect(await run()).toBe(false);
  expect(logs.at(-1)).toBe("E2 NOT SCORED");
});

test("the runner stops after 45 polls without a completed run", async (context) => {
  const dir = folder(context);
  save(dir, "W1-1", "aaaaaaa");
  let polls = 0;
  const logs = [];
  await runStatic(dir, {
    gh: () => "[]",
    sleep: () => polls++,
    log: (line) => logs.push(line),
  });
  expect(polls).toBe(45);
  expect(logs.includes("W1-1 NOT SCORED")).toBe(true);
});

const workflow = readFileSync(
  join(import.meta.dirname, "../../.github/workflows/eval-static.yml"),
  "utf8",
);
const condition = "if: ${{ !cancelled() && steps.build.outcome == 'success' }}";

function safeWorkflow(text) {
  const steps = text.split(/^ {6}- /m);
  const header = steps.shift();
  const scored = steps.slice(-5);
  const scripts = text.match(/^ *(?:- )?run:.*(?:\n(?: {10}.*| *$))*/gm) ?? [];
  return (
    /^on:\n {2}workflow_dispatch:\n(?: {4}.*\n|\n)+permissions:\n {2}contents: read\n\njobs:\n/m.test(
      header,
    ) &&
    header.includes("    if: github.ref == 'refs/heads/eval-static'\n") &&
    !/^ +permissions:/m.test(text) &&
    text.includes("persist-credentials: false") &&
    text.includes("package-manager-cache: false") &&
    !/actions\/cache|secrets\./i.test(text) &&
    steps.at(-6)?.startsWith("id: build\n") &&
    steps
      .at(-6)
      .includes(
        "pnpm exec turbo run build --filter @mediwise/web^... --filter '!@mediwise/api'\n",
      ) &&
    scripts.length === 11 &&
    scripts.every((script) => !script.includes("${{")) &&
    checks.length === 5 &&
    checks.every((name, i) =>
      scored[i]?.startsWith(`id: ${name}\n        name: ${name}\n        ${condition}\n`),
    )
  );
}

test("the manual workflow isolates the patch and runs all five checks after build", () => {
  expect(safeWorkflow(workflow)).toBe(true);
});

test.each([
  ["workflow_dispatch:", "push:\n  workflow_dispatch:"],
  ["refs/heads/eval-static", "refs/heads/main"],
  ["contents: read", "contents: write"],
  ["    runs-on:", "    permissions: write-all\n    runs-on:"],
  ["persist-credentials: false", "persist-credentials: true"],
  ["package-manager-cache: false", "package-manager-cache: true"],
  ["actions/setup-node", "actions/cache"],
  ["inputs.diff", "secrets.TOKEN"],
  [" --filter '!@mediwise/api'", ""],
  ["pnpm lint", "echo ${{ inputs.id }}"],
  ["cp scripts", "echo ${{ inputs.base }}\n          cp scripts"],
  ...checks.flatMap((name) => [
    [`name: ${name}`, "name: other"],
    [`name: ${name}\n        ${condition}`, `name: ${name}\n        if: always()`],
  ]),
])("the workflow gate rejects a change to %s", (before, after) => {
  expect(safeWorkflow(workflow.replace(before, after))).toBe(false);
});
