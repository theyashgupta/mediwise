import { useSyncExternalStore } from "react";
import { createListeners } from "@/common/utils/listeners";
import { tryStorage } from "@/common/utils/try-storage";

export type Theme = "light" | "dark" | "system";

const storageKey = "theme";
const themeColors = { light: "#FBFAF7", dark: "#181715" };
const { subscribe, notify } = createListeners();
let current: Theme | undefined;

/**
 * Reads the stored theme, falling back to the system preference.
 *
 * @remarks
 * Storage can throw in private windows, so a failure means "system".
 */
function readTheme(): Theme {
  const stored = tryStorage(() => localStorage.getItem(storageKey), null);
  return stored === "light" || stored === "dark" ? stored : "system";
}

/**
 * Sets the browser bar and the status bar of the installed app to the colour of the theme.
 *
 * @remarks
 * `index.html` has one theme-color tag per system scheme. "system" gives each tag its own colour back.
 */
function applyThemeColor(theme: Theme) {
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
    const scheme = meta.media.includes("dark") ? "dark" : "light";
    meta.content = themeColors[theme === "system" ? scheme : theme];
  });
}

/**
 * Persists the theme and applies it to the document root.
 *
 * @remarks
 * "system" removes `data-theme` so the `prefers-color-scheme` tokens in globals.css take over.
 * `index.html` applies the stored value before first paint with the same storage key.
 */
function setTheme(theme: Theme) {
  current = theme;
  tryStorage(() => localStorage.setItem(storageKey, theme), undefined);
  if (theme === "system") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  applyThemeColor(theme);
  notify();
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, () => (current ??= readTheme()));
  return { theme, setTheme };
}
