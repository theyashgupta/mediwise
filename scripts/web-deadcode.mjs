import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const legacy = {
  "app/service-worker.ts#watchForUpdate":
    "Update tests import the callback that registration uses locally.",
  "common/hooks/use-install-prompt.ts#installOffer":
    "Tests import the offer rules that the install hook calls locally.",
  "common/hooks/use-install-prompt.ts#isIos":
    "Tests import the platform check used locally to choose the install hint.",
  "config/site-files.ts#webManifest":
    "Tests import the manifest builder used locally to generate site files.",
  "modules/markers/config/marker.ts#nameInSentence":
    "Tests import the capitalization rule used locally for marker descriptions.",
  "modules/reports/config/export.ts#birthDateTerm":
    "Tests import the date label helper used locally to build the profile export.",
  "modules/reports/hooks/use-selected-files.ts#fileErrors":
    "Tests import the validator used locally by the file selection hook.",
};

function findings({ files, issues }) {
  return [
    ...files,
    ...issues.flatMap(({ file, exports = [] }) =>
      exports.map(({ name }) => file.replace(/^apps\/web\/src\//, "") + "#" + name),
    ),
  ].sort();
}

function referenced(file, name) {
  const tree = ts.createSourceFile(
    file,
    readFileSync("apps/web/src/" + file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const options = { noLib: true, noResolve: true, types: [] };
  const host = ts.createCompilerHost(options);
  host.getSourceFile = () => tree;
  const checker = ts.createProgram([file], options, host).getTypeChecker();
  const fn = tree.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === name,
  );
  if (!fn) return false;
  const symbol = checker.getSymbolAtLocation(fn.name);
  function visit(node) {
    if (node === fn) return false;
    if (
      ts.isIdentifier(node) &&
      node.text === name &&
      symbol &&
      checker.getSymbolAtLocation(node) === symbol
    )
      return true;
    return ts.forEachChild(node, visit);
  }
  return visit(tree);
}

function production(cwd) {
  return findings(
    JSON.parse(
      execFileSync(
        "knip",
        [
          "--workspace",
          "apps/web",
          "--production",
          "--include",
          "files,exports",
          "--reporter",
          "json",
          "--no-exit-code",
        ],
        { cwd, encoding: "utf8" },
      ),
    ),
  );
}
const expected = Object.keys(legacy).sort();
const current = production(process.cwd());
function withWorkspace(run) {
  const fixture = mkdtempSync(".knip-fixture-");
  try {
    const src = join(fixture, "apps/web/src");
    mkdirSync(src, { recursive: true });
    for (const path of [
      "package.json",
      "pnpm-workspace.yaml",
      "knip.json",
      "apps/web/package.json",
    ])
      copyFileSync(path, join(fixture, path));
    return run(fixture, src);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
}

const base = execFileSync("git", ["merge-base", "HEAD", "origin/main"], {
  encoding: "utf8",
}).trim();
const previous = withWorkspace((fixture) => {
  const input = execFileSync(
    "git",
    [
      "archive",
      base,
      "apps/web/src",
      "apps/web/scripts",
      "apps/web/tsconfig.json",
      "apps/web/vite.config.ts",
    ],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  execFileSync("tar", ["-xf", "-", "-C", fixture], { input });
  return production(fixture);
});
function verify(previous, current, expected) {
  assert.deepEqual(current, expected, "New or stale production Knip findings");
  assert.ok(
    current.length <= previous.length,
    "Production Knip findings increased since the merge base",
  );
}
verify(previous, current, expected);
for (const key of expected)
  assert.ok(referenced(...key.split("#")), key + " must be used in its own file");

const moved = ["new.ts#testOnly"];
assert.doesNotThrow(() => verify(["old.ts#testOnly"], moved, moved));
assert.throws(() => verify([], moved, moved), /increased/);
assert.throws(() => verify(moved, [], moved), /stale/);

withWorkspace((fixture, src) => {
  writeFileSync(join(src, "main.tsx"), 'import { live } from "./live";live();');
  writeFileSync(join(src, "live.ts"), "export function live(){} export function testOnly(){}");
  writeFileSync(join(src, "health.ts"), "export function getHealth(){}");
  writeFileSync(
    join(src, "health.test.ts"),
    'import {getHealth} from "./health";import {testOnly} from "./live";getHealth();testOnly();',
  );
  assert.deepEqual(production(fixture), ["apps/web/src/health.ts", "live.ts#testOnly"]);
});
