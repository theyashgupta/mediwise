import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

function checkEsToolkit(lockfile) {
  const entries = lockfile.matchAll(/^  es-toolkit@(\d+\.\d+\.\d+):/gm);
  const versions = Array.from(entries, (match) => match[1]);
  const vulnerable = versions.filter((version) => {
    const [major, minor, patch] = version.split(".").map(Number);
    return major === 1 && minor >= 26 && (minor < 53 || (minor === 53 && patch === 0));
  });
  return { versions, vulnerable };
}

test("the workspace lockfile resolves only safe es-toolkit versions", () => {
  const lockfile = readFileSync(new URL("../../pnpm-lock.yaml", import.meta.url), "utf8");
  const { versions, vulnerable } = checkEsToolkit(lockfile);
  expect(versions.length).toBeGreaterThan(0);
  expect(vulnerable).toEqual([]);
});

test("the check reports vulnerable es-toolkit versions even after a patched version", () => {
  const lockfile = "packages:\n  es-toolkit@1.53.1:\n  es-toolkit@1.52.0:";
  expect(checkEsToolkit(lockfile).vulnerable).toEqual(["1.52.0"]);
});

test("the check accepts es-toolkit 1.53.1 and 1.100.0", () => {
  const lockfile = "packages:\n  es-toolkit@1.53.1:\n  es-toolkit@1.100.0:";
  expect(checkEsToolkit(lockfile).vulnerable).toEqual([]);
});
