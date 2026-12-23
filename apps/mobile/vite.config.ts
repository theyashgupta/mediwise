import type { UserConfig } from "vite";

export default {
  build: {
    outDir: "www",
    lib: {
      entry: "src/bridge.ts",
      name: "MediWiseNative",
      formats: ["iife"],
      fileName: () => "native-bridge.js",
    },
  },
} satisfies UserConfig;
