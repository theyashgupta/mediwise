import type { Session } from "@supabase/supabase-js";
import { beforeEach, expect, test, vi } from "vitest";

const auth = vi.hoisted(() => ({
  session: null as Session | null,
  updates: [] as unknown[],
  pendingWrite: undefined as Promise<void> | undefined,
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: auth.session } }),
      updateUser: async (attributes: { data: { locale: string } }) => {
        auth.updates.push(attributes);
        if (attributes.data.locale === "hi") await auth.pendingWrite;
        if (auth.session) auth.session.user.user_metadata.locale = attributes.data.locale;
        return { data: {}, error: null };
      },
    },
  },
}));

const sessionWith = (metadata: Record<string, unknown>) =>
  ({ user: { user_metadata: metadata } }) as unknown as Session;

/**
 * Loads a fresh copy of the locale store over the given stored value, as a page load does.
 */
async function load(stored?: string) {
  const storage = new Map<string, string>(stored ? [["locale", stored]] : []);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  vi.stubGlobal("document", { documentElement: { lang: "en" } });
  vi.resetModules();
  return { store: await import("./use-locale"), storage };
}

beforeEach(() => {
  auth.session = null;
  auth.updates = [];
  auth.pendingWrite = undefined;
});

test("a new visitor gets English", async () => {
  const { store } = await load();
  expect(store.getLocale()).toBe("en");
  expect(store.getT().shell.nav.home).toBe("Home");
});

test("a switch to Hindi persists across a reload and sets the lang attribute", async () => {
  const { store, storage } = await load();
  await store.setLocale("hi");
  expect(document.documentElement.lang).toBe("hi");
  expect(store.getT().shell.nav.home).toBe("होम");

  const reloaded = await load(storage.get("locale"));
  await reloaded.store.initializeLocale();
  expect(reloaded.store.getLocale()).toBe("hi");
});

test("a stored value that is not a locale falls back to English", async () => {
  const { store } = await load("fr");
  await store.initializeLocale();
  expect(store.getLocale()).toBe("en");
});

test("a signed-in switch saves the locale to the account", async () => {
  auth.session = sessionWith({});
  const { store } = await load();
  await store.setLocale("hi");
  expect(auth.updates).toEqual([{ data: { locale: "hi" } }]);
});

test("at sign-in the account locale wins over the device", async () => {
  const { store } = await load("en");
  const ready = store.syncLocale(sessionWith({ locale: "hi" }));
  expect(store.getLocale()).toBe("en");
  await ready;
  expect(store.getLocale()).toBe("hi");
  expect(auth.updates).toEqual([]);
});

test("at sign-in an account without a locale takes the device choice", async () => {
  const { store } = await load("hi");
  await store.initializeLocale();
  await store.syncLocale(sessionWith({}));
  expect(store.getLocale()).toBe("hi");
  expect(auth.updates).toEqual([{ data: { locale: "hi" } }]);
});

test("a lang parameter from the landing becomes the device locale and leaves the URL", async () => {
  const { store, storage } = await load("en");
  const url = new URL("https://app.example.com/login?lang=hi&next=%2Freports");
  expect(store.adoptLangParam(url)).toBe(true);
  await store.initializeLocale();
  expect(url.search).toBe("?next=%2Freports");
  expect(store.getLocale()).toBe("hi");
  expect(storage.get("locale")).toBe("hi");
});

test("an unknown or missing lang parameter changes neither the locale nor the URL", async () => {
  const { store } = await load("hi");
  await store.initializeLocale();
  for (const href of ["https://app.example.com/login?lang=fr", "https://app.example.com/login"]) {
    const url = new URL(href);
    expect(store.adoptLangParam(url)).toBe(false);
    expect(url.href).toBe(href);
  }
  expect(store.getLocale()).toBe("hi");
});

test("boot waits for the stored Hindi catalog before publishing Hindi", async () => {
  const { store } = await load("hi");
  const ready = store.initializeLocale();
  expect(store.getT().shell.nav.home).toBe("Home");
  await ready;
  expect(store.getT().shell.nav.home).toBe("होम");
});

test("a switch persists immediately but publishes only the loaded catalog", async () => {
  const { store, storage } = await load("en");
  const ready = store.setLocale("hi");
  expect(storage.get("locale")).toBe("hi");
  expect(store.getT().shell.nav.home).toBe("Home");
  await ready;
  expect(store.getT().shell.nav.home).toBe("होम");
});

test("English supersedes a pending Hindi switch", async () => {
  auth.session = sessionWith({ locale: "en" });
  const { store, storage } = await load();
  await Promise.all([store.setLocale("hi"), store.setLocale("en")]);
  expect(store.getLocale()).toBe("en");
  expect(storage.get("locale")).toBe("en");
  expect(auth.updates).toEqual([]);
});

test("a failed catalog leaves English available and retains the stored preference", async () => {
  vi.doMock("@/config/messages/hi", () => {
    throw new Error("offline");
  });
  try {
    const { store, storage } = await load("hi");
    await store.initializeLocale();
    const { createElement } = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    function Home() {
      return store.useT().shell.nav.home;
    }
    expect(renderToStaticMarkup(createElement(Home))).toBe("Home");
    expect(document.documentElement.lang).toBe("en");
    expect(storage.get("locale")).toBe("hi");
  } finally {
    vi.doUnmock("@/config/messages/hi");
  }
});

test("the account saves Hindi while the catalog is still downloading", async () => {
  auth.session = sessionWith({ locale: "en" });
  const { store } = await load();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.doMock("@/config/messages/hi", async (importOriginal) => {
    await pending;
    return importOriginal();
  });
  const ready = store.setLocale("hi");
  try {
    await vi.waitFor(() => expect(auth.updates).toEqual([{ data: { locale: "hi" } }]));
    expect(store.getLocale()).toBe("en");
  } finally {
    release();
    await ready;
    vi.doUnmock("@/config/messages/hi");
  }
  expect(store.getLocale()).toBe("hi");
});

test("English wins even when the Hindi account write has already started", async () => {
  auth.session = sessionWith({ locale: "en" });
  const { store } = await load();
  let release!: () => void;
  auth.pendingWrite = new Promise<void>((resolve) => {
    release = resolve;
  });
  const hindi = store.setLocale("hi");
  await vi.waitFor(() => expect(auth.updates).toHaveLength(1));
  const english = store.setLocale("en");
  await new Promise((resolve) => setTimeout(resolve, 0));
  release();
  await Promise.all([hindi, english]);
  expect(auth.session.user.user_metadata.locale).toBe("en");
  expect(store.getLocale()).toBe("en");
});

test("sign-in retries Hindi when the stored catalog failed at boot", async () => {
  const { store } = await load("hi");
  const catalogs = await import("@/config/messages");
  const download = vi.spyOn(catalogs, "loadHindi").mockRejectedValueOnce(new Error("offline"));
  try {
    await store.initializeLocale();
    expect(store.getLocale()).toBe("en");
    await store.syncLocale(sessionWith({ locale: "hi" }));
    expect(store.getT().shell.nav.home).toBe("होम");
  } finally {
    download.mockRestore();
  }
});
