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

const iosPaths = `    paths:
      - ".github/workflows/ios.yml"
      - "apps/mobile/**"`;

function expectIos(workflow) {
  expect(triggers(workflow)).toBe(`  pull_request:
    types: [opened, synchronize, reopened, ready_for_review]
${iosPaths}
  push:
    branches: [main]
${iosPaths}
  schedule:
    - cron: "30 20 * * *"
  workflow_dispatch:`);
  expect(checkJobs(workflow)).toEqual(["simulator"]);
  const header = block(workflow, "simulator").split("\n    runs-on:")[0];
  expect(header.replace(/\n +/g, " ")).toBe(
    "    if: >- github.event_name != 'pull_request' || " +
      "(!github.event.pull_request.draft && " +
      "github.event.pull_request.head.repo.full_name == github.repository && " +
      "github.actor != 'dependabot[bot]')",
  );
  expectCheckPolicy(workflow, "");
}

test("iOS runs for eligible mobile changes, nightly and by request", () => {
  expectIos(ios);
  rejectsChanges(ios, expectIos, [
    [iosPaths, ""],
    [iosPaths, `${iosPaths}\n      - "apps/web/**"`],
    [`[main]\n${iosPaths}`, `[main]\n${iosPaths}\n      - "packages/**"`],
    [`[main]\n${iosPaths}`, "[main]"],
    [", ready_for_review", ""],
    ['  schedule:\n    - cron: "30 20 * * *"\n', ""],
    ["workflow_dispatch:", ""],
    ["!github.event.pull_request.draft &&", ""],
    ["'dependabot[bot]')", "$& || github.event.pull_request.draft"],
    ["jobs:", "jobs:\n  extra:\n    runs-on: ubuntu-latest\n    steps:\n      - run: true"],
    ["head.repo.full_name", "base.repo.full_name"],
    ["github.actor !=", "github.actor =="],
    ["cancel-in-progress: ${{ github.event_name == 'pull_request' }}", "cancel-in-progress: true"],
  ]);
});

const check = readWorkflow("check");
const deployWeb = readWorkflow("deploy-web");
const android = readWorkflow("android");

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

const ignoredEdit =
  "github.event.action == 'edited' && " +
  "(github.event.pull_request.draft || !github.event.changes.title)";
const titleGuard = "(github.event.action != 'edited' || github.event.changes.title)";
const readyJob = `    if: >-
      \${{ !github.event.pull_request.draft &&
      ${titleGuard} }}`;
const staticIf = `    if: >-
      github.event.action != 'edited' ||
      (github.event.changes.title && !github.event.pull_request.draft)`;
const ready = "${{ !github.event.pull_request.draft }}";
const shardFlag = "--shard=${{ env.SHARD }}/2";

test.each([
  ["../../package.json", "pnpm --filter @mediwise/e2e e2e"],
  ["../e2e/package.json", "playwright test"],
])("the e2e script in %s forwards shard arguments and failures", (path, expected) => {
  const { scripts } = JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
  const verify = (command) => expect(command).toBe(expected);
  verify(scripts.e2e);
  rejectsChanges(scripts.e2e, verify, [
    [expected, "$& tests/overflow.spec.ts"],
    [expected, "$& || true"],
  ]);
});

function expectShards(workflow) {
  expect(workflow).not.toMatch(/^ {4}strategy:/m);
  const header = `${readyJob}
    runs-on: ubuntu-latest
    timeout-minutes: 20
    env:
      SUPABASE_CLI_VERSION: 2.120.0`;
  const first = block(workflow, "e2e_1");
  expect(first.split(/^ {6}- /m)[0]).toBe(`${header}
      SHARD: 1
    steps: &e2e_steps
`);
  expect(block(workflow, "e2e_2")).toBe(`${header}
      SHARD: 2
    steps: *e2e_steps`);
  expect(findStep(first, "supabase start")).not.toMatch(/^ *(?:if|continue-on-error):/m);
  const upload = findStep(first, "actions/upload-artifact");
  expect(upload.split("\n")).toContain("          name: playwright-report-${{ env.SHARD }}");
}

