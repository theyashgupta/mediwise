import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const plist = readFileSync(new URL("./ios/App/App/Info.plist", import.meta.url), "utf8").replace(
  />\s+</g,
  "><",
);

test("iOS explains camera and photo library access", () => {
  expect(plist).toContain(
    "<key>NSCameraUsageDescription</key><string>MediWise uses the camera to take a photo of your report.</string>",
  );
  expect(plist).toContain(
    "<key>NSPhotoLibraryUsageDescription</key><string>MediWise gets only the report photos that you select.</string>",
  );
});

test("iOS opens auth and report links in MediWise", () => {
  expect(plist).toContain(
    "<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLSchemes</key><array><string>me.theyashgupta.mediwise</string></array></dict></array>",
  );
});
