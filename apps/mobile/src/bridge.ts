import { App, type BackButtonListenerEvent } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { Capacitor, SystemBars, SystemBarsStyle } from "@capacitor/core";
import { Keyboard } from "@capacitor/keyboard";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar } from "@capacitor/status-bar";
import { CapacitorShareTarget, type ShareReceivedEvent } from "@capgo/capacitor-share-target";
import type { NativeBridge } from "@mediwise/shared";
import { linkPath } from "./links";

declare global {
  interface Window {
    mediwiseNative: NativeBridge;
  }
}

const platform = Capacitor.getPlatform() === "ios" ? "ios" : "android";

window.mediwiseNative = {
  platform,
  getAppId: async () => (await App.getInfo()).id,
  openBrowser: (url) => Browser.open({ url }),
};

async function closeBrowser() {
  try {
    await Browser.close();
  } catch {
    return;
  }
}

async function openLink({ url }: { url: string }) {
  const path = linkPath(url, location.origin);
  if (!path) return;
  if (path.startsWith("/reports/")) {
    location.assign(path);
    return;
  }
  await closeBrowser();
  location.replace(path);
}

async function receiveShare({ files }: ShareReceivedEvent) {
  const form = new FormData();
  for (const file of files) {
    let shared: File;
    try {
      const response = await fetch(Capacitor.convertFileSrc(file.uri));
      if (!response.ok) throw new Error(response.statusText);
      const type = file.mimeType === "application/octet-stream" ? "" : file.mimeType;
      shared = new File([await response.blob()], file.name, { type });
    } catch {
      shared = new File([], file.name, { type: "application/octet-stream" });
    }
    form.append("files", shared, shared.name);
  }
  if (!form.has("files")) return;
  const cache = await caches.open("mediwise-share");
  await cache.put("/share-target/files", new Response(form));
  location.assign("/reports/upload?shared=1");
}

void App.addListener("appUrlOpen", openLink).catch(() => undefined);
void CapacitorShareTarget.addListener("shareReceived", receiveShare).catch(() => undefined);

const openOverlay = ["dialog", "alertdialog", "menu", "listbox"]
  .map((role) => `[role="${role}"][data-state="open"]`)
  .join(", ");

function handleBack({ canGoBack }: BackButtonListenerEvent) {
  if (document.querySelector(openOverlay)) {
    const target = document.activeElement ?? document;
    target.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
  } else if (canGoBack) {
    history.back();
  } else {
    void App.minimizeApp().catch(() => undefined);
  }
}

function watchTheme() {
  const tags = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
  const dark = window.matchMedia("(prefers-color-scheme: dark)");

  function updateSystemBars() {
    const color = tags.find(
      (tag) => !tag.media || tag.media.includes("dark") === dark.matches,
    )?.content;
    if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return;

    const rgb = Number.parseInt(color.slice(1), 16);
    const brightness = 0.299 * (rgb >> 16) + 0.587 * ((rgb >> 8) & 255) + 0.114 * (rgb & 255);
    const style = brightness < 128 ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
    if (platform === "android") {
      void StatusBar.setBackgroundColor({ color }).catch(() => undefined);
    }
    void SystemBars.setStyle({ style }).catch(() => undefined);
  }

  const observer = new MutationObserver(updateSystemBars);
  for (const tag of tags) observer.observe(tag, { attributes: true });
  dark.addEventListener("change", updateSystemBars);
  updateSystemBars();
}

function scrollFocusedField() {
  const field = document.activeElement;
  if (field?.tagName === "INPUT" || field?.tagName === "TEXTAREA") {
    field.scrollIntoView({ block: "center" });
  }
}

function start() {
  void App.addListener("backButton", handleBack).catch(() => undefined);
  void Keyboard.addListener("keyboardDidShow", scrollFocusedField).catch(() => undefined);
  watchTheme();
}

function hideSplash() {
  void SplashScreen.hide().catch(() => undefined);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", start, { once: true });
} else {
  start();
}

if (document.readyState === "complete") {
  hideSplash();
} else {
  window.addEventListener("load", hideSplash, { once: true });
}