test("two independent e2e jobs share steps and upload separate reports", () => {
  expectShards(check);
  rejectsChanges(check, expectShards, [
    ["SHARD: 2", "SHARD: 1"],
    ["  perf:", "  perf:\n    strategy:\n      matrix:\n        shard: [1, 2]"],
    ["steps: *e2e_steps", "steps:\n      - run: pnpm e2e"],
    ["name: Start Supabase", "name: Start Supabase\n        if: env.SHARD == '1'"],
    ["playwright-report-${{ env.SHARD }}", "playwright-report"],
  ]);
});

test.each([
  ["e2e_1", "pnpm coverage", "env.SHARD == '1'"],
  ["e2e_1", `pnpm e2e ${shardFlag}`, ""],
  ["perf", "pnpm perf", ""],
  ["static", "pnpm size", ""],
  ["static", "pnpm check", "github.event.pull_request.draft"],
  ["static", "pnpm check:static", ready],
])("%s runs exactly the expected step for %s", (job, command, condition) => {
  const run = `run: ${command}`;
  const expected = condition ? `if: ${condition}\n        ${run}` : run;
  function verify(workflow) {
    const steps = block(workflow, job)
      .split(/^ {6}- /m)
      .slice(1);
    expect(steps.map((step) => step.trimEnd())).toContain(expected);
  }
  verify(check);
  const step = `      - ${expected}\n`;
  rejectsChanges(check, verify, [
    [step, ""],
    [step, `${step}        if: false\n`],
    [step, `${step}        continue-on-error: true\n`],
  ]);
  if (command === "pnpm coverage") {
    rejectsChanges(check, verify, [
      [step, "      - run: pnpm coverage\n"],
      [condition, "env.SHARD == '3'"],
    ]);
  } else if (command.endsWith(shardFlag)) {
    rejectsChanges(check, verify, [
      [` ${shardFlag}`, ""],
      [shardFlag, "--shard=${{ env.SHARD }}/3"],
    ]);
  } else if (condition) {
    const opposite = condition === ready ? "github.event.pull_request.draft" : ready;
    rejectsChanges(check, verify, [[step, step.replace(condition, opposite)]]);
  }
});

