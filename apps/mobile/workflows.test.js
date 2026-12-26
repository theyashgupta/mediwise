import { execFileSync, spawnSync } from "node:child_process";
import { globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { expect, onTestFinished, test } from "vitest";

test.each(["android", "ios"])("%s smoke builds use only dev settings", (platform) => {
  const workflow = readFileSync(
    new URL(`../../.github/workflows/${platform}.yml`, import.meta.url),
    "utf8",
  );
  expect(workflow).not.toContain("secrets.VITE_");
  expect(workflow).not.toContain("MOBILE_VITE_APP_ORIGIN");
  for (const name of ["VITE_API_URL", "VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"]) {
    expect(workflow).toContain(`${name}: \${{ secrets.DEV_${name} }}`);
  }
  expect(workflow).toContain("VITE_APP_ORIGIN: http://localhost:5173");
  expect(workflow).toContain('VITE_PAYMENTS_ENABLED: "false"');
});

function readWorkflow(platform) {
  return readFileSync(new URL(`../../.github/workflows/${platform}.yml`, import.meta.url), "utf8");
}

const ios = readWorkflow("ios");
const apk = readWorkflow("android").split("\n  smoke:")[0];

function findStep(workflow, marker) {
  const step = workflow.split(/^ {6}- /m).find((part) => part.includes(marker));
  expect(step, marker).toBeDefined();
  return step;
}

function runStep(step, cwd, env) {
  const script = step
    .split(/\brun: /)[1]
    .replace(/^\|\n/, "")
    .replace(/^ {10}/gm, "");
  const result = spawnSync("bash", ["-e", "-o", "pipefail", "-c", script], {
    cwd,
    env: { PATH: `${cwd}:/usr/bin:/bin`, RUNNER_TEMP: cwd, ...env },
    encoding: "utf8",
    timeout: 20_000,
  });
  expect(result.error).toBeUndefined();
  return result;
}

function temporaryDirectory() {
  const dir = mkdtempSync(join(tmpdir(), "workflow-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("iOS checks the image JDK before exporting it for Maestro", { timeout: 30_000 }, () => {
  expect(ios).not.toContain("actions/setup-java");
  const step = findStep(ios.split("brew install")[0], "JAVA_HOME_21_arm64");
  const dir = temporaryDirectory();
  const env = { GITHUB_ENV: join(dir, "env"), JAVA_HOME_21_arm64: dir };
  mkdirSync(join(dir, "bin"));
  writeFileSync(join(dir, "bin/java"), '#!/bin/sh\necho "$@"\nexit "$JAVA_STATUS"', {
    mode: 0o755,
  });
  writeFileSync(env.GITHUB_ENV, "");
  const failure = runStep(step, dir, { ...env, JAVA_STATUS: "1" });
  expect(failure.status).toBeGreaterThan(0);
  expect(readFileSync(env.GITHUB_ENV, "utf8")).toBe("");
  const success = runStep(step, dir, { ...env, JAVA_STATUS: "0" });
  expect(success.status).toBe(0);
  expect(success.stdout.trim()).toBe("-version");
  expect(readFileSync(env.GITHUB_ENV, "utf8").trim()).toBe(`JAVA_HOME=${dir}`);
});

test("iOS fails when the image JDK variable is unset", { timeout: 30_000 }, () => {
  const dir = temporaryDirectory();
  const step = findStep(ios, "JAVA_HOME_21_arm64");
  const result = runStep(step, dir, { GITHUB_ENV: join(dir, "env") });
  expect(result.status).toBeGreaterThan(0);
  expect(result.stderr).toContain("JAVA_HOME_21_arm64");
});

test.each([
  ["a successful retry", "Could not GET 'artifact'", 0, ["build", "sleep 60", "build"], 0],
  ["a compile error", "Compilation failed", 0, ["build"], 17],
  ["two failed downloads", "Could not HEAD 'artifact'", 23, ["build", "sleep 60", "build"], 23],
])(
  "the APK build handles %s",
  { timeout: 30_000 },
  (_scenario, message, secondStatus, calls, status) => {
    const dir = temporaryDirectory();
    const step = findStep(apk, "android:debug");
    writeFileSync(
      join(dir, "pnpm"),
      `#!/bin/sh
if [ -f calls ]; then
  echo build >> calls
  if [ "$SECOND_STATUS" != 0 ]; then echo "$MESSAGE" >&2; fi
  exit "$SECOND_STATUS"
fi
echo build > calls
echo "$MESSAGE" >&2
exit 17`,
      { mode: 0o755 },
    );
    writeFileSync(join(dir, "sleep"), '#!/bin/sh\necho "sleep $*" >> calls', { mode: 0o755 });
    const result = runStep(step, dir, { MESSAGE: message, SECOND_STATUS: String(secondStatus) });
    expect(readFileSync(join(dir, "calls"), "utf8").trim().split("\n")).toEqual(calls);
    expect(result.status).toBe(status);
    expect(step).toContain("shell: bash");
  },
);

test("the APK job caches Gradle dependencies", () => {
  expect(findStep(apk, "actions/setup-java")).toContain("cache: gradle");
});

function expectIosTriggers(workflow) {
  const triggers = workflow.split("\non:\n")[1].split(/^[^\s#]/m)[0];
  expect(triggers.match(/^ {2}[^\s#][^:]*/gm)).toEqual(["  push", "  workflow_dispatch"]);
  expect(triggers).toMatch(/^ {4}branches: \[main\]$/m);
  expect(triggers.split("paths:")[1]).toMatch(/^ {6}- "\.github\/workflows\/ios\.yml"$/m);
}

test("iOS runs on main and by hand, not on pull requests", () => {
  expectIosTriggers(ios);
});

test.each([
  ["a pull_request trigger", "\n  push:\n", "\n  pull_request:\n  push:\n"],
  ["push paths without its own workflow", '      - ".github/workflows/ios.yml"\n', ""],
  ["a commented out path", '- ".github/workflows/ios.yml"', '# - ".github/workflows/ios.yml"'],
])("the iOS trigger check rejects %s", (_case, from, to) => {
  const workflow = ios.replace(from, to);
  expect(workflow).not.toBe(ios);
  expect(() => expectIosTriggers(workflow)).toThrow();
});

const check = readWorkflow("check");
const android = readWorkflow("android");
const title = readWorkflow("pr-title");

function block(workflow, key) {
  const body = workflow.split(`\n  ${key}:\n`)[1].split(/^ {2}\S|^[^\s#]/m)[0];
  return body.replace(/^ +#.*\n/gm, "").trimEnd();
}

function rejectsChanges(workflow, verify, mutations) {
  for (const [from, to] of mutations) {
    const changed = workflow.replace(from, to);
    expect(changed, from).not.toBe(workflow);
    expect(() => verify(changed), from).toThrow();
  }
}

function expectAndroid(workflow) {
  expect(workflow.split("\non:\n")[1].split("\n\n")[0]).toBe(`  workflow_call:
  push:
    branches: [main]
    paths:
      - ".github/workflows/android.yml"
      - "apps/mobile/**"
      - "apps/web/**"
      - "packages/**"
  workflow_dispatch:`);
  for (const job of ["apk", "smoke"]) {
    expect(block(workflow, job)).toContain(
      "    if: github.event_name != 'pull_request' || " +
        "(github.event.pull_request.head.repo.full_name == github.repository && " +
        "github.actor != 'dependabot[bot]')",
    );
  }
}

test("Android runs by request, on matching main pushes and through the PR workflow", () => {
  expectAndroid(android);
  rejectsChanges(android, expectAndroid, [
    ["workflow_call:", "pull_request:"],
    ["workflow_dispatch:", "pull_request:"],
    ["[main]", "[dev]"],
    ['- ".github/workflows/android.yml"', '# - ".github/workflows/android.yml"'],
    ["apps/mobile/**", "apps/api/**"],
    ["github.actor !=", "github.actor =="],
    ["needs: apk\n    if:", "needs: apk\n    # if:"],
  ]);
});

function expectTitle(workflow) {
  expect(block(workflow, "pull_request")).toBe(
    "    types: [opened, edited, synchronize, reopened, ready_for_review]",
  );
  const condition =
    "(github.event.action != 'edited' || github.event.changes.title) && " +
    "(github.event.action != 'synchronize' || !github.event.pull_request.draft)";
  const job = block(workflow, "title").replace(/\n +/g, " ");
  expect(job).toContain(`    if: >- ${condition} `);
  expect(job).toContain(` name: >- \${{ ${condition} && 'pr-title' || 'title-skipped' }} `);
}

test("body edits and draft pushes leave the previous title result intact", () => {
  expectTitle(title);
  rejectsChanges(title, expectTitle, [
    [", ready_for_review", ""],
    ["  title:", "  pr-title:"],
    ["changes.title", "changes.body"],
    ["!github.event.pull_request.draft", "true"],
    ["'title-skipped'", "'pr-title'"],
    ["draft) &&", "draft) ||"],
  ]);
});

const ready = "${{ !github.event.pull_request.draft }}";

function expectChecks(workflow) {
  expect(block(workflow, "pull_request")).toBe(
    "    types: [opened, synchronize, reopened, ready_for_review]",
  );
  expect(workflow).not.toMatch(/^  check:|^    name: check$/m);
  const lint = block(workflow, "static");
  expect(lint).toMatch(/^    name: lint-and-test$/m);
  expect(lint).not.toMatch(/^    if:/m);
  expect(lint).toContain("      - if: github.event.pull_request.draft\n        run: pnpm check\n");
  expect(lint).toContain(`      - if: ${ready}\n        run: pnpm check:static\n`);
  expect(lint).toMatch(/^      - run: pnpm size$/m);
  const e2e = block(workflow, "e2e");
  expect(e2e.startsWith(`    if: ${ready}\n`)).toBe(true);
  expect(e2e).toMatch(/^      - run: pnpm coverage$/m);
  const changes = block(workflow, "changes");
  expect(changes.startsWith(`    if: ${ready}\n`)).toBe(true);
  expect(changes).toContain("      web: ${{ steps.diff.outputs.web }}");
  expect(changes).toContain("      android: ${{ steps.diff.outputs.android }}");
  expect(changes.replace(/\n +/g, " ")).toContain(
    " BASE: ${{ github.event.pull_request.base.sha }} CAN_BUILD: >- " +
      "${{ github.event_name == 'pull_request' && " +
      "github.event.pull_request.head.repo.full_name == github.repository && " +
      "github.actor != 'dependabot[bot]' }}",
  );
  expect(block(workflow, "perf")).toContain(
    "    needs: changes\n" +
      "    if: ${{ !github.event.pull_request.draft && needs.changes.outputs.web == 'true' }}\n",
  );
  expect(block(workflow, "android")).toBe(`    needs: changes
    if: github.event_name == 'pull_request' && needs.changes.outputs.android == 'true'
    uses: ./.github/workflows/android.yml
    secrets: inherit`);
}

test("drafts run all unit tests and other runs split them between static and coverage", () => {
  expectChecks(check);
  rejectsChanges(check, expectChecks, [
    [", ready_for_review", ""],
    ["  pull_request:", "  pull_request:\n    paths: [apps/**]"],
    ["  static:", "  check:\n  static:"],
    ["lint-and-test", "check"],
    ["- if: github.event.pull_request.draft", `- if: ${ready}`],
    [`- if: ${ready}`, "- if: github.event.pull_request.draft"],
    ["pnpm check:static", "pnpm check"],
    ["pnpm size", "true"],
    [`e2e:\n    if: ${ready}`, "e2e:"],
    ["pnpm coverage", "true"],
    [`changes:\n    if: ${ready}`, "changes:"],
    ["steps.diff.outputs.web", "steps.diff.outputs.android"],
    ["steps.diff.outputs.android", "steps.diff.outputs.web"],
    ["github.event_name == 'pull_request' &&\n", "true &&\n"],
    ["head.repo.full_name", "base.repo.full_name"],
    ["dependabot[bot]", "another-bot"],
    ["!github.event.pull_request.draft && needs", "needs"],
    ["outputs.web == 'true'", "outputs.web == 'false'"],
    ["android:\n    needs: changes", "android:"],
    ["if: github.event_name == 'pull_request' && needs", "if: needs"],
    ["outputs.android == 'true'", "outputs.android == 'false'"],
    ["workflows/android.yml\n    secrets", "workflows/ios.yml\n    secrets"],
    ["secrets: inherit", ""],
  ]);
});

test("the diff selects web and eligible Android builds independently", { timeout: 30_000 }, () => {
  const cwd = temporaryDirectory();
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
      cwd,
      env: { PATH: "/usr/bin:/bin", HOME: cwd, GIT_CONFIG_NOSYSTEM: "1" },
    });
  git("init", "-q");
  git("commit", "-qm", "base", "--allow-empty");
  const output = join(cwd, "output");
  function verify(workflow, web, androidBuild, canBuild = true, base = "HEAD^") {
    writeFileSync(output, "");
    const step = findStep(block(workflow, "changes"), "id: diff");
    const result = runStep(step, cwd, {
      GITHUB_OUTPUT: output,
      BASE: base,
      CAN_BUILD: String(canBuild),
    });
    expect(result.status, result.stderr).toBe(0);
    expect(readFileSync(output, "utf8")).toBe(`web=${web}\nandroid=${androidBuild}\n`);
  }
  for (const [path, web, build] of [
    ["docs/testing.md", false, false],
    ["apps/api/file", true, false],
    ["apps/e2e/file", true, false],
    ["pnpm-lock.yaml", true, false],
    ["apps/mobile/file", false, true],
    ["apps/web/file", true, true],
    ["packages/shared/file", true, true],
    [".github/workflows/android.yml", false, true],
    [".github/workflows/check.yml", true, true],
  ]) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), "change");
    git("add", path);
    git("commit", "-qm", path);
    verify(check, web, build);
    if (build) verify(check, web, false, false);
    if (path === ".github/workflows/android.yml") {
      rejectsChanges(check, (workflow) => verify(workflow, false, true), [
        [".github/workflows/android.yml", ".github/workflows/ios.yml"],
      ]);
    }
  }
  verify(check, true, false, false, "");
  const diff = findStep(block(check, "changes"), "id: diff");
  const env = { BASE: "missing-base", CAN_BUILD: "true", GITHUB_OUTPUT: output };
  expect(runStep(diff, cwd, env).status).toBe(1);
  rejectsChanges(check, (workflow) => verify(workflow, true, true), [
    [".github/workflows/check.yml || {", ".github/workflows/ios.yml || {"],
  ]);
  rejectsChanges(check, (workflow) => verify(workflow, true, false, false), [
    ['"$CAN_BUILD" == true', "true"],
  ]);
});

const guards = ["changes", "static", "e2e", "perf", "android"];

function expectGate(workflow) {
  const gate = block(workflow, "gate");
  expect(gate).toContain(
    "    name: ${{ github.event.pull_request.draft && 'check-draft' || 'check' }}\n",
  );
  expect(gate).toContain(`    needs: [${guards.join(", ")}]\n`);
  expect(gate).toContain(
    "    if: always() && github.event_name == 'pull_request' && !github.event.pull_request.draft\n",
  );
  expect(gate.match(/^      - .+$/gm)).toEqual(["      - shell: bash"]);
  const step = findStep(gate, "shell: bash");
  for (const job of guards) {
    expect(step).toContain(`          ${job.toUpperCase()}: \${{ needs.${job}.result }}\n`);
  }
  expect(step).toContain("          WEB: ${{ needs.changes.outputs.web }}\n");
  expect(step).toContain("          BUILD_ANDROID: ${{ needs.changes.outputs.android }}\n");
}

test("only ready pull requests report the check gate after all guards finish", () => {
  expectGate(check);
  rejectsChanges(check, expectGate, [
    ["'check-draft'", "'check'"],
    ["perf, android]", "perf]"],
    ["always() && ", ""],
    ["'pull_request' && !github.event.pull_request.draft", "'pull_request'"],
    ["needs.static.result", "needs.changes.result"],
    ["WEB: ${{ needs.changes.outputs.web", "WEB: ${{ needs.changes.outputs.android"],
    ["BUILD_ANDROID:", "BUILD:"],
    ["- shell: bash", "- shell: sh"],
  ]);
});

test("the gate accepts skips only for paths explicitly excluded by the diff", () => {
  const cwd = temporaryDirectory();
  const success = Object.fromEntries(guards.map((job) => [job.toUpperCase(), "success"]));
  function verify(workflow, env, pass) {
    const step = findStep(block(workflow, "gate"), "shell: bash");
    const result = runStep(step, cwd, { ...success, WEB: "true", BUILD_ANDROID: "true", ...env });
    expect(result.status, JSON.stringify(env)).toBe(pass ? 0 : 1);
  }
  verify(check, {}, true);
  for (const job of Object.keys(success)) {
    for (const status of ["failure", "cancelled", "skipped", ""]) {
      verify(check, { [job]: status }, false);
    }
    rejectsChanges(check, (workflow) => verify(workflow, { [job]: "failure" }, false), [
      [`"$${job}" == success`, "true"],
    ]);
  }
  for (const [job, flag] of [
    ["PERF", "WEB"],
    ["ANDROID", "BUILD_ANDROID"],
  ]) {
    verify(check, { [job]: "skipped", [flag]: "false" }, true);
    verify(check, { [job]: "skipped", [flag]: "" }, false);
    verify(check, { [job]: "failure", [flag]: "false" }, false);
    verify(check, { [job]: "cancelled", [flag]: "false" }, false);
    rejectsChanges(check, (workflow) => verify(workflow, { [job]: "skipped" }, false), [
      [`"$${flag}" == false`, "true"],
    ]);
  }
  const skipped = { PERF: "skipped", ANDROID: "skipped", WEB: "false", BUILD_ANDROID: "false" };
  verify(check, skipped, true);
});

function expectStatic(scripts, packages) {
  const full = "turbo run typecheck lint test --concurrency 2";
  const tests = "turbo run test --filter=@mediwise/mobile --filter=@mediwise/config";
  expect(scripts.check.split(" && ")).toContain(full);
  expect(scripts["check:static"]).toBe(
    scripts.check.replace(full, `turbo run typecheck lint --concurrency 2 && ${tests}`),
  );
  const filters = scripts["check:static"].split(" ").filter((word) => word.startsWith("--filter="));
  for (const pkg of packages) {
    if (pkg.scripts?.test && !pkg.scripts.coverage) {
      expect(filters).toContain(`--filter=${pkg.name}`);
    }
  }
}

test("check:static preserves every check and tests packages without coverage", () => {
  const cwd = new URL("../../", import.meta.url);
  const read = (path) => JSON.parse(readFileSync(new URL(path, cwd), "utf8"));
  const { scripts } = read("package.json");
  const packages = globSync(["apps/*/package.json", "packages/*/package.json"], { cwd }).map(read);
  expectStatic(scripts, packages);
  for (const command of ["pnpm test:gates", "pnpm deadcode", "--filter=@mediwise/config"]) {
    const changed = { ...scripts, "check:static": scripts["check:static"].replace(command, "") };
    expect(() => expectStatic(changed, packages)).toThrow();
  }
  const uncovered = { name: "@mediwise/new", scripts: { test: "vitest run" } };
  expect(() => expectStatic(scripts, [...packages, uncovered])).toThrow();
});
