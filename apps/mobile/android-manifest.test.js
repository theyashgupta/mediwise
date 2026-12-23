import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const xml = readFileSync(
  new URL("./android/app/src/main/AndroidManifest.xml", import.meta.url),
  "utf8",
);
const activity =
  xml.match(/<activity\b[^>]*android:name="\.MainActivity"[^>]*>[\s\S]*?<\/activity>/)?.[0] ?? "";
const filters = activity.match(/<intent-filter>[\s\S]*?<\/intent-filter>/g) ?? [];

test("the Android app disables cloud backups", () => {
  expect(xml).toMatch(/<application\b[^>]*\sandroid:allowBackup="false"/);
});

test("MainActivity handles auth and report links in separate browsable filters", () => {
  const views = filters.filter((filter) => filter.includes('"android.intent.action.VIEW"'));
  expect(views).toHaveLength(2);
  for (const host of ["auth", "reports"]) {
    const filter = views.find((view) => view.includes(`android:host="${host}"`));
    expect(filter).toContain('android:scheme="${applicationId}"');
    expect(filter).toContain("android.intent.category.DEFAULT");
    expect(filter).toContain("android.intent.category.BROWSABLE");
    if (host === "auth") expect(filter).toContain('android:path="/callback"');
  }
});

test.each(["SEND", "SEND_MULTIPLE"])(
  "MainActivity accepts only supported files for %s",
  (action) => {
    const shares = filters.filter((filter) => filter.includes(`"android.intent.action.${action}"`));
    expect(shares).toHaveLength(1);
    expect(shares[0]).toContain("android.intent.category.DEFAULT");
    expect(
      [...shares.join("").matchAll(/android:mimeType="([^"]+)"/g)].map((match) => match[1]).sort(),
    ).toEqual(["application/pdf", "image/heic", "image/jpeg", "image/png"]);
  },
);

test("the only requested permission is internet access", () => {
  expect(xml.match(/<uses-permission\b/g)).toHaveLength(1);
  expect(xml).toContain('android:name="android.permission.INTERNET"');
});

test("Android debug installs separately with a test name", () => {
  const gradle = readFileSync(new URL("./android/app/build.gradle", import.meta.url), "utf8");
  expect(gradle).toMatch(/debug\s*\{[^}]*applicationIdSuffix "\.test"/);
  const names = readFileSync(
    new URL("./android/app/src/debug/res/values/strings.xml", import.meta.url),
    "utf8",
  );
  for (const key of ["app_name", "title_activity_main"]) {
    expect(names).toContain(`<string name="${key}">MediWise Test</string>`);
  }
});