function expectChecks(workflow) {
  expect(workflow).not.toMatch(/^ {2}check:|^ {4}name: check$/m);
  const lint = block(workflow, "static").split("\n    runs-on:")[0];
  expect(lint.replace(/\n +/g, " ")).toBe(
    staticIf.replace(/\n +/g, " ") +
      ` name: >- \${{ ${ignoredEdit} && 'lint-skipped' || 'lint-and-test' }}`,
  );
  for (const job of ["e2e_1", "e2e_2", "changes"]) {
    expect(block(workflow, job).startsWith(`${readyJob}\n`)).toBe(true);
  }
  const changes = block(workflow, "changes");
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

test("only title edits on ready pull requests start checks after an edit", () => {
  expectChecks(check);
  for (const job of ["e2e_1", "e2e_2", "changes"]) {
    const header = `${job}:\n${readyJob}`;
    rejectsChanges(check, expectChecks, [
      [header, header.replace("!github.event.pull_request.draft &&", "")],
      [header, header.replace(titleGuard, "true")],
    ]);
  }
  rejectsChanges(check, expectChecks, [
    [staticIf, ""],
    [staticIf, staticIf.replace(" && !github.event.pull_request.draft", "")],
    [staticIf, staticIf.replace("github.event.changes.title && ", "")],
    ["'lint-skipped'", "'lint-and-test'"],
    ["  static:", "  check:\n  static:"],
    ["lint-and-test", "check"],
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

function gitRepository() {
  const cwd = temporaryDirectory();
  const git = (...args) =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], {
      cwd,
      encoding: "utf8",
      env: { PATH: "/usr/bin:/bin", HOME: cwd, GIT_CONFIG_NOSYSTEM: "1" },
    }).trim();
  git("init", "-q", "-b", "main");
  git("commit", "-qm", "base", "--allow-empty");
  function commit(path) {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), "change");
    git("add", path);
    git("commit", "-qm", path);
  }
  return { cwd, git, commit };
}

test("the diff selects web and eligible Android builds independently", { timeout: 30_000 }, () => {
  const { cwd, commit } = gitRepository();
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
    commit(path);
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

function checkJobs(workflow) {
  const jobs = workflow.split("\njobs:\n")[1];
  return Array.from(jobs.matchAll(/^ {2}([\w-]+):/gm), (match) => match[1]);
}

function expectCheckPolicy(workflow, suffix) {
  const concurrency = workflow.split("\nconcurrency:\n")[1].split("\njobs:")[0].trimEnd();
  expect(concurrency.replace("group: >-\n    ", "group: ").replace(/\n {4}/g, " ")).toBe(
    "  group: ${{ github.workflow }}-" +
      "${{ github.event_name == 'pull_request' && github.ref || github.sha }}" +
      `${suffix}\n` +
      "  cancel-in-progress: ${{ github.event_name == 'pull_request' }}",
  );
  expect(workflow.split("\njobs:\n")[1]).not.toMatch(/^ +(?:- )?continue-on-error:/m);
}

test("only PR updates cancel previous checks and every job propagates failure", () => {
  const suffix = `\${{ ${ignoredEdit} && '-edit' || '' }}`;
  const verify = (workflow) => expectCheckPolicy(workflow, suffix);
  verify(check);
  rejectsChanges(check, verify, [
    ["'-edit'", "''"],
    ["github.event_name == 'pull_request' && github.ref || github.sha", "github.ref"],
    [`- run: pnpm e2e ${shardFlag}`, "$&\n        continue-on-error: true"],
    ["- run: pnpm perf", "- continue-on-error: true\n        run: pnpm perf"],
    ["cancel-in-progress: ${{ github.event_name == 'pull_request' }}", "cancel-in-progress: true"],
  ]);
  for (const job of checkJobs(check)) {
    const header = `\n  ${job}:\n`;
    rejectsChanges(check, verify, [[header, `${header}    continue-on-error: true\n`]]);
  }
});

function guardJobs(workflow) {
  return checkJobs(workflow).filter((job) => job !== "gate");
}

const titleSha = "66e72920af32222769c386d81f89656ebcb6d6d5";
const titleStep = `uses: amannn/action-semantic-pull-request@${titleSha} # v6.1.4
        env:
          GITHUB_TOKEN: \${{ secrets.GITHUB_TOKEN }}
        with:
          types: |
            feat
            fix
            refactor
            perf
            test
            docs
            style
            build
            ci
            chore
            revert`;

function expectGate(workflow) {
  expect(workflow).not.toMatch(/^ *permissions:/m);
  const guards = guardJobs(workflow);
  const gate = block(workflow, "gate");
  const needs = gate.match(/^ {4}needs: \[(.+)\]$/m);
  expect(needs?.[1].split(", ").sort()).toEqual([...guards].sort());
  expect(gate.split("\n    runs-on:")[0]).toBe(`    name: >-
      \${{ (github.event.pull_request.draft && 'check-draft') ||
      (github.event.action == 'edited' && !github.event.changes.title && 'check-skipped') ||
      'check' }}
    needs: [${needs[1]}]
    if: >-
      always() && github.event_name == 'pull_request' && !github.event.pull_request.draft &&
      ${titleGuard}`);
  const steps = gate.split(/^ {6}- /m).slice(1);
  expect(steps).toEqual([expect.stringMatching(/^shell: bash\n/), titleStep]);
  const step = findStep(gate, "shell: bash");
  expect(step).not.toMatch(/^ *if:/m);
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
    ["'check-skipped'", "'check'"],
    ["  gate:", "  gate:\n    permissions: read-all"],
    [`      - ${titleStep}`, ""],
    [titleStep, `${titleStep}\n        if: false`],
    [titleStep, `${titleStep}\n        continue-on-error: true`],
    [titleStep, titleStep.replace("            feat\n", "")],
    [titleStep, `${titleStep}\n            extra`],
    ["perf, android]", "perf]"],
    ["e2e_1, e2e_2,", "e2e_1,"],
    ["  gate:", "  audit:\n    runs-on: ubuntu-latest\n    steps:\n      - run: exit 0\n  gate:"],
    ["always() && ", ""],
    ["'pull_request' && !github.event.pull_request.draft", "'pull_request'"],
    [`${titleGuard}\n    runs-on:`, "true\n    runs-on:"],
    ["needs.static.result", "needs.changes.result"],
    ["WEB: ${{ needs.changes.outputs.web", "WEB: ${{ needs.changes.outputs.android"],
    ["BUILD_ANDROID:", "BUILD:"],
    ["- shell: bash", "- shell: sh"],
    ["- shell: bash", "$&\n        if: false"],
  ]);
});

