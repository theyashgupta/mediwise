import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("the Android app disables cloud backups", () => {
  const path = new URL("./android/app/src/main/AndroidManifest.xml", import.meta.url);
  const manifest = readFileSync(path, "utf8");
  expect(manifest).toMatch(/<application\b[^>]*\sandroid:allowBackup="false"/);
});
