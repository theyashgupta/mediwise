import { App, type BackButtonListenerEvent } from "@capacitor/app";
import { Browser } from "@capacitor/browser";
import { SystemBars, SystemBarsStyle } from "@capacitor/core";
import { Keyboard } from "@capacitor/keyboard";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar } from "@capacitor/status-bar";
import type { NativeBridge } from "@mediwise/shared";

declare global {
  interface Window {
    mediwiseNative: NativeBridge;
  }
}

window.mediwiseNative = {
  openBrowser: (url) => Browser.open({ url }),
};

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
    void StatusBar.setBackgroundColor({ color }).catch(() => undefined);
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
