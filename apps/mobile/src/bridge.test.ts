import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const plugins = vi.hoisted(() => ({
  getInfo: vi.fn(),
  platform: vi.fn(() => "android"),
  close: vi.fn().mockResolvedValue(undefined),
  shareListener: vi.fn().mockResolvedValue({}),
  open: vi.fn().mockResolvedValue(undefined),
  appListener: vi.fn().mockResolvedValue({}),
  keyboardListener: vi.fn().mockResolvedValue({}),
  minimize: vi.fn().mockResolvedValue(undefined),
  background: vi.fn().mockResolvedValue(undefined),
  style: vi.fn().mockResolvedValue(undefined),
  hide: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@capacitor/browser", () => ({ Browser: { close: plugins.close, open: plugins.open } }));
vi.mock("@capacitor/app", () => ({
  App: {
    getInfo: plugins.getInfo,
    addListener: plugins.appListener,
    minimizeApp: plugins.minimize,
  },
}));
vi.mock("@capacitor/keyboard", () => ({ Keyboard: { addListener: plugins.keyboardListener } }));
vi.mock("@capacitor/splash-screen", () => ({ SplashScreen: { hide: plugins.hide } }));
vi.mock("@capacitor/status-bar", () => ({
  StatusBar: { setBackgroundColor: plugins.background },
}));
vi.mock("@capacitor/core", () => ({
  Capacitor: { getPlatform: plugins.platform, convertFileSrc: (uri: string) => "local/" + uri },
  SystemBars: { setStyle: plugins.style },
  SystemBarsStyle: { Dark: "DARK", Light: "LIGHT" },
}));

vi.mock("@capgo/capacitor-share-target", () => ({
  CapacitorShareTarget: { addListener: plugins.shareListener },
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
  vi.stubGlobal("location", { origin: "https://localhost", replace: vi.fn(), assign: vi.fn() });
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

test("the bridge reads the installed app id", async () => {
  plugins.getInfo.mockResolvedValue({ id: "example.app.test" });
  await import("./bridge");
  await expect(window.mediwiseNative.getAppId()).resolves.toBe("example.app.test");
});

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

async function openLink(url: string) {
  await import("./bridge");
  const listener = plugins.appListener.mock.calls.find(([name]) => name === "appUrlOpen");
  expect(listener).toBeDefined();
  await listener?.[1]({ url });
}

test.each(["success", "throw", "reject"])(
  "cold auth links replace the page after browser close (%s)",
  async (result) => {
    if (result === "throw")
      plugins.close.mockImplementationOnce(() => {
        throw new Error("unsupported");
      });
    if (result === "reject") plugins.close.mockRejectedValueOnce(new Error("unsupported"));
    await openLink("me.theyashgupta.mediwise.test://auth/callback#code=a");
    expect(plugins.close).toHaveBeenCalledBefore(vi.mocked(location.replace));
    expect(location.replace).toHaveBeenCalledWith("/auth/callback?code=a");
    expect(location.assign).not.toHaveBeenCalled();
  },
);

test("unknown links do nothing and report links add a history entry", async () => {
  await openLink("https://auth/callback");
  expect(location.assign).not.toHaveBeenCalled();
  const id = "9d15258a-3280-41a5-a024-010203040506";
  await openLink(`me.theyashgupta.mediwise.test://reports/${id}`);
  expect(location.assign).toHaveBeenCalledWith(`/reports/${id}`);
  expect(location.replace).not.toHaveBeenCalled();
  expect(plugins.close).not.toHaveBeenCalled();
});

async function share(files: { uri: string; name: string; mimeType: string }[]) {
  await import("./bridge");
  const listener = plugins.shareListener.mock.calls.find(([name]) => name === "shareReceived");
  expect(listener).toBeDefined();
  await listener?.[1]({ files, texts: ["text"] });
}

const pdf = { uri: "one", name: "sample.pdf", mimeType: "application/pdf" };

test("the upload page receives failed and readable files in order through the worker cache format", async () => {
  const worker = readFileSync(new URL("../../web/public/sw.js", import.meta.url), "utf8");
  const put = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue({ put }) });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockRejectedValueOnce(new Error("missing"))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockImplementation(async (url: string) => new Response(url)),
  );
  const photo = { uri: "two", name: "photo.png", mimeType: "image/png" };
  await share([pdf, photo, pdf, ...Array(21).fill(photo)]);
  expect(caches.open).toHaveBeenCalledWith(worker.match(/const shareCache = "([^"]+)"/)?.[1]);
  const [key, response] = put.mock.calls[0]!;
  expect(key).toBe(worker.match(/const shareKey = "([^"]+)"/)?.[1]);
  const form: FormData = await response.formData();
  const files = form.getAll("files") as File[];
  expect(files).toHaveLength(24);
  expect(files[0]).toMatchObject({ name: pdf.name, type: "application/octet-stream", size: 0 });
  expect(files[1]).toMatchObject({ name: photo.name, type: "application/octet-stream", size: 0 });
  expect(files[2]).toMatchObject({ name: pdf.name, type: pdf.mimeType });
  expect(await files[2]?.text()).toBe("local/one");
  expect(files[3]).toMatchObject({ name: photo.name, type: photo.mimeType });
  expect(put).toHaveBeenCalledBefore(vi.mocked(location.assign));
  expect(location.assign).toHaveBeenCalledWith("/reports/upload?shared=1");
});

test("generic binary shares leave the file type empty for upload detection", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("sample")));
  vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue({ put: vi.fn() }) });
  const append = vi.spyOn(FormData.prototype, "append");
  try {
    await share([{ ...pdf, mimeType: "application/octet-stream" }]);
    expect(append.mock.calls[0]?.[1]).toMatchObject({ name: pdf.name, type: "" });
  } finally {
    append.mockRestore();
  }
});

test("the upload page opens with a named type error when every file fails to read", async () => {
  const put = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("caches", { open: vi.fn().mockResolvedValue({ put }) });
  const response = new Response("already consumed");
  await response.text();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  await share([pdf]);
  expect(location.assign).toHaveBeenCalledWith("/reports/upload?shared=1");
  const form: FormData = await put.mock.calls[0]![1].formData();
  expect(form.get("files")).toMatchObject({
    name: pdf.name,
    type: "application/octet-stream",
    size: 0,
  });
});

test("text-only shares leave the cache and page alone", async () => {
  vi.stubGlobal("caches", { open: vi.fn() });
  await share([]);
  expect(caches.open).not.toHaveBeenCalled();
  expect(location.assign).not.toHaveBeenCalled();
});

test("the bridge identifies Android", async () => {
  await import("./bridge");
  expect(window.mediwiseNative.platform).toBe("android");
});

test("iOS updates the bar style without setting an Android background", async () => {
  plugins.platform.mockReturnValueOnce("ios");
  await start();
  expect(window.mediwiseNative.platform).toBe("ios");
  expect(plugins.style).toHaveBeenCalledWith({ style: "LIGHT" });
  expect(plugins.background).not.toHaveBeenCalled();
});
