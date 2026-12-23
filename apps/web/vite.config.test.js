import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import config from "./vite.config";
import pkg from "./package.json";
import turbo from "./turbo.json";

test("the native script pulls content and builds in native mode", () => {
  expect(pkg.scripts["build:native"]).toBe("node scripts/pull-content.ts && vite build -m native");
});

test("Turbo caches the native output separately", () => {
  expect(turbo.tasks["build:native"]).toEqual({
    dependsOn: ["^build"],
    env: ["CMS_URL"],
    outputs: ["dist-native/**"],
  });
});

function build(mode) {
  return config({ command: "build", mode });
}

function pluginNames(mode) {
  return build(mode)
    .plugins.flat(Infinity)
    .map((plugin) => plugin.name);
}

test("only the website generates site files and a service worker", () => {
  for (const name of ["mediwise-site-files", "mediwise-service-worker"]) {
    expect(pluginNames("production")).toContain(name);
    expect(pluginNames("native")).not.toContain(name);
  }
  expect(pluginNames("production")).not.toContain("mediwise-native");
});

test("the native build writes to its own directory", () => {
  expect(build("native").build?.outDir).toBe("dist-native");
  expect(build("production").build?.outDir ?? "dist").toBe("dist");
});

function nativePlugin() {
  return build("native").plugins.find((plugin) => plugin.name === "mediwise-native");
}

test("native HTML loads the bridge before the app and omits the manifest", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const output = nativePlugin().transformIndexHtml(html);
  expect(output).not.toContain('rel="manifest"');
  expect(output).toContain('<script src="/native-bridge.js"></script>');
  expect(output.indexOf("native-bridge.js")).toBeLessThan(output.indexOf('type="module"'));
});

test("the native build removes the worker copied from public", () => {
  const dir = mkdtempSync(join(tmpdir(), "mediwise-"));
  try {
    const worker = join(dir, "sw.js");
    writeFileSync(worker, "");
    nativePlugin().writeBundle({ dir });
    expect(existsSync(worker)).toBe(false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
