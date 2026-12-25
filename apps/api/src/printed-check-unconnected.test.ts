import { existsSync, readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

const root = `${import.meta.dirname}/../../..`;
const skip = new Set(["node_modules", "dist", "build", ".gradle", ".cxx", "Pods", "DerivedData"]);

function* sources(directory: string): Generator<string> {
  for (const entry of readdirSync(`${root}/${directory}`, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      if (!skip.has(entry.name)) yield* sources(path);
    } else if (entry.isFile() && /\.(?:[cm]?[jt]sx?|swift|kt|java|mm?)$/.test(entry.name)) {
      yield path;
    }
  }
}

function mentionsCheck(path: string, source: string) {
  if (path === "apps/api/src/printed-check-unconnected.test.ts") return false;
  if (path === "packages/engine/src/printed-check.ts") return false;
  if (/^packages\/engine\/src\/.+\.test\.ts$/.test(path)) return false;
  if (path === "packages/engine/src/index.ts") {
    source = source.replace(/^export \* from "\.\/printed-check\.js";$/m, "");
  }
  return /\b(?:checkPrinted|preparePrintedCheck|printed-check)\b/.test(source);
}

test("the scanner catches a call outside the engine", () => {
  expect(mentionsCheck("apps/api/src/example.ts", "checkPrinted(pages, read);")).toBe(true);
});

test("the scanner catches a call in printed-names", () => {
  expect(mentionsCheck("packages/engine/src/printed-names.ts", "checkPrinted()")).toBe(true);
});

test("the printed check stays unconnected", () => {
  const offenders: string[] = [];
  let walked = 0;
  for (const group of ["apps", "packages"]) {
    for (const entry of readdirSync(`${root}/${group}`, { withFileTypes: true })) {
      if (!entry.isDirectory() || skip.has(entry.name)) continue;
      const directory = `${group}/${entry.name}/src`;
      if (!existsSync(`${root}/${directory}`)) continue;
      for (const path of sources(directory)) {
        walked++;
        if (mentionsCheck(path, readFileSync(`${root}/${path}`, "utf8"))) offenders.push(path);
      }
    }
  }
  expect(walked).toBeGreaterThan(100);
  expect(offenders).toEqual([]);
});
