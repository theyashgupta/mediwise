import type { CapacitorConfig } from "@capacitor/cli";

export default {
  appId: "me.theyashgupta.mediwise",
  appName: "MediWise",
  webDir: "www",
  plugins: {
    SplashScreen: { launchShowDuration: 3000, launchAutoHide: true },
  },
} satisfies CapacitorConfig;
