import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

test.each(["pull_request", "push"])("android runs on %s changes to its own workflow", (event) => {
  const trigger = readWorkflow("android")
    .split(`\n  ${event}:\n`)[1]
    .split(/\n {2}\S/)[0];
  expect(trigger.split("paths:")[1]).toContain('- ".github/workflows/android.yml"');
});
