import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

test("the web Knip config rejects an unused file and accepts an imported file", ({
  onTestFinished,
}) => {
  const root = join(import.meta.dirname, "../..");
  const config = JSON.parse(readFileSync(join(root, "knip.json"), "utf8"));
  const cwd = mkdtempSync(join(tmpdir(), "web-knip-"));
  onTestFinished(() => rmSync(cwd, { recursive: true, force: true }));
  const run = () => spawnSync(join(root, "node_modules/.bin/knip"), [], { cwd, encoding: "utf8" });

  writeFileSync(join(cwd, "package.json"), "{}");
  writeFileSync(join(cwd, "knip.json"), JSON.stringify(config.workspaces["apps/web"]));
  mkdirSync(join(cwd, "src"));
  writeFileSync(join(cwd, "src/main.tsx"), 'import "./used";');
  writeFileSync(join(cwd, "src/used.ts"), "export {};");
  const unused = join(cwd, "src/unused.ts");
  writeFileSync(unused, "export {};");

  const result = run();
  expect(result.status).toBe(1);
  expect(result.stdout).toContain("src/unused.ts");
  rmSync(unused);
  expect(run().status).toBe(0);
}, 30_000);
