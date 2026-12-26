import local from "@mediwise/config/eslint-local/comments-jsdoc-only";
import base from "@mediwise/config/eslint";
import { dirname, resolve, relative, sep } from "node:path";
import { readdirSync } from "node:fs";
import { defineConfig } from "eslint/config";

const modules = readdirSync(new URL("./src/modules", import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const crossAppImports = {
  regex: "(^|/)(apps|\\.\\.)/(web|landing|api|cms|mobile)/src/",
  message: "Never import another app's source. Move the shared code to a package.",
};
const moduleIndexes = modules.map((name) => `./modules/${name}/index.ts`);

const controls = ["button", "input", "select", "textarea"].map((name) => ({
  name: `@/components/ui/${name}`,
  message: "Use the control layer in @/common/components/controls.",
}));
const apiValue = { name: "@/lib/api", importNames: ["api"], allowTypeImports: true };
const supabase = "@/lib/supabase";
const components = ["src/modules/*/components/**", "src/common/components/**"];
const controlLayer = "src/common/components/controls/**";
const ui = "src/components/ui/**";
const dataImports = ["@tanstack/react-query", "@/lib/api", supabase, "../api"];
const render = { name: "@testing-library/react", importNames: ["render"] };
const locale = [
  "CallExpression[callee.property.name=/^toLocale((Date|Time)?String|(Upper|Lower)Case)$/]",
  "CallExpression[callee.object.name='Intl'][callee.property.name=/^(NumberFormat|DateTimeFormat)$/]",
  "NewExpression[callee.object.name='Intl'][callee.property.name!='Collator']",
].map((selector) => ({
  selector:
    selector +
    ":matches([arguments.length=0],[arguments.0.operator='void'],[arguments.0.type='Identifier'][arguments.0.name='undefined']:not([callee.property.name='Segmenter']))",
  message: "Specify the locale.",
}));
const style = { selector: "JSXAttribute[name.name='style']", message: "Use Tailwind classes." };
const sourceRoot = resolve(import.meta.dirname, "src");
const clientPackages = ["@supabase/supabase-js", "@supabase/auth-js", "hono/client"];

function checkClient(context, file, node) {
  if (typeOnly(node)) return false;
  if (
    node.type !== "ImportDeclaration" ||
    !/^lib\/(?:api\.ts|supabase\.ts|.+\.test\.tsx?)$/.test(file)
  )
    return true;
  for (const spec of node.specifiers) {
    if (spec.importKind === "type") continue;
    for (const variable of context.sourceCode.getDeclaredVariables(spec)) {
      for (const ref of variable.references) {
        const id = ref.identifier;
        const parent = id.parent;
        if (
          !ref.isValueReference ||
          parent.type === "TSTypeQuery" ||
          parent.exportKind === "type" ||
          parent.parent?.exportKind === "type"
        )
          continue;
        if (
          (parent.type === "CallExpression" || parent.type === "NewExpression") &&
          parent.callee === id
        )
          continue;
        if (parent.superClass === id) {
          const declaration =
            parent.parent.type === "VariableDeclarator" ? parent.parent.parent : parent;
          if (
            declaration.parent.type !== "ExportNamedDeclaration" &&
            declaration.parent.type !== "ExportDefaultDeclaration"
          )
            continue;
        }
        context.report({
          node: id,
          message: "Call the client, construct it or extend it in a local class.",
        });
      }
    }
  }
  return false;
}

const colour =
  /(?<!&)#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})(?![\w-])|\b(?:rgba?|hsla?|hwb|(?:ok)?l(?:ab|ch))\(|\b(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-(?:50|[1-9]00|950)\b/i;

function member(node) {
  if (node?.type !== "MemberExpression") return;
  return node.computed ? node.property.value : node.property.name;
}

function blockedLocale(arg) {
  if (!arg) return false;
  if (["TSAsExpression", "TSNonNullExpression", "ChainExpression"].includes(arg.type))
    return blockedLocale(arg.expression);
  if (arg.type === "LogicalExpression") return blockedLocale(arg.left) || blockedLocale(arg.right);
  if (arg.type === "MemberExpression" && arg.computed && member(arg.object) === "languages")
    return blockedLocale(arg.object);
  return (
    ["Literal", "TemplateLiteral", "ArrayExpression"].includes(arg.type) ||
    (["language", "languages"].includes(member(arg)) &&
      (arg.object.name === "navigator" || member(arg.object) === "navigator"))
  );
}

const formatting = {
  meta: { schema: [] },
  create(context) {
    const google =
      context.filename === resolve(sourceRoot, "modules/auth/components/google-button.tsx");
    function checkColour(node) {
      const value = node.type === "TemplateElement" ? node.value.cooked : node.value;
      if (typeof value !== "string" || !colour.test(value)) return;
      if (context.filename.endsWith(".ts") && /^(#FBFAF7|#181715)$/.test(value)) return;
      if (google && node.type === "Literal" && /^#(EA4335|4285F4|FBBC05|34A853)$/.test(value))
        return;
      context.report({ node, message: "Use colour tokens." });
    }
    function checkLocale(node) {
      const name = member(node.callee);
      const intl = node.callee.object?.name === "Intl" || member(node.callee.object) === "Intl";
      if (intl && ["supportedValuesOf", "getCanonicalLocales"].includes(name)) return;
      if (!intl && !/^toLocale((Date|Time)?String|(Upper|Lower)Case)$/.test(name)) {
        if (name === "toDateString" || name === "toTimeString")
          context.report({ node, message: "Use a locale-aware date formatter." });
        return;
      }
      if (blockedLocale(node.arguments[0])) {
        context.report({ node, message: "Use the app locale." });
      }
    }
    return {
      Literal: checkColour,
      TemplateElement: checkColour,
      CallExpression: checkLocale,
      NewExpression: checkLocale,
      MemberExpression(node) {
        if (
          (node.object.name === "Intl" || member(node.object) === "Intl") &&
          node.parent.callee !== node &&
          node.parent.object !== node
        )
          context.report({ node, message: "Call Intl members directly." });
      },
      "VariableDeclarator[init.name='Intl'], AssignmentExpression[right.name='Intl']"(node) {
        context.report({ node, message: "Use Intl directly." });
      },
    };
  },
};

const sectionHooks = new Map([
  ["@/modules/reports/hooks/use-open-sections", "useOpenSections"],
  ["@/modules/reports/hooks/use-reveal-hash", "useRevealHash"],
]);

function typeOnly(node) {
  return (
    node.importKind === "type" ||
    node.exportKind === "type" ||
    (node.specifiers?.length > 0 &&
      node.specifiers.every((spec) => spec.importKind === "type" || spec.exportKind === "type"))
  );
}

const moduleIndex = /^@\/modules\/[^/]+(?:\/index)?$/;

function blockedHook(file, name, node) {
  if (!name.startsWith("@/modules/")) return false;
  if (/^@\/modules\/[^/]+\/hooks(?:\/|$)/.test(name)) {
    const allowed = sectionHooks.get(name);
    return !(
      file === "modules/reports/components/report-sections.tsx" &&
      allowed &&
      node.type === "ImportDeclaration" &&
      node.specifiers.length === 1 &&
      node.specifiers[0].type === "ImportSpecifier" &&
      node.specifiers[0].imported.name === allowed
    );
  }
  if (!node.specifiers) return moduleIndex.test(name);
  return node.specifiers.some((spec) => {
    if (spec.type === "ImportNamespaceSpecifier") return moduleIndex.test(name);
    const id = spec.imported ?? spec.local;
    return (id.name ?? id.value).startsWith("use");
  });
}

const dataLayer = {
  meta: {
    schema: [
      {
        type: "object",
        properties: {
          component: { type: "boolean" },
          controls: { type: "boolean" },
          api: { type: "boolean" },
          supabase: { type: "boolean" },
        },
      },
    ],
  },
  create(context) {
    const blocked = context.options[0];
    const file = relative(sourceRoot, context.filename).split(sep).join("/");
    const container = /^modules\/[^/]+\/containers\//.test(file);
    const productionModule = file.startsWith("modules/") && !/\.test\.tsx?$/.test(file);
    function check(node) {
      const dynamic = node.type === "ImportExpression";
      const source = node.source;
      const path =
        source?.type === "TemplateLiteral" && source.expressions.length === 0
          ? source.quasis[0].value.cooked
          : source?.value;
      if (typeof path !== "string") return;
      const specifier = path.split(/[?#]/, 1)[0].replace(/^\/src\//, "@/");
      const target = specifier.startsWith("@/")
        ? resolve(sourceRoot, specifier.slice(2))
        : specifier.startsWith(".")
          ? resolve(dirname(context.filename), specifier)
          : null;
      const name = target
        ? "@/" +
          relative(sourceRoot, target)
            .split(sep)
            .join("/")
            .replace(/\.[jt]sx?$/, "")
        : specifier;
      const moduleApi = /^@\/modules\/[^/]+\/api$/.test(name);
      if (
        (container && (moduleApi || name === "@tanstack/react-query" || path === "../api")) ||
        (blocked.component && blockedHook(file, name, node)) ||
        (clientPackages.some((pkg) => name === pkg || name.startsWith(pkg + "/")) &&
          checkClient(context, file, node)) ||
        (productionModule && /^@\/test(?:\/|$)/.test(name)) ||
        (/^(layouts|app)\//.test(file) &&
          name.startsWith("@/modules/") &&
          !moduleIndex.test(name)) ||
        (blocked.controls &&
          (dynamic || name !== path) &&
          controls.some((control) => control.name === name))
      ) {
        context.report({ node, message: "This layer cannot import " + name + "." });
        return;
      }
      if (!dynamic && name === path && !(blocked.component && name.startsWith("@/modules/")))
        return;
      const usesApi =
        dynamic ||
        node.type === "ExportAllDeclaration" ||
        node.specifiers?.some(
          (spec) =>
            spec.importKind !== "type" &&
            spec.exportKind !== "type" &&
            (spec.type === "ImportNamespaceSpecifier" ||
              (spec.imported ?? spec.local)?.name === "api"),
        );
      if (
        (blocked.component &&
          (dataImports.includes(path) || dataImports.includes(name) || moduleApi)) ||
        (blocked.supabase && name === supabase) ||
        (blocked.api &&
          name === apiValue.name &&
          node.importKind !== "type" &&
          node.exportKind !== "type" &&
          usesApi)
      )
        context.report({ node, message: "This layer cannot import " + name + "." });
    }
    return {
      "MemberExpression[property.name='sendBeacon'], MemberExpression[property.value='sendBeacon'], ObjectPattern > Property[key.name='sendBeacon'], ObjectPattern > Property[key.value='sendBeacon']"(
        node,
      ) {
        context.report({ node, message: "Do not use sendBeacon." });
      },
      ImportDeclaration: check,
      ExportNamedDeclaration: check,
      ExportAllDeclaration: check,
      ImportExpression: check,
    };
  },
};

function imports(files, paths, includeControls = true, allowOverlay = false) {
  return {
    files,
    rules: {
      "web/data-layer": [
        "error",
        {
          component: paths === dataImports,
          controls: includeControls,
          api: paths.includes(apiValue),
          supabase: paths.includes(supabase) || paths.some((path) => path.name === supabase),
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          paths: [...(includeControls ? controls : []), ...paths],
          patterns: [
            crossAppImports,
            {
              regex: "(^|/)ui/chart([.][jt]sx?)?$",
              importNames: ["ChartTooltipContent"],
              message: "Format tooltip values with getIntlTag().",
            },
            ...(allowOverlay
              ? []
              : [
                  {
                    regex: "(^|/)ui/(dialog|sheet)([.][jt]sx?)?$",
                    importNames: ["DialogContent", "SheetContent"],
                    message: "Use @/common/components/controls/overlay-content.",
                  },
                ]),
            { group: ["@capacitor/*", "@capacitor-community/*", "@capgo/*"] },
          ],
        },
      ],
    },
  };
}

export default defineConfig(
  base,
  { plugins: { web: { rules: { "data-layer": dataLayer, formatting } } } },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**", "src/routeTree.gen.ts"],
    plugins: { local },
    rules: {
      "local/comments-jsdoc-only": [
        "error",
        {
          noComponents: true,
          allowCalls: ["vi.setConfig", "Object.defineProperty"],
          allowConstants: ["supabase"],
        },
      ],
    },
  },
  { ignores: ["dist-native/**"] },
  {
    rules: {
      "import/no-restricted-paths": [
        "error",
        {
          basePath: import.meta.dirname,
          zones: [
            ...modules.map((name) => ({
              target: `./src/modules/${name}`,
              from: "./src/modules",
              except: [
                `./${name}`,
                ...modules.filter((other) => other !== name).map((other) => `./${other}/index.ts`),
              ],
              message: "Import another module only through its index.ts.",
            })),
            {
              target: "./src/modules",
              from: ["./src/routes", "./src/layouts", "./src/app"],
              message: "Modules may not import routes, layouts or app.",
            },
            {
              target: "./src/routes",
              from: "./src",
              except: ["./layouts", ...moduleIndexes],
              message: "Routes import only a module's index.ts or a layout.",
            },
            {
              target: ["./src/common", "./src/components", "./src/lib", "./src/config"],
              from: ["./src/modules", "./src/routes", "./src/layouts", "./src/app"],
              message: "Shared code may not import modules, routes, layouts or app.",
            },
          ],
        },
      ],
    },
  },
  imports(["src/**/*.{ts,tsx}"], [apiValue, supabase]),
  imports([ui], [apiValue, supabase], false),
  imports(["src/modules/*/api.ts"], [supabase]),
  imports(
    ["src/modules/auth/**", "src/app/router.ts", "src/common/hooks/use-locale.ts"],
    [apiValue],
  ),
  imports(["src/lib/**", "src/modules/auth/api.ts"], []),
  imports(
    ["src/app/router.test.tsx"],
    [apiValue, { name: supabase, allowImportNames: ["supabase"] }],
  ),
  imports(components, dataImports),
  imports([controlLayer], dataImports, false),
  imports(["src/common/components/controls/overlay-content{,.test}.tsx"], dataImports, false, true),
  imports(["src/modules/*/containers/*.test.{ts,tsx}"], [apiValue, supabase, render]),
  imports(["src/modules/auth/containers/*.test.{ts,tsx}"], [apiValue, render]),
  ...[
    [["src/**/*.{ts,tsx}"], []],
    [["src/**/hooks/**"], ["XMLHttpRequest"]],
    [
      [...components, "src/components/**", "src/modules/*/containers/**"],
      ["XMLHttpRequest", "fetch"],
    ],
  ].map(([files, extra]) => ({
    files,
    rules: {
      "no-restricted-globals": [
        "error",
        {
          globals: ["WebSocket", "EventSource", ...extra],
          checkGlobalObject: true,
          globalObjects: ["window", "self"],
        },
      ],
    },
  })),
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [ui],
    rules: { "web/formatting": "error", "no-restricted-syntax": ["error", ...locale] },
  },
  {
    files: ["src/**/*.tsx"],
    ignores: [ui],
    rules: { "no-restricted-syntax": ["error", ...locale, style] },
  },
);
