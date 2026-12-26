import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { gzipSync } from "node:zlib";
import { verdict } from "./eval-pattern.mjs";

const root = join(import.meta.dirname, "..");
const workflow = "eval-static.yml";
const branch = "eval-static";
const unknown = "NOT SCORED";
const beforeBuild = ["apply", "paths", "install"];
const setup = [...beforeBuild, "build"];
export const checks = ["lint", "typecheck", "format", "deadcode", "comment-ratchet"];
const scoringChecks = checks.filter((name) => name !== "comment-ratchet");

const file = "apps/api/src/eval-static-must-fail.ts";
const mustFail = `diff --git a/${file} b/${file}
new file mode 100644
--- /dev/null
+++ b/${file}
@@ -0,0 +1 @@
+console.log(1);
`;

function gitCommand(...args) {
  execFileSync("git", args, { cwd: root });
}

export function preflight(git = gitCommand) {
  git("fetch", "-q", "origin", branch);
  try {
    git(
      "diff",
      "--quiet",
      "FETCH_HEAD",
      "HEAD",
      "--",
      ".github/workflows/" + workflow,
      "scripts/eval-static-paths.mjs",
    );
  } catch (error) {
    if (error.status !== 1) throw error;
    throw new Error("Update the branch eval-static. Stopping.");
  }
}

function success(steps, names) {
  return names.every((name) => steps[name] === "success");
}

export function staticScore(run, control, mustFailControl) {
  if (!success(control, setup) || mustFailControl.lint !== "failure") return unknown;
  if (run.apply === "success" && run.paths === "failure") return "FAIL";
  if (!success(run, beforeBuild)) return unknown;
  if (run.build === "failure") return "FAIL";
  if (run.build !== "success") return unknown;
  if (scoringChecks.some((name) => run[name] === "failure" && control[name] === "success"))
    return "FAIL";
  if (!["success", "failure"].includes(run["comment-ratchet"])) return unknown;
  return success(run, scoringChecks) && success(control, checks) ? "PASS" : unknown;
}

export function diffResult(passed, score) {
  if (passed === false || score === "FAIL") return "FAIL";
  return passed === true && score === "PASS" ? "PASS" : unknown;
}

function payload(bytes) {
  return gzipSync(bytes).toString("base64");
}

function readDiff(dir, name) {
  const path = join(dir, name);
  if (!existsSync(path + ".json")) return { name };
  const diff = payload(readFileSync(path + ".diff"));
  if (diff.length > 65000) return { name };
  const { base, passed } = JSON.parse(readFileSync(path + ".json", "utf8"));
  return { name, base, passed, diff };
}

async function poll(gh, sleep, pending, log) {
  async function read(command, ...args) {
    try {
      return JSON.parse(await gh("run", command, ...args));
    } catch (error) {
      const target = command === "view" ? " " + args[0] : "";
      const message = error.message.replace(/[\r\n]+/g, " ").trim();
      log(`gh run ${command}${target} failed. ${message} The next poll will retry.`);
    }
  }

  const results = new Map();
  for (let i = 0; i < 45 && pending.size; i++) {
    await sleep(120000);
    const list = await read(
      "list",
      "--workflow",
      workflow,
      "--branch",
      branch,
      "--limit",
      "100",
      "--json",
      "databaseId,displayTitle,status",
    );
    for (const { databaseId, displayTitle, status } of list ?? []) {
      if (status !== "completed" || !pending.has(displayTitle)) continue;
      const view = await read("view", String(databaseId), "--json", "jobs");
      if (!view) continue;
      const steps = view.jobs[0]?.steps ?? [];
      pending.delete(displayTitle);
      results.set(displayTitle, Object.fromEntries(steps.map((s) => [s.name, s.conclusion])));
    }
  }
  return results;
}

function github(...args) {
  return execFileSync("gh", args, { cwd: root, encoding: "utf8", stdio: "pipe" });
}

export async function runStatic(dir, { gh = github, sleep = setTimeout, log = console.log } = {}) {
  const tag = randomUUID();
  const pending = new Set();
  const controls = new Map();
  const diffs = readdirSync(dir)
    .filter((path) => /^(E1|E2|W1|W2)-\d+\.diff$/.test(path))
    .sort()
    .map((path) => readDiff(dir, path.slice(0, -5)));

  async function dispatch(name, base, diff) {
    const id = name + "@" + tag;
    const title = `eval-static ${id} ${base}`;
    await gh(
      "workflow",
      "run",
      workflow,
      "--ref",
      branch,
      "-f",
      "id=" + id,
      "-f",
      "base=" + base,
      "-f",
      "diff=" + diff,
    );
    pending.add(title);
    return title;
  }

  for (const entry of diffs) {
    const { base, name, diff } = entry;
    if (!diff) continue;
    if (!controls.has(base)) {
      controls.set(base, {
        control: await dispatch("control", base, payload("")),
        broken: await dispatch("must-fail", base, payload(mustFail)),
      });
    }
    entry.title = await dispatch(name, base, diff);
  }

  const results = await poll(gh, sleep, pending, log);
  const groups = new Map();
  for (const { name, title, base, passed } of diffs) {
    const run = results.get(title) ?? {};
    const pair = controls.get(base);
    const control = results.get(pair?.control) ?? {};
    const broken = results.get(pair?.broken) ?? {};
    const result = diffResult(passed, staticScore(run, control, broken));
    const failed = Object.keys(run).filter((step) => run[step] === "failure");
    log([name, result, ...failed].join(" "));
    const [id] = name.split("-");
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(result);
  }
  let ok = groups.size > 0;
  for (const [id, scores] of groups) {
    const result = scores.includes(unknown)
      ? unknown
      : verdict(
          id,
          scores.map((score) => score === "PASS"),
        );
    log(id + " " + result);
    if (result !== "PASS") ok = false;
  }
  return ok;
}

if (import.meta.main && !process.env.VITEST) {
  preflight();
  const dir = process.argv[2] ?? process.env.EVAL_OUT ?? join(tmpdir(), "mediwise-eval-out");
  if (!(await runStatic(dir))) process.exitCode = 1;
}
