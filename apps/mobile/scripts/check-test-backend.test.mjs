import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";

const script = join(import.meta.dirname, "check-test-backend.sh");
const headers = readFileSync(new URL("../../web/public/_headers", import.meta.url), "utf8");
const sources = headers.match(/connect-src ([^;]+)/)[1].split(/\s+/);
let dir;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "test backend "));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

function check(web = dir, path = script) {
  return spawnSync("sh", [path, web], { encoding: "utf8" });
}

test.each([
  ["onrender.com", "assets/index.js"],
  ["supabase.co", "index.html"],
])("a production %s host in %s stops the build", (domain, file) => {
  const url = sources.find((source) => source.endsWith("." + domain));
  mkdirSync(join(dir, "assets"));
  writeFileSync(join(dir, file), `const backend = "${url}/";`);
  const result = check();
  expect(result.status).toBe(1);
  expect(result.stderr.trim()).toMatch(/^error: .*sync again with the dev values.*$/);
  expect(result.stderr).toContain(new URL(url).hostname);
});

test("dev hosts and Cashfree pass", () => {
  writeFileSync(
    join(dir, "app.js"),
    "https://dev.onrender.com https://dev.supabase.co https://api.cashfree.com",
  );
  expect(check().status).toBe(0);
});

test("the guard ignores copied headers and source maps", () => {
  writeFileSync(join(dir, "_headers"), headers);
  writeFileSync(join(dir, "app.js.map"), headers);
  expect(check().status).toBe(0);
});

test("a missing web directory passes", () => {
  expect(check(join(dir, "missing")).status).toBe(0);
});

test("the build fails if connect-src has no backend hosts", () => {
  const copy = join(dir, "mobile/scripts/check-test-backend.sh");
  mkdirSync(join(dir, "mobile/scripts"), { recursive: true });
  mkdirSync(join(dir, "web/public"), { recursive: true });
  copyFileSync(script, copy);
  writeFileSync(
    join(dir, "web/public/_headers"),
    "connect-src https://api.cashfree.com; img-src https://example.org",
  );
  const result = check(dir, copy);
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/^error:/);
});

test("Android checks the synced assets before each debug build", () => {
  const gradle = readFileSync(new URL("../android/app/build.gradle", import.meta.url), "utf8");
  expect(gradle).toContain("../../scripts/check-test-backend.sh");
  expect(gradle).toContain("src/main/assets/public");
  expect(gradle).toMatch(/preDebugBuild' \}\.configureEach\s*\{\s*dependsOn checkTestBackend/);
  expect(gradle).toContain("outputs.upToDateWhen { false }");
});

test("iOS checks the synced public folder only for Debug", () => {
  const project = readFileSync(
    new URL("../ios/App/App.xcodeproj/project.pbxproj", import.meta.url),
    "utf8",
  );
  const phase = project.match(
    /([A-F0-9]{24}) = \{\s*isa = PBXShellScriptBuildPhase;[^}]*check-test-backend\.sh[^}]*\}/,
  );
  expect(phase).toBeTruthy();
  expect(phase[0]).toContain("alwaysOutOfDate = 1");
  expect(phase[0]).toContain('$CONFIGURATION\\" = \\"Debug');
  expect(phase[0]).toContain("$SRCROOT/App/public");
  expect(project.match(/buildPhases = \(([^)]*)\)/)[1]).toContain(
    `Resources */,\n\t\t\t\t${phase[1]},`,
  );
});
