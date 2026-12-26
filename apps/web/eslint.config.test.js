import { ESLint } from "eslint";
import { expect, test } from "vitest";

/** Loads the real ESLint config and its plugins, about 1.5 s alone and over 20 s on a loaded 8 GB Mac. */
test("a route that imports a module's internals fails import/no-restricted-paths", async () => {
  const eslint = new ESLint({ cwd: import.meta.dirname });
  const code =
    'import { YearReviewView } from "@/modules/year-review/components/year-review-view";\n\nexport const x = YearReviewView;\n';
  const [result] = await eslint.lintText(code, { filePath: "src/routes/x.tsx" });
  expect(result?.messages.map((m) => m.ruleId)).toContain("import/no-restricted-paths");
}, 30_000);

test.each([
  "@capacitor/core",
  "@capacitor-community/http",
  "@capgo/capacitor-share-target",
  "../../../mobile/src/bridge",
])(
  "web code cannot import %s",
  async (source) => {
    const eslint = new ESLint({ cwd: import.meta.dirname });
    const [result] = await eslint.lintText(`import "${source}";\n`, { filePath: "src/lib/x.ts" });
    expect(result?.messages).toContainEqual(
      expect.objectContaining({ ruleId: "no-restricted-imports", severity: 2 }),
    );
  },
  30_000,
);

test("ESLint skips native build output", async () => {
  const eslint = new ESLint({ cwd: import.meta.dirname });
  expect(await eslint.isPathIgnored("dist-native/assets/main.js")).toBe(true);
});

test.each([
  ["vi.setConfig({ testTimeout: 15000 });", false],
  ["Object.defineProperty(window, 'name', {});", false],
  ["vi.resetAllMocks();", true],
  ["other.setConfig({});", true],
  ["/** Second block. */\nvi.setConfig({});", true],
  ["function Card() { return <div />; }", true],
  ["const Card = () => <div />;", true],
  ["const label = 'Card';", true],
  ["function useCard() { return null; }", false],
  ["const open = useCallback(() => {}, []);", false],
])(
  "the comment rule checks JSDoc on %s",
  async (code, rejected) => {
    const eslint = new ESLint({ cwd: import.meta.dirname });
    const [result] = await eslint.lintText(`/** Explanation. */\n${code}`, {
      filePath: "src/lib/card.tsx",
    });
    expect(result.fatalErrorCount).toBe(0);
    expect(result.messages.some((message) => message.ruleId === "local/comments-jsdoc-only")).toBe(
      rejected,
    );
  },
  30_000,
);

const lint = new ESLint({ cwd: import.meta.dirname, allowInlineConfig: false });
async function violations(filePath, code) {
  const [result] = await lint.lintText(code + "\n", { filePath: "src/" + filePath });
  expect(result.fatalErrorCount).toBe(0);
  return result.messages
    .filter(
      (m) =>
        m.ruleId?.startsWith("no-restricted-") ||
        m.ruleId?.startsWith("web/") ||
        m.ruleId === "local/comments-jsdoc-only",
    )
    .map((m) => m.ruleId);
}
const component = "modules/a/components/view.tsx";
const google = "modules/auth/components/google-button.tsx";
const container = "modules/a/containers/page-container.tsx";
const sections = "modules/reports/components/report-sections.tsx";
const openSections = 'import { useOpenSections } from "../hooks/use-open-sections"';
const revealHash = 'import { useRevealHash } from "../hooks/use-reveal-hash"';
const clients = ["@supabase/supabase-js", "@supabase/auth-js", "hono/client"];
const wrapped = ["button", "input", "select", "textarea"];
const containerTest = "modules/a/containers/page-container.test.tsx";
const hook = "modules/a/hooks/use-data.ts";
const api = 'import { api as client } from "@/lib/api";';
const auth = 'import { supabase } from "@/lib/supabase";';
const authClient = 'import { AuthClient } from "@supabase/auth-js";';
const render = 'import { render as mount } from "@testing-library/react";';

test.each([
  component,
  google,
  containerTest,
  hook,
  "modules/a/api.ts",
  "modules/auth/api.ts",
  "modules/auth/hooks/use-auth.ts",
  "common/components/card.tsx",
  "app/router.ts",
  "app/router.test.tsx",
  "modules/auth/containers/login-container.test.tsx",
  "common/hooks/use-locale.ts",
  "lib/x.ts",
])(
  "control, cross-app and native bans compose in %s",
  async (file) => {
    for (const source of ["@/components/ui/input", "../../../mobile/src/bridge", "@capacitor/core"])
      expect(await violations(file, `import "${source}";`)).toContain("no-restricted-imports");
  },
  30000,
);

