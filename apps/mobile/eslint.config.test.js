import { ESLint } from "eslint";
import { expect, test } from "vitest";

test("ESLint checks the bridge and skips native projects and bundled assets", async () => {
  const eslint = new ESLint({ cwd: import.meta.dirname });
  expect(await eslint.isPathIgnored("src/bridge.ts")).toBe(false);
  expect(await eslint.isPathIgnored("android/app/main.js")).toBe(true);
  expect(await eslint.isPathIgnored("ios/App/main.js")).toBe(true);
  expect(await eslint.isPathIgnored("www/native-bridge.js")).toBe(true);
}, 30_000);
