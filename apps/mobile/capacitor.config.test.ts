import { expect, test } from "vitest";
import config from "./capacitor.config";

test("MediWise serves bundled assets and hides the splash screen after three seconds", () => {
  expect(config).toEqual({
    appId: "me.theyashgupta.mediwise",
    appName: "MediWise",
    webDir: "www",
    plugins: {
      SplashScreen: { launchShowDuration: 3000, launchAutoHide: true },
    },
  });
});
