import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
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

afterEach(() => {
  vi.unstubAllEnvs();
});

function nativeHtml() {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  return nativePlugin().transformIndexHtml(html);
}

function policy(html) {
  return html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? "";
}

test("the native policy precedes every script and allows the inline theme by hash", () => {
  const html = nativeHtml();
  const csp = policy(html);
  expect(csp).toBeTruthy();
  expect(html.indexOf(csp)).toBeLessThan(html.indexOf("<script"));
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  expect(inline.length).toBeGreaterThan(0);
  for (const [, body] of inline) {
    const hash = createHash("sha256").update(body).digest("base64");
    expect(csp.match(/script-src [^;]+/)?.[0]).toBe(`script-src 'self' 'sha256-${hash}'`);
  }
});

test("native CSP keeps the website restrictions and uses only the build origins", () => {
  vi.stubEnv("VITE_API_URL", "https://api.example.test:8443/v1");
  vi.stubEnv("VITE_SUPABASE_URL", "https://auth.example.test/");
  const csp = policy(nativeHtml());
  expect(csp.split("; ")).toEqual([
    "default-src 'self'",
    expect.stringMatching(/^script-src /),
    "style-src 'self' 'unsafe-inline'",
    "connect-src 'self' https://api.example.test:8443 https://auth.example.test",
    "img-src 'self' data: blob: https://auth.example.test",
    "font-src 'self'",
    "frame-src 'none'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ]);
  expect(csp).not.toMatch(/cashfree|frame-ancestors|\*/);
});

test("the native policy uses the app's API default", () => {
  vi.stubEnv("VITE_API_URL", "");
  expect(policy(nativeHtml())).toContain("connect-src 'self' http://localhost:3001 ");
});

test("only the native build requires a Supabase URL for its policy", () => {
  vi.stubEnv("VITE_SUPABASE_URL", "");
  expect(() => build("production")).not.toThrow();
  expect(() => build("native")).toThrow(/VITE_SUPABASE_URL/);
});

test.each(["VITE_API_URL", "VITE_SUPABASE_URL"])(
  "native CSP rejects wildcard hosts in %s",
  (key) => {
    vi.stubEnv(key, "https://*.example.test");
    expect(() => build("native")).toThrow(key);
  },
);
