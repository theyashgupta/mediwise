import { afterEach, beforeEach, expect, test, vi } from "vitest";

const plugins = vi.hoisted(() => ({
  open: vi.fn().mockResolvedValue(undefined),
  appListener: vi.fn().mockResolvedValue({}),
  keyboardListener: vi.fn().mockResolvedValue({}),
  minimize: vi.fn().mockResolvedValue(undefined),
  background: vi.fn().mockResolvedValue(undefined),
  style: vi.fn().mockResolvedValue(undefined),
  hide: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@capacitor/browser", () => ({ Browser: { open: plugins.open } }));
vi.mock("@capacitor/app", () => ({
  App: { addListener: plugins.appListener, minimizeApp: plugins.minimize },
}));
vi.mock("@capacitor/keyboard", () => ({ Keyboard: { addListener: plugins.keyboardListener } }));
vi.mock("@capacitor/splash-screen", () => ({ SplashScreen: { hide: plugins.hide } }));
vi.mock("@capacitor/status-bar", () => ({
  StatusBar: { setBackgroundColor: plugins.background },
}));
vi.mock("@capacitor/core", () => ({
  SystemBars: { setStyle: plugins.style },
  SystemBarsStyle: { Dark: "DARK", Light: "LIGHT" },
}));

const light = { media: "(prefers-color-scheme: light)", content: "#FBFAF7" };
const dark = { media: "(prefers-color-scheme: dark)", content: "#181715" };
const observe = vi.fn();
let changed: () => void;
let scheme: EventTarget & { matches: boolean };
let overlay: string | undefined;

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  overlay = undefined;
  light.content = "#FBFAF7";
  dark.content = "#181715";
  scheme = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), {
      matchMedia: (query: string) => {
        expect(query).toBe(dark.media);
        return scheme;
      },
    }),
  );
  vi.stubGlobal(
    "document",
    Object.assign(new EventTarget(), {
      readyState: "loading",
      querySelectorAll: vi.fn((selector) =>
        selector === 'meta[name="theme-color"]' ? [light, dark] : [],
      ),
      querySelector: (selector: string) =>
        overlay && selector.includes(`[role="${overlay}"][data-state="open"]`) ? {} : null,
      activeElement: new EventTarget(),
    }),
  );
  vi.stubGlobal("history", { back: vi.fn() });
  vi.stubGlobal(
    "MutationObserver",
    class {
      constructor(callback: () => void) {
        changed = callback;
      }
      observe = observe;
    },
  );
  vi.stubGlobal(
    "KeyboardEvent",
    class extends Event {
      key: string;
      constructor(type: string, options: KeyboardEventInit) {
        super(type, options);
        this.key = options.key ?? "";
      }
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

async function start() {
  await import("./bridge");
  document.dispatchEvent(new Event("DOMContentLoaded"));
}

function back(canGoBack: boolean) {
  const listener = plugins.appListener.mock.calls.find(([name]) => name === "backButton");
  listener?.[1]({ canGoBack });
}

test("the browser bridge is available before the document is ready", async () => {
  await import("./bridge");
  expect(document.querySelectorAll).not.toHaveBeenCalled();
  const url = "https://example.com/login";
  await window.mediwiseNative.openBrowser(url);
  expect(plugins.open).toHaveBeenCalledWith({ url });
  plugins.open.mockRejectedValueOnce(new Error("unavailable"));
  await expect(window.mediwiseNative.openBrowser(url)).rejects.toThrow("unavailable");
});

test.each(["dialog", "alertdialog", "menu", "listbox"])(
  "back sends Escape to an open %s and stays on the page",
  async (role) => {
    await start();
    overlay = role;
    const escape = vi.fn();
    document.activeElement?.addEventListener("keydown", escape);
    back(true);
    expect(escape).toHaveBeenCalledWith(expect.objectContaining({ key: "Escape", bubbles: true }));
    expect(history.back).not.toHaveBeenCalled();
    expect(plugins.minimize).not.toHaveBeenCalled();
  },
);

test("back navigates when possible and minimizes at the root", async () => {
  await start();
  back(true);
  expect(history.back).toHaveBeenCalledOnce();
  expect(plugins.minimize).not.toHaveBeenCalled();
  back(false);
  expect(history.back).toHaveBeenCalledOnce();
  expect(plugins.minimize).toHaveBeenCalledOnce();
});

test("both system bars follow the system scheme and explicit theme overrides", async () => {
  await start();
  expect(plugins.background).toHaveBeenLastCalledWith({ color: light.content });
  expect(plugins.style).toHaveBeenLastCalledWith({ style: "LIGHT" });
  scheme.matches = true;
  scheme.dispatchEvent(new Event("change"));
  expect(plugins.background).toHaveBeenLastCalledWith({ color: dark.content });
  expect(plugins.style).toHaveBeenLastCalledWith({ style: "DARK" });
  for (const tag of [light, dark]) {
    expect(observe).toHaveBeenCalledWith(tag, expect.objectContaining({ attributes: true }));
  }
  dark.content = light.content;
  changed();
  expect(plugins.background).toHaveBeenLastCalledWith({ color: light.content });
  expect(plugins.style).toHaveBeenLastCalledWith({ style: "LIGHT" });
});

test("the keyboard scrolls only focused inputs and textareas into view", async () => {
  await start();
  const show = plugins.keyboardListener.mock.calls.find(([name]) => name === "keyboardDidShow");
  const scrollIntoView = vi.fn();
  for (const tagName of ["INPUT", "TEXTAREA", "BUTTON"]) {
    Object.assign(document, { activeElement: { tagName, scrollIntoView } });
    show?.[1]();
  }
  expect(scrollIntoView).toHaveBeenCalledTimes(2);
});

test("the splash screen stays until the window loads", async () => {
  await start();
  expect(plugins.hide).not.toHaveBeenCalled();
  window.dispatchEvent(new Event("load"));
  expect(plugins.hide).toHaveBeenCalledOnce();
});

test("unsupported plugins do not interrupt startup on a loaded page", async () => {
  Object.assign(document, { readyState: "complete" });
  for (const call of [
    plugins.appListener,
    plugins.keyboardListener,
    plugins.background,
    plugins.style,
    plugins.hide,
  ]) {
    call.mockRejectedValueOnce(new Error("unsupported"));
  }
  await import("./bridge");
  expect(plugins.hide).toHaveBeenCalledOnce();
  expect(plugins.style).toHaveBeenCalledOnce();
});
