import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const catalog = "ios/App/App/Assets.xcassets/";
const res = "android/app/src/main/res/";

test("the iOS icon is a 1024 pixel RGB PNG without alpha", () => {
  const icon = readFileSync(catalog + "AppIcon.appiconset/AppIcon-512@2x.png");
  expect(icon.readUInt32BE(16)).toBe(1024);
  expect(icon.readUInt32BE(20)).toBe(1024);
  expect(icon[25]).toBe(2);
});

test("the iOS launch image has a dark variant", () => {
  expect(readFileSync(catalog + "Splash.imageset/Contents.json", "utf8")).toContain('"dark"');
});

test.each(["ic_launcher_foreground", "splash"])("Android %s uses the favicon mark", (name) => {
  const path = readFileSync("../web/public/favicon.svg", "utf8").match(/ d="([^"]+)"/)?.[1];
  const vector = readFileSync(res + "drawable/" + name + ".xml", "utf8");
  expect(vector).toContain(`android:pathData="${path}"`);
  expect(vector).toContain('android:fillType="evenOdd"');
});
