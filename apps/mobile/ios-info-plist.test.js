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
    "<key>CFBundleURLTypes</key><array><dict><key>CFBundleURLSchemes</key><array><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string></array></dict></array>",
  );
});

test.each([
  ["Debug", "me.theyashgupta.mediwise.test", "MediWise Test"],
  ["Release", "me.theyashgupta.mediwise", "MediWise"],
])("iOS %s uses its own bundle id and display name", (config, id, name) => {
  const project = readFileSync(
    new URL("./ios/App/App.xcodeproj/project.pbxproj", import.meta.url),
    "utf8",
  );
  const target = project
    .split("isa = XCBuildConfiguration;")
    .find(
      (block) =>
        block.includes("PRODUCT_BUNDLE_IDENTIFIER =") && block.includes(`name = ${config};`),
    );
  expect(target).toContain(`PRODUCT_BUNDLE_IDENTIFIER = ${id};`);
  expect(target).toContain(`APP_DISPLAY_NAME = "${name}";`);
  expect(plist).toContain("<key>CFBundleDisplayName</key><string>$(APP_DISPLAY_NAME)</string>");
});