test.each([
  ...[container, containerTest, "modules/auth/containers/login-container.tsx"].flatMap((file) =>
    [
      'import { useQuery } from "@tanstack/react-query"',
      'import { getMe } from "../api"',
      'export { getMe } from ".././api.ts"',
      'await import("@/modules/a/api")',
      'await import("/src/modules/a/api.ts")',
      'await import("@tanstack/react-query")',
      "await import(`../api`)",
    ].map((code) => [file, code]),
  ),
  [component, 'import { useYearReview } from "../hooks/use-year-review"'],
  [component, 'import { useMe } from "@/modules/me"'],
  [component, 'import { useMe as read } from "../../me/index.ts"'],
  [component, 'import * as me from "@/modules/me"'],
  [component, 'await import("@/modules/me")'],
  [component, 'await import(".././hooks/use-data.ts")'],
  [component, 'export { useMe } from "@/modules/me"'],
  ["common/components/card.tsx", 'import { useMe } from "@/modules/me"'],
  ["modules/reports/components/other.tsx", openSections],
  ["modules/reports/components/other.tsx", revealHash],
  [sections, 'import { useOpenSections, useData } from "../hooks/use-open-sections"'],
  [sections, 'import { useRevealHash } from "../hooks/use-open-sections"'],
  [sections, 'import { useOpenSections } from "../hooks/use-reveal-hash"'],
  [sections, 'await import("../hooks/use-reveal-hash")'],
  [sections, 'import { useOpenSections } from "@/modules/reports"'],
  ...clients.flatMap((pkg) => [
    [hook, `import * as client from "${pkg}"`],
    ["modules/auth/api.ts", `import { type A, client } from "${pkg}"`],
    ["app/router.test.tsx", `await import("${pkg}")`],
    ["common/hooks/use-locale.ts", `export * from "${pkg}"`],
  ]),
  [hook, 'import { renderApp } from "@/test/render-app"'],
  [component, 'await import("../../../test/render-app")'],
  ...["layouts/nav.ts", "app/router.ts"].flatMap((file) => [
    [file, 'import { useMe } from "@/modules/me/hooks/use-me"'],
    [file, 'await import("../modules/reports/api.ts")'],
  ]),
  [component, 'import { Button } from "../../../components/ui/button"'],
  ...wrapped.map((control) => [container, `await import("../../../components/ui/${control}.tsx")`]),
  ["common/components/card.tsx", 'import "../../components/ui/input"'],
  ["modules/auth/containers/login-container.test.tsx", render],
  ["app/router.test.tsx", api],
  ["app/router.test.tsx", 'import { other } from "@/lib/supabase";'],
  [hook, api],
  [hook, api.replace("@/lib", "../../../lib")],
  [hook, auth.replace("@/lib", "../../../lib")],
  [hook, 'await import("@/lib/api")'],
  [hook, 'await import("../../../lib/supabase")'],
  [hook, 'import * as client from "../../../lib/api.ts"'],
  ["modules/a/api.ts", 'await import("../../lib/supabase")'],
  [hook, auth],
  [containerTest, api],
  [containerTest, auth],
  [containerTest, render],
  ["modules/a/api.ts", auth],
  ["app/router.ts", api],
  ["common/hooks/use-locale.ts", api],
  ["modules/auth/hooks/use-auth.ts", api],
  ["app/other.ts", auth],
  ["common/hooks/use-other.ts", auth],
  ...[
    component,
    "common/components/card.tsx",
    "common/components/controls/card.tsx",
    google,
  ].flatMap((file) =>
    [
      auth,
      'import type { api } from "@/lib/api";',
      'import "../api";',
      'import "@/modules/a/api";',
      'await import("../api")',
      'await import("@/modules/a/api")',
      'await import("@tanstack/react-query")',
      'await import("@/lib/api")',
      file === "common/components/card.tsx"
        ? 'import { request } from "../../lib/api";'
        : 'import { request } from "../../../lib/api";',
      'import "@tanstack/react-query";',
      "fetch(url);",
      "window.fetch(url);",
      "globalThis.fetch(url);",
    ].map((code) => [file, code]),
  ),
  ...[hook, component, google].flatMap((file) =>
    [
      "n.toLocaleString()",
      "d.toLocaleDateString()",
      "d.toLocaleTimeString()",
      "new Intl.NumberFormat()",
      "Intl.NumberFormat().format(n)",
      "Intl.DateTimeFormat(undefined)",
      "d.toLocaleDateString(void 0)",
      "d.toLocaleDateString((undefined))",
      "new Intl.DateTimeFormat(undefined)",
    ].map((code) => [file, code]),
  ),
  ...[hook, component].flatMap((file) =>
    [
      'const x = "#abc";',
      'const x="#abcd"',
      'const x="#12345678"',
      'const x="text-rose-50"',
      'const x="bg-sky-900"',
      'const x="border: 1px solid #123456";',
      "const x=`#fff ${size}`",
      'const x="hover:bg-red-500/20"',
      'const x="ring-offset-slate-950"',
      ...["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch"].map(
        (fn) => `const x="${fn}(0 0 0)"`,
      ),
      'Intl.NumberFormat("en")',
      'new Intl.DateTimeFormat(["hi"])',
      "d.toLocaleString(`en`)",
      "d.toLocaleTimeString(navigator.language)",
      "new Intl.ListFormat(navigator.languages)",
      "new Intl.DateTimeFormat(navigator.languages[0])",
      'n.toLocaleString(navigator.language ?? "en")',
      "d.toLocaleLowerCase()",
      "d.toLocaleUpperCase()",
      "d.toDateString()",
      "d.toTimeString()",
      "const F=Intl.NumberFormat",
      "const {DateTimeFormat:F}=Intl",
      "new XMLHttpRequest()",
    ].map((code) => [file, code]),
  ),
  [component, 'const x="#FBFAF7"'],
  [container, "fetch(url)"],
  [container, "window.XMLHttpRequest"],
  ["lib/x.ts", "new WebSocket(url)"],
  ["app/router.ts", "new window.EventSource(url)"],
  [hook, "navigator.sendBeacon(url)"],
  [hook, "const {sendBeacon}=navigator"],
  ["lib/rpc.ts", 'export { hc } from "hono/client"'],
  ["lib/api.ts", 'export * from "hono/client"'],
  ["lib/api.ts", 'import {hc as client} from "hono/client"; export {client}'],
  ["lib/api.ts", 'import {hc} from "hono/client"; const other=hc'],
  ["lib/supabase.ts", authClient + "export class X extends AuthClient {}"],
  ["lib/supabase.ts", authClient + "export default class extends AuthClient {}"],
  ["lib/supabase.ts", authClient + "export const X = class extends AuthClient {}"],
  ["lib/supabase.ts", authClient + "class X extends AuthClient { client = AuthClient }"],
  ["lib/x.ts", authClient + "class X extends AuthClient {}"],
  ["lib/x.ts", 'import {hc} from "hono/client"; hc()'],
  ...clients.map((pkg) => [hook, `import {x} from "${pkg}/utils"`]),
  [google, 'const x = "#000000";'],
  [component, 'const x = "#EA4335";'],
  [google, "<div style={{}} />"],
  [component, "<div style={{}} />"],
])(
  "%s rejects %s",
  async (file, code) => {
    expect((await violations(file, code)).length).toBeGreaterThan(0);
  },
  30000,
);