test("the gate accepts skips only for paths explicitly excluded by the diff", () => {
  const cwd = temporaryDirectory();
  const guards = guardJobs(check);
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
  expect(scripts.coverage).toBe("turbo run coverage --concurrency 2");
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
  const filtered = { ...scripts, coverage: `${scripts.coverage} --filter=@mediwise/web` };
  expect(() => expectStatic(filtered, packages)).toThrow();
  for (const command of ["pnpm test:gates", "pnpm deadcode", "--filter=@mediwise/config"]) {
    const changed = { ...scripts, "check:static": scripts["check:static"].replace(command, "") };
    expect(() => expectStatic(changed, packages)).toThrow();
  }
  const uncovered = { name: "@mediwise/new", scripts: { test: "vitest run" } };
  expect(() => expectStatic(scripts, [...packages, uncovered])).toThrow();
});

test("API coverage includes the unit and database projects", () => {
  const manifest = new URL("../api/package.json", import.meta.url);
  const { scripts } = JSON.parse(readFileSync(manifest, "utf8"));
  const flag = "--config vitest.coverage.config.ts";
  function expectCoverageConfig(command) {
    expect(command).toContain(flag);
  }
  expectCoverageConfig(scripts.coverage);
  rejectsChanges(scripts.coverage, expectCoverageConfig, [[flag, ""]]);

  const path = new URL("../api/vitest.coverage.config.ts", import.meta.url);
  const config = readFileSync(path, "utf8");
  function verify(source) {
    expect(source.split("\n")).toContain(
      '    projects: ["./vitest.config.ts", "./vitest.db.config.ts"],',
    );
  }
  verify(config);
  rejectsChanges(config, verify, [
    ['"./vitest.config.ts", ', ""],
    [', "./vitest.db.config.ts"', ""],
  ]);
});

