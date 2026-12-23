import type { NativeBridge } from "@mediwise/shared";

declare global {
  interface Window {
    mediwiseNative?: NativeBridge;
  }
}

export function getNativeBridge(): NativeBridge | undefined {
  return import.meta.env.MODE === "native" ? window.mediwiseNative : undefined;
}

export function isIosApp() {
  return getNativeBridge()?.platform === "ios";
}