test.each([
  [container, 'import { useYearReview } from "../hooks/use-year-review"'],
  [container, 'import { useMe } from "@/modules/me"'],
  [hook, 'import { useQuery } from "@tanstack/react-query"'],
  [component, 'import { ConsentLabel } from "@/modules/me"'],
  [component, 'import { useT } from "@/common/hooks/use-locale"'],
  ["modules/reports/components/paged-export.tsx", 'await import("../config/paginate")'],
  [sections, openSections],
  [sections, revealHash],
  ...clients.flatMap((pkg) => [
    [hook, `import type { A } from "${pkg}"`],
    [component, `import { type A } from "${pkg}"`],
    ["lib/api.ts", `import * as client from "${pkg}"`],
  ]),
  [containerTest, 'import { renderApp } from "@/test/render-app"'],
  ["layouts/nav.ts", 'import { UserMenuContainer } from "@/modules/me"'],
  ["app/router.ts", 'import { UserMenuContainer } from "../modules/me/index.ts"'],
  ...wrapped.map((control) => [
    "common/components/controls/card.tsx",
    `import "../../../components/ui/${control}"`,
  ]),
  [hook, 'import type { api } from "@/lib/api";'],
  [hook, 'import { type api, request } from "@/lib/api";'],
  ["app/router.test.tsx", auth],
  ["modules/auth/containers/login-container.test.tsx", auth],
  ["lib/x.ts", api],
  [hook, 'import type {api} from "../../../lib/api"'],
  [hook, 'import {request} from "../../../lib/api"'],
  [hook, 'await import("../api")'],
  ["modules/a/api.ts", 'await import("../../lib/api")'],
  ["modules/auth/api.ts", 'await import("../../lib/supabase")'],
  [hook, "Intl.NumberFormat(locale).format(n)"],
  ["modules/a/api.ts", api],
  ...[
    "lib/x.ts",
    "app/router.ts",
    "common/hooks/use-locale.ts",
    "modules/auth/api.ts",
    "modules/auth/hooks/use-auth.ts",
  ].map((file) => [file, auth]),
  [component, "function show(fetch){fetch()}"],
  [component, "new Intl.Collator(); new Intl.NumberFormat(locale); d.toLocaleString(locale);"],
  [google, '<path fill="#EA4335" />'],
  [hook, 'const x = "#FBFAF7", y="#181715";'],
  [hook, 'const x="#default", y="java&#115;cript:", z="rose-2026"'],
  [component, 'const label="Lab (optional)"'],
  [hook, "new Intl.DateTimeFormat(tags[0]); n.toLocaleString(tag ?? getIntlTag())"],
  [component, 'const x="#abc-id #abcde #abcdef0 #123_ text-red-150"'],
  [hook, 'Intl.supportedValuesOf("currency"); Intl.getCanonicalLocales(["en"])'],
  [hook, "sendBeacon(url)"],
  [hook, 'export type {ClientResponse} from "hono/client"'],
  ["lib/api.ts", 'export type {ClientResponse} from "hono/client"'],
  [component, 'const x="bg-black/10 text-white text-primary"'],
  [hook, "fetch(url); x.localeCompare(y); x.toLocaleLowerCase(tag); new Intl.Segmenter(undefined)"],
  ["modules/a/api.ts", "new XMLHttpRequest()"],
  ["lib/api.ts", 'import {hc} from "hono/client"; type C=typeof hc; hc()'],
  ["lib/supabase.ts", authClient + "class BrowserAuthClient extends AuthClient {}"],
  ["lib/supabase.ts", authClient + "const X = class extends AuthClient {}"],
  ["lib/x.test.ts", 'import {AuthClient} from "@supabase/auth-js"; new AuthClient()'],
  ["components/ui/x.tsx", '<div style={{color:"#abc"}} />'],
  [containerTest, 'import { screen } from "@testing-library/react";'],
  ["modules/a/components/view.test.tsx", render],
  ["common/components/controls/card.tsx", 'import "@/components/ui/input";'],
])(
  "%s permits %s",
  async (file, code) => {
    expect(await violations(file, code)).toEqual([]);
  },
  30000,
);

test.each(["n.toLocaleString()", "s.toLocaleLowerCase()", "new Intl.DateTimeFormat()"])(
  "%s reports a missing locale once",
  async (code) => {
    expect(await violations(hook, code)).toEqual(["no-restricted-syntax"]);
  },
  30000,
);

test.each([
  ["// global state is shared", true],
  ["// eslint should allow this", true],
  ["// eslint-disable prose", true],
  ["// eslint-enable prose", true],
  ["// eslint-disable-line no-alert", false],
  ["/* eslint-disable no-alert */", false],
  ["/* eslint-enable no-alert */", false],
  ["/* global state is shared */", true],
  ["/* eslint should allow this */", true],
  ["/* global Widget:readonly, app */", false],
  ["/* eslint no-alert: off */", false],
  ["// eslint-disable-next-line no-alert", false],
  ["// @ts-expect-error reason", false],
])("checks pragma syntax in %s", async (code, rejected) => {
  expect((await violations(hook, code)).includes("local/comments-jsdoc-only")).toBe(rejected);
});