function triggers(workflow) {
  const body = workflow.split("\non:\n")[1].split(/^[^\s#]/m)[0];
  return body.replace(/^#.*$/gm, "").trimEnd();
}

function expectCheckCall(workflow) {
  expect(triggers(workflow)).toBe(`  pull_request:
    types: [opened, edited, synchronize, reopened, ready_for_review]
  workflow_call:
    outputs:
      deploy:
        value: \${{ jobs.changes.outputs.deploy }}`);
  expect(workflow).not.toMatch(/^ {2}coverage:|^ {4}name: coverage$/m);
  const changes = block(workflow, "changes");
  expect(changes.split("\n")).toContain("      deploy: ${{ steps.deploy.outputs.deploy }}");
  expect(findStep(changes, "actions/checkout")).toMatch(/^ {10}fetch-depth: 0$/m);
  expect(findStep(changes, "id: deploy")).toContain(
    "id: deploy\n        if: github.event_name == 'push'\n        env:\n" +
      "          BEFORE: ${{ github.event.before }}\n",
  );
}

test("check runs only for pull requests and callers and returns the push decision", () => {
  expectCheckCall(check);
  rejectsChanges(check, expectCheckCall, [
    [", edited", ""],
    [", synchronize", ""],
    [", ready_for_review", ""],
    ["  pull_request:", "  push:\n  pull_request:"],
    ["  pull_request:", "  pull_request:\n    paths-ignore: [docs/**]"],
    ["jobs.changes.outputs.deploy", "jobs.changes.outputs.web"],
    ["steps.deploy.outputs.deploy", "steps.diff.outputs.web"],
    ["fetch-depth: 0\n      - id: diff", "fetch-depth: 1\n      - id: diff"],
    ["github.event.before", "github.sha"],
    ["if: github.event_name == 'push'", "if: false"],
    ["  static:", "  coverage:\n  static:"],
    ["  static:", "  static:\n    name: coverage"],
  ]);
});

function expectDeployWorkflow(workflow) {
  expect(triggers(workflow)).toBe(`  push:
    branches: [main]
  repository_dispatch:
    types: [cms-published]
  workflow_dispatch:`);
  expect(workflow).not.toMatch(/^concurrency:|^ {2}coverage:|^ {4}name: coverage$/m);
  expect(block(workflow, "check")).toBe("    uses: ./.github/workflows/check.yml");
  const deploy = block(workflow, "deploy");
  expect(deploy.split("    runs-on:")[0].trimEnd()).toBe(`    needs: check
    if: >-
      \${{ !cancelled() && needs.check.result == 'success' &&
      github.repository == 'theyashgupta/mediwise' &&
      (github.event_name != 'push' || needs.check.outputs.deploy == 'true') }}
    concurrency:
      group: deploy-mediwise
      cancel-in-progress: false
      queue: max`);
  expect(findStep(deploy, "actions/checkout")).toMatch(/^ {10}fetch-depth: 0$/m);
  const steps = deploy.split(/^ {6}- /m);
  const guard = findStep(deploy, "id: current");
  expect(guard).toMatch(/^id: current\n {8}run: \|\n/);
  expect(steps.indexOf(guard)).toBeGreaterThan(steps.indexOf(findStep(deploy, "name: Build")));
  const upload = findStep(deploy, "cloudflare/wrangler-action");
  expect(steps[steps.indexOf(guard) + 1]).toBe(upload);
  for (const name of ["Deploy", "Summary", "Smoke"]) {
    const step = findStep(deploy, `name: ${name}\n`);
    expect(step).toContain(`name: ${name}\n        if: steps.current.outputs.current == 'true'\n`);
    expect(steps.indexOf(step)).toBeGreaterThan(steps.indexOf(guard));
  }
}

test("every main push runs checks and only eligible deployments share a queue", () => {
  expectDeployWorkflow(deployWeb);
  rejectsChanges(deployWeb, expectDeployWorkflow, [
    ["[main]", "[dev]"],
    ["[main]", "[main]\n    paths: [apps/web/**]"],
    ["cms-published", "other"],
    ["workflow_dispatch:", ""],
    ["  check:", "  coverage:\n  check:"],
    ["uses: ./.github/workflows/check.yml", "uses: ./.github/workflows/android.yml"],
    ["  check:", "  check:\n    if: github.repository == 'theyashgupta/mediwise'"],
    ["needs: check", "needs: build"],
    ["!cancelled() && ", ""],
    ["needs.check.result == 'success' &&", ""],
    ["github.repository ==", "github.repository !="],
    ["github.event_name !=", "github.event_name =="],
    ["needs.check.outputs.deploy", "needs.check.outputs.web"],
    ["jobs:", "concurrency: deploy-mediwise\n\njobs:"],
    ["group: deploy-mediwise", "group: other"],
    ["cancel-in-progress: false", "cancel-in-progress: true"],
    ["      queue: max", ""],
    ["fetch-depth: 0", "fetch-depth: 1"],
    ["- name: Deploy", "- run: true\n      - name: Deploy"],
    ...["Deploy", "Summary", "Smoke"].map((name) => [
      `name: ${name}\n        if: steps.current.outputs.current`,
      `name: ${name}\n        if: 'true'`,
    ]),
  ]);
});

function pushStep(workflow) {
  return findStep(block(workflow, "changes"), "id: deploy");
}

function guardStep(workflow) {
  return findStep(block(workflow, "deploy"), "id: current");
}

test("the push decision and the last check before upload use identical paths", () => {
  function paths(step) {
    const match = step.match(/^ {10}paths=\((.+)\)$/m);
    expect(match).toBeTruthy();
    expect(step).toContain('-- "${paths[@]}"');
    return match[1].split(" ");
  }
  const expected = ["apps/web", "packages", "pnpm-lock.yaml", ".github/workflows/deploy-web.yml"];
  expect(paths(pushStep(check))).toEqual(expected);
  const verify = (workflow) => expect(paths(guardStep(workflow))).toEqual(paths(pushStep(check)));
  verify(deployWeb);
  rejectsChanges(deployWeb, verify, [
    ["paths=(apps/web packages", "paths=(apps/web"],
    ['-- "${paths[@]}"', "-- apps/web"],
  ]);
});

function expectOutput(step, cwd, env, expected) {
  const output = join(cwd, "output");
  writeFileSync(output, "");
  const result = runStep(step, cwd, { ...env, GITHUB_OUTPUT: output });
  expect(result.status, result.stderr).toBe(0);
  expect(readFileSync(output, "utf8")).toBe(`${expected}\n`);
  return result.stdout;
}

test("the push diff covers the entire push and deploys on diff errors", { timeout: 30_000 }, () => {
  const { cwd, git, commit } = gitRepository();
  function verify(workflow, before, deploy) {
    expectOutput(pushStep(workflow), cwd, { BEFORE: before }, `deploy=${deploy}`);
  }
  for (const path of ["docs/testing.md", "apps/api/file", "apps/mobile/file"]) {
    commit(path);
    verify(check, "HEAD^", false);
  }
  verify(check, "missing", true);
  verify(check, "", true);
  rejectsChanges(check, (workflow) => verify(workflow, "HEAD^", false), [
    ["deploy=false", "deploy=true"],
  ]);
  rejectsChanges(check, (workflow) => verify(workflow, "missing", true), [
    ["deploy=true", "deploy=false"],
  ]);
  for (const path of [
    "apps/web/file",
    "packages/shared/file",
    "pnpm-lock.yaml",
    ".github/workflows/deploy-web.yml",
  ]) {
    commit(path);
    verify(check, "HEAD^", true);
  }
  const before = git("rev-parse", "HEAD^");
  commit("docs/other.md");
  verify(check, before, true);
  rejectsChanges(check, (workflow) => verify(workflow, before, true), [
    ['"$BEFORE"..HEAD', "HEAD^..HEAD"],
    ["pnpm-lock.yaml .github/workflows/deploy-web.yml)", "pnpm-lock.yaml)"],
  ]);
});

test("a newer web change blocks upload but a docs push does not", { timeout: 30_000 }, () => {
  const { cwd, git, commit } = gitRepository();
  const origin = temporaryDirectory();
  const build = temporaryDirectory();
  commit("apps/web/index.html");
  const sha = git("rev-parse", "HEAD");
  git("clone", "-q", "--bare", cwd, origin);
  git("clone", "-q", origin, build);
  function advance(path) {
    commit(path);
    git("-C", origin, "fetch", "-q", cwd, "HEAD:refs/heads/main");
  }
  function verify(workflow, current, ref = "refs/heads/main") {
    const env = { GITHUB_SHA: sha, GITHUB_REF: ref };
    const stdout = expectOutput(guardStep(workflow), build, env, `current=${current}`);
    if (!current || ref !== "refs/heads/main") expect(stdout).toMatch(/^::notice::.+/m);
  }
  verify(deployWeb, true);
  advance("docs/testing.md");
  verify(deployWeb, true);
  rejectsChanges(deployWeb, (workflow) => verify(workflow, true), [['-- "${paths[@]}"', "-- ."]]);
  advance("packages/shared/file");
  rejectsChanges(deployWeb, (workflow) => verify(workflow, false), [
    ["git fetch origin main", "true"],
  ]);
  verify(deployWeb, false);
  rejectsChanges(deployWeb, (workflow) => verify(workflow, false), [
    ["..origin/main", "..HEAD"],
    ["paths=(apps/web packages", "paths=(apps/web"],
    ["::notice::Skipping deployment", "Skipping deployment"],
  ]);
  function expectFailure(workflow, revision) {
    const env = {
      GITHUB_SHA: revision,
      GITHUB_REF: "refs/heads/main",
      GITHUB_OUTPUT: join(build, "output"),
    };
    expect(runStep(guardStep(workflow), build, env).status).toBe(1);
  }
  expectFailure(deployWeb, "missing");
  rejectsChanges(deployWeb, (workflow) => expectFailure(workflow, "missing"), [
    ["[[ $? == 1 ]] || exit 1", "true"],
  ]);
  git("-C", build, "remote", "set-url", "origin", join(origin, "missing"));
  expectFailure(deployWeb, sha);
  rejectsChanges(deployWeb, (workflow) => expectFailure(workflow, sha), [
    ["git fetch origin main || exit 1", "git fetch origin main || true"],
  ]);
  for (const ref of ["refs/tags/v1", "refs/heads/rollback"]) {
    verify(deployWeb, true, ref);
    rejectsChanges(deployWeb, (workflow) => verify(workflow, true, ref), [
      ['"$GITHUB_REF" != refs/heads/main', "false == true"],
      ["::notice::Skipping the main comparison", "Skipping the main comparison"],
    ]);
  }
});
