import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

test("the generated route list matches the expected full paths", () => {
  const file = join(import.meta.dirname, "routeTree.gen.ts");
  const tree = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
  const routes = tree.statements
    .filter(ts.isInterfaceDeclaration)
    .find((node) => node.name.text === "FileRoutesByFullPath");
  if (!routes) throw new Error("Missing FileRoutesByFullPath");

  const paths = routes.members.map(({ name }) => {
    if (!name || !ts.isStringLiteral(name)) throw new Error("Expected a literal route path");
    return name.text;
  });
  expect(paths.sort()).toMatchInlineSnapshot(`
    [
      "/",
      "/admin",
      "/ask",
      "/auth/callback",
      "/compare",
      "/contact",
      "/credits",
      "/delete-account",
      "/dev/kitchen-sink",
      "/episodes/$episodeId",
      "/forgot-password",
      "/login",
      "/privacy",
      "/profiles",
      "/refunds",
      "/reports/",
      "/reports/$reportId",
      "/reports/$reportId/export",
      "/reports/$reportId/markers/$markerKey",
      "/reports/upload",
      "/reset-password",
      "/settings",
      "/share/$token",
      "/signup",
      "/terms",
      "/trends/",
      "/trends/$markerKey",
      "/year-review",
    ]
  `);
});

const root = import.meta.dirname;
const sourceEntries = [
  "app",
  "architecture.test.ts",
  "common",
  "components",
  "config",
  "layouts",
  "lib",
  "main.tsx",
  "modules",
  "routeTree.gen.ts",
  "routes",
  "styles",
  "test",
];

test("the source root contains only the known entries", () => {
  const check = (entries: string[]) => expect(entries.slice().sort()).toEqual(sourceEntries);
  check(readdirSync(root));
  const withFile = (path: string) => [...new Set([...sourceEntries, path.split("/")[1]!])];
  expect(() => check(withFile("src/services/y.tsx"))).toThrow();
  expect(() => check(withFile("src/lib/y.ts"))).not.toThrow();
});

const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"))
  .sort();
const read = (file: string) => readFileSync(join(root, file), "utf8");
const parse = (file: string, text: string) =>
  ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
const isTest = (file: string) => /\.test\.tsx?$/.test(file);
const layout =
  /^modules\/[a-z0-9-]+\/(?:(?:index|api|types|hooks\/use-[a-z0-9-]+|config\/[a-z0-9-]+)\.ts|(?:components\/[a-z0-9-]+|containers\/[a-z0-9-]+-container)\.tsx)$/;
function validLayout(file: string) {
  if (!isTest(file)) return layout.test(file);
  const name = file.replace(/\.test\.tsx?$/, "");
  return layout.test(name + ".ts") || layout.test(name + ".tsx");
}

function bindings(tree: ts.SourceFile) {
  const names = new Map<string, string>();
  for (const item of tree.statements) {
    if (!ts.isImportDeclaration(item) || !ts.isStringLiteral(item.moduleSpecifier)) continue;
    const clause = item.importClause;
    if (!clause || clause.isTypeOnly) continue;
    const source = item.moduleSpecifier.text;
    if (clause.name) names.set(clause.name.text, source + "#default");
    const imports = clause.namedBindings;
    if (imports && ts.isNamedImports(imports))
      for (const spec of imports.elements)
        if (!spec.isTypeOnly)
          names.set(spec.name.text, source + "#" + (spec.propertyName ?? spec.name).text);
  }
  return names;
}

function nodeCount(node: ts.Node): number {
  let count = 1;
  ts.forEachChild(node, (child) => {
    count += nodeCount(child);
  });
  return count;
}

function route(tree: ts.SourceFile) {
  const names = bindings(tree);
  const statements = tree.statements.filter((node) => !ts.isImportDeclaration(node));
  const statement = statements
    .filter(ts.isVariableStatement)
    .find((s) => s.declarationList.declarations.some((d) => d.name.getText() === "Route"));
  const declaration = statement?.declarationList.declarations.find(
    (d) => d.name.getText() === "Route",
  );
  const call = declaration?.initializer;
  const invalid = { thin: false, violations: nodeCount(tree), options: ["invalid route"] };
  if (!statement || !call || !ts.isCallExpression(call)) return invalid;
  const options = call.arguments[0];
  if (!options || !ts.isObjectLiteralExpression(options)) return invalid;
  const factory = call.expression;
  const router = "@tanstack/react-router#";
  const validFactory =
    !!(statement.declarationList.flags & ts.NodeFlags.Const) &&
    !!statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) &&
    call.arguments.length === 1 &&
    (tree.fileName === "routes/__root.tsx"
      ? names.get(factory.getText()) === router + "createRootRoute"
      : ts.isCallExpression(factory) &&
        names.get(factory.expression.getText()) === router + "createFileRoute" &&
        factory.arguments.length === 1 &&
        ts.isStringLiteral(factory.arguments[0]!));
  let violations = validFactory ? 0 : 1;
  for (const extra of statements) if (extra !== statement) violations += nodeCount(extra);
  for (const extra of statement.declarationList.declarations)
    if (extra !== declaration) violations += nodeCount(extra);
  const entries = options.properties.map((prop) => {
    if (!ts.isPropertyAssignment(prop) && !ts.isShorthandPropertyAssignment(prop)) {
      violations += nodeCount(prop);
      return prop.getText();
    }
    const value = ts.isPropertyAssignment(prop) ? prop.initializer : prop.name;
    const source = ts.isIdentifier(value) && names.get(value.text);
    if (!source || ts.isComputedPropertyName(prop.name)) violations += nodeCount(prop);
    return prop.name.getText() + "=" + (source || value.getText());
  });
  return { thin: violations === 0, violations, options: entries.sort() };
}

function routeIds(tree: ts.SourceFile) {
  const ids = tree.statements
    .filter(ts.isInterfaceDeclaration)
    .find((item) => item.name.text === "FileRoutesById");
  if (!ids) throw new Error("Missing FileRoutesById");
  return ids.members
    .map((member) =>
      member.name && (ts.isStringLiteral(member.name) || ts.isIdentifier(member.name))
        ? member.name.text
        : member.getText(),
    )
    .sort();
}

function uiHashes(paths: string[], source: (path: string) => string) {
  return Object.fromEntries(
    paths
      .filter((path) => path.startsWith("components/ui/"))
      .map((path) => [path, createHash("sha256").update(source(path)).digest("hex")]),
  );
}

function disabledRules(comment: string, file: string) {
  const directive = comment
    .slice(2)
    .replace(/\*\/$/, "")
    .split(/\s+--+\s*/)[0]!
    .trim();
  const disable = /^eslint-disable(?:-next-line|-line)?\b(.*)$/s.exec(directive);
  if (disable) {
    const names = disable[1]!
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean);
    if (!names.length) throw new Error(file + " must name each disabled ESLint rule");
    return names;
  }
  if (!/^eslint\s/.test(directive)) return [];
  return Array.from(directive.matchAll(/["']?([@\w/-]+)["']?\s*:/g), (match) => match[1]!);
}

function method(expression: ts.Expression) {
  while (ts.isParenthesizedExpression(expression) || ts.isNonNullExpression(expression))
    expression = expression.expression;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  if (
    ts.isElementAccessExpression(expression) &&
    ts.isStringLiteralLike(expression.argumentExpression)
  )
    return expression.argumentExpression.text;
  return ts.isIdentifier(expression) ? expression.text : "";
}

function inspect(tree: ts.SourceFile) {
  const file = tree.fileName;
  const api = /^modules\/[^/]+\/api\.ts$/.test(file);
  const imports = bindings(tree);
  const disables: string[] = [];
  const json: string[] = [];
  const aliases = new Map<string, string>();
  for (const [name, path] of imports) {
    const original = path.split("#").at(-1)!;
    if (["request", "useQuery", "useMutation"].includes(original)) aliases.set(name, original);
  }
  function target(expression: ts.Expression) {
    const name = method(expression);
    return ts.isIdentifier(expression) ? (aliases.get(name) ?? name) : name;
  }
  function response(expression: ts.Expression) {
    while (ts.isAwaitExpression(expression) || ts.isParenthesizedExpression(expression))
      expression = expression.expression;
    return (
      ts.isCallExpression(expression) && ["request", "json"].includes(target(expression.expression))
    );
  }
  let hosts = 0,
    tags = 0,
    responses = 0;
  function visit(node: ts.Node) {
    if (ts.isToken(node)) {
      const trivia = tree.text.slice(node.pos, node.getStart(tree));
      for (const match of trivia.matchAll(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g)) {
        const comment = match[0];
        disables.push(...disabledRules(comment, file));
        tags += comment.match(/@(public|internal|beta|alias|knipignore|knip)\b/g)?.length ?? 0;
      }
    }
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      ts.isIdentifier(node.tagName) &&
      /^[a-z]/.test(node.tagName.text)
    )
      hosts++;
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name)) {
      const name = target(node.initializer);
      if (["request", "useQuery", "useMutation"].includes(name)) aliases.set(node.name.text, name);
    }
    if (!file.startsWith("lib/")) {
      if (
        ts.isAsExpression(node) ||
        ts.isTypeAssertionExpression(node) ||
        ts.isNonNullExpression(node) ||
        ts.isSatisfiesExpression(node)
      ) {
        if (api || response(node.expression)) responses++;
      }
      if (api && ts.isFunctionLike(node) && !ts.isFunctionTypeNode(node) && node.type) responses++;
      if (
        ts.isVariableDeclaration(node) &&
        node.type &&
        node.initializer &&
        (api || response(node.initializer))
      )
        responses++;
      if (ts.isCallExpression(node) || ts.isExpressionWithTypeArguments(node)) {
        const name = target(node.expression);
        if (
          node.typeArguments?.length &&
          (name === "request" ||
            (file.includes("/hooks/") && ["useQuery", "useMutation"].includes(name)))
        )
          responses++;
        if (ts.isCallExpression(node)) {
          if (name === "json" && !ts.isIdentifier(node.expression)) {
            if (!api || node.typeArguments?.length) responses++;
            if (api) {
              const fn = ts.findAncestor(node, ts.isFunctionDeclaration);
              const body = fn?.body?.statements;
              const guarded =
                body?.at(-1) === node.parent &&
                body.at(-2)?.getText() === "if (!res.ok) throw new Error(`HTTP ${res.status}`);";
              json.push(guarded && fn?.name ? fn.name.text : "unchecked");
            }
          }
          const callback = node.arguments[0];
          if (
            name === "then" &&
            callback &&
            (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback)) &&
            callback.parameters[0]?.type
          )
            responses++;
        }
      }
    }
    for (const child of node.getChildren(tree)) visit(child);
  }
  visit(tree);
  return { hosts, disables, tags, responses, json };
}

function scan(paths: string[], source: (file: string) => string) {
  const hits: Record<string, string[]> = {
    WA1: [],
    WA2: [],
    WA3: [],
    WA4: [],
    WA6: [],
    WA7: [],
    WA9: [],
    json: [],
    tags: [],
    WL5: [],
  };
  const routes: Record<string, string[]> = {};
  for (const file of paths) {
    const add = (rule: string, count = 1) => hits[rule]!.push(file + "#" + count);
    if (file.startsWith("modules/") && file !== "modules/README.md" && !validLayout(file))
      add("WA1");
    if (!/\.tsx?$/.test(file) || file === "routeTree.gen.ts") continue;
    const testFile = isTest(file);
    if (
      testFile &&
      ![".ts", ".tsx"].some((ext) => paths.includes(file.replace(/\.test\.tsx?$/, ext)))
    )
      add("WA2");
    const text = source(file);
    const tree = parse(file, text);
    const { hosts, disables, tags, responses, json } = inspect(tree);
    const occurrences = new Map<string, number>();
    for (const rule of disables) {
      const n = (occurrences.get(rule) ?? 0) + 1;
      occurrences.set(rule, n);
      hits.WA6!.push(file + "#" + rule + (n > 1 ? "#" + n : ""));
    }
    if (tags) add("tags", tags);
    if (file === "app/router.test.tsx")
      for (const item of tree.statements)
        if (
          ts.isImportDeclaration(item) &&
          ts.isStringLiteral(item.moduleSpecifier) &&
          item.moduleSpecifier.text === "@/lib/supabase"
        )
          add("WL5");
    if (responses) add("WA9", responses);
    for (const fn of json) hits.json!.push(file + "#" + fn + "#1");
    if (testFile) continue;
    if (file.includes("/containers/")) {
      if (hosts > 8) add("WA3", hosts);
      const lines = text.split("\n").length - 1;
      if (lines > 200) add("WA4", lines);
    }
    if (file.startsWith("routes/")) {
      const info = route(tree);
      routes[file] = info.options;
      if (!info.thin) add("WA7", info.violations);
    }
  }
  return { hits, routes };
}
const current = scan(files, read);

test("route IDs and option bindings include pathless layouts", () => {
  expect(routeIds(parse("routeTree.gen.ts", read("routeTree.gen.ts")))).toMatchInlineSnapshot(`
   [
     "/_app",
     "/_app/",
     "/_app/admin",
     "/_app/ask",
     "/_app/compare",
     "/_app/credits",
     "/_app/dev/kitchen-sink",
     "/_app/episodes/$episodeId",
     "/_app/profiles",
     "/_app/reports/",
     "/_app/reports/$reportId",
     "/_app/reports/$reportId_/markers/$markerKey",
     "/_app/reports/upload",
     "/_app/settings",
     "/_app/trends/",
     "/_app/trends/$markerKey",
     "/_app/year-review",
     "/_auth",
     "/_auth/forgot-password",
     "/_auth/login",
     "/_auth/reset-password",
     "/_auth/signup",
     "/auth/callback",
     "/contact",
     "/delete-account",
     "/privacy",
     "/refunds",
     "/reports/$reportId/export",
     "/share/$token",
     "/terms",
     "__root__",
   ]
 `);
  expect(current.routes).toMatchInlineSnapshot(`
   {
     "routes/__root.tsx": [
       "component=@tanstack/react-router#Outlet",
     ],
     "routes/_app.tsx": [
       "beforeLoad=@/modules/auth#requireSession",
       "component=@/layouts/app-shell#AppShell",
     ],
     "routes/_app/admin.tsx": [
       "codeSplitGroupings=[["loader", "component", "notFoundComponent"]]",
       "component=@/modules/admin#AdminContainer",
       "loader=@/modules/admin#requireAdmin",
       "notFoundComponent=@/modules/admin#NotFoundState",
     ],
     "routes/_app/ask.tsx": [
       "component=@/modules/assistant#AskContainer",
       "validateSearch=@/modules/assistant#validateAskSearch",
     ],
     "routes/_app/compare.tsx": [
       "component=@/modules/trends#CompareContainer",
       "validateSearch=@/modules/trends#validateCompareSearch",
     ],
     "routes/_app/credits.tsx": [
       "component=@/modules/credits#CreditsContainer",
       "validateSearch=@/modules/credits#validateCreditsSearch",
     ],
     "routes/_app/dev/kitchen-sink.tsx": [
       "beforeLoad=@/modules/kitchen-sink#devOnly",
       "component=@/modules/kitchen-sink#KitchenSink",
     ],
     "routes/_app/episodes/$episodeId.tsx": [
       "component=@/modules/episodes#EpisodeContainer",
     ],
     "routes/_app/index.tsx": [
       "component=@/modules/dashboard#DashboardContainer",
     ],
     "routes/_app/profiles.tsx": [
       "component=@/modules/profiles#ProfilesContainer",
     ],
     "routes/_app/reports/$reportId.tsx": [
       "component=@/modules/reports#ReportContainer",
       "validateSearch=@/modules/reports#validateReportSearch",
     ],
     "routes/_app/reports/$reportId_/markers/$markerKey.tsx": [
       "component=@/modules/markers#MarkerContainer",
     ],
     "routes/_app/reports/index.tsx": [
       "component=@/modules/reports#ReportsContainer",
     ],
     "routes/_app/reports/upload.tsx": [
       "component=@/modules/reports#UploadReportContainer",
       "validateSearch=@/modules/reports#validateUploadSearch",
     ],
     "routes/_app/settings.tsx": [
       "component=@/modules/settings#SettingsContainer",
     ],
     "routes/_app/trends/$markerKey.tsx": [
       "component=@/modules/trends#TrendContainer",
     ],
     "routes/_app/trends/index.tsx": [
       "component=@/modules/trends#TrendsContainer",
       "validateSearch=@/modules/trends#validateTrendsSearch",
     ],
     "routes/_app/year-review.tsx": [
       "component=@/modules/year-review#YearReviewContainer",
       "validateSearch=@/modules/year-review#validateYearReviewSearch",
     ],
     "routes/_auth.tsx": [
       "component=@/layouts/auth-layout#AuthLayout",
     ],
     "routes/_auth/forgot-password.tsx": [
       "beforeLoad=@/modules/auth#redirectIfSession",
       "component=@/modules/auth#ForgotPasswordContainer",
     ],
     "routes/_auth/login.tsx": [
       "beforeLoad=@/modules/auth#redirectIfSession",
       "component=@/modules/auth#LoginContainer",
       "validateSearch=@/modules/auth#loginSearchSchema",
     ],
     "routes/_auth/reset-password.tsx": [
       "component=@/modules/auth#ResetPasswordContainer",
     ],
     "routes/_auth/signup.tsx": [
       "beforeLoad=@/modules/auth#redirectIfSession",
       "component=@/modules/auth#SignupContainer",
     ],
     "routes/auth/callback.tsx": [
       "beforeLoad=@/modules/auth#finishOAuth",
     ],
     "routes/contact.tsx": [
       "component=@/modules/payments#ContactContainer",
     ],
     "routes/delete-account.tsx": [
       "component=@/modules/payments#DeleteAccountContainer",
     ],
     "routes/privacy.tsx": [
       "component=@/modules/payments#PrivacyContainer",
     ],
     "routes/refunds.tsx": [
       "component=@/modules/payments#RefundsContainer",
     ],
     "routes/reports/$reportId.export.tsx": [
       "beforeLoad=@/modules/auth#requireSession",
       "component=@/modules/reports#ReportExportContainer",
     ],
     "routes/share/$token.tsx": [
       "component=@/modules/reports#SharedReportContainer",
     ],
     "routes/terms.tsx": [
       "component=@/modules/payments#TermsContainer",
     ],
   }
 `);
});
test("use the shadcn CLI and then update the UI file hashes", () => {
  expect(uiHashes(files, read), "Use the shadcn CLI and then update the hash")
    .toMatchInlineSnapshot(`
   {
     "components/ui/README.md": "f4866e44ffd59b40c49c5d20d3d54b0341a8e23c4af4d3ceb3260b60c6f7d84c",
     "components/ui/avatar.tsx": "53d3950f6ac2d1cf2340218631482d0c876c43a25757a416afc0c96c92b4555b",
     "components/ui/badge.tsx": "59953420d01d23d172b4e32583426db153ff09226e2d460d53526b9f25282801",
     "components/ui/button.tsx": "fc4b79a8fa98692c548128bef28a77d3dd56e35bf42ef0d8bcecf0071e01a9de",
     "components/ui/card.tsx": "28dec8d76e1cf48bf822bf533acc00a9b389d2de804a40b27a24b869e4845ed7",
     "components/ui/chart.tsx": "3903f6406cd3267d6ffb3502a43369c15f3c193a811f1a7ec77ce7c74ba9410f",
     "components/ui/checkbox.tsx": "951e27cd19d3128b67476e37c41393d0f28380a121e7ccefbcfd18d06714b9ba",
     "components/ui/dialog.tsx": "0e4ef815dee1fa5532461ff2a89aef1686b4830ddffcc5451bd06752f0b96d95",
     "components/ui/dropdown-menu.tsx": "a4a2d1d0ae87edcffd6c468e1736927ea53537be48e34e882b5c164118e29504",
     "components/ui/field.tsx": "7bd6164c6e4a819f122f7331242cf4c61c5f675e9480aadb3b32e3a3cd5ebdca",
     "components/ui/form.tsx": "9631b0cf991b09a48094b9a1c4c719725f392e890d06df5e9778c30fcef4bca9",
     "components/ui/label.tsx": "b823de7355666bd6a6a2cf88a6630e436d021b38fdbef5b749fac0921b86f44d",
     "components/ui/progress.tsx": "7ecd98f3777214497c4a0f43a439ef7e3d1a1e47b9e7adf00177e6b5f4c52e83",
     "components/ui/select.tsx": "b3b8fbe2d76d00ad87c9497d5313ab9b1651b07948d4345b92b6442284354f4e",
     "components/ui/separator.tsx": "b5b5460e5337c2d5f361c1512001615b2e5eacb38c7449a4418bb9ddb47c4bba",
     "components/ui/sheet.tsx": "e28e831fa1edf875a44461c2e655564fbe8d56ecca3660350cb3bc3dfbd08249",
     "components/ui/skeleton.tsx": "4c2af7fa9c645358a0fb188779deab6f0b981733b62befc25e18aaebea1350dc",
     "components/ui/sonner.tsx": "0c729f9f1ada0b0bedd9296710cc257dc43559fa6b8cc40f010d129e8ff85fdd",
     "components/ui/tabs.tsx": "578f99a61842566f7e812a2f9af16f9fb8f1b35692801d226e9f1d202e036df3",
     "components/ui/tooltip.tsx": "fc4380a53b7c847ff3d692c320f8d889eaaf3d6878dcba1da926ec4ab3a7c037",
   }
 `);
});
const legacy: Record<string, Record<string, string>> = {
  WA1: {},
  WA2: {
    "app/router-lang-param.test.tsx#1":
      "The language test needs its own module load with the URL set before router imports.",
    "architecture.test.ts#1":
      "The gate scans the whole source tree and has no single production counterpart.",
    "config/headers.test.ts#1":
      "The CSP test targets the static public/_headers file, which has no TypeScript counterpart.",
    "config/messages/counts.test.ts#1":
      "The count checks span both catalogs, so neither locale owns the test.",
    "config/messages/messages.test.ts#1":
      "Coverage depends on all message catalogs and their callers across the app.",
    "routes/auth/-callback.test.ts#1":
      "The leading dash keeps TanStack from registering the test as a route.",
  },
  WA3: {},
  WA4: {},
  WA6: {},
  WA7: {
    "routes/_app/admin.tsx#7":
      "TanStack requires inline arrays to split the loader and both components together.",
  },
  WA9: {
    "modules/auth/containers/signup-container.test.tsx#1":
      "The signup mock needs Response.json to return a 201 consent response.",
    "modules/me/containers/consent-gate-container.test.tsx#2":
      "Consent mocks need Response.json to simulate successful writes with status 201.",
    "modules/payments/containers/buy-credits-container.test.tsx#3":
      "The checkout tests use Response.json to simulate order responses without a payment server.",
    "routes/auth/-callback.test.ts#1":
      "The callback test uses Response.json to simulate the server reply during sign-in.",
    "common/utils/problem-error.ts#1":
      "Error responses need schema validation before callers can trust their bodies.",
    "modules/auth/hooks/use-auth.ts#2":
      "Supabase settings come from an external endpoint outside the typed Hono client.",
    "test/render-app.tsx#2":
      "The mock server needs Response.json to turn fixture data into fetch responses.",
  },
  json: {
    "modules/me/api.ts#getMe#1":
      "getMe must preserve its HTTP status error instead of parsing a problem body.",
    "modules/payments/api.ts#getOrder#1":
      "getOrder must preserve its HTTP status error instead of parsing a problem body.",
    "modules/payments/api.ts#getPacks#1":
      "getPacks must preserve its HTTP status error instead of parsing a problem body.",
  },
  WL5: {
    "app/router.test.tsx#1":
      "The router test needs direct session access to verify a public visit leaves the user signed out.",
  },
  tags: {
    "modules/reports/config/paginate.ts#1":
      "Knip misses the print view’s destructured dynamic import inside Promise.all.",
  },
};
test.each(Object.keys(current.hits))("%s has no new or stale entries", (rule) => {
  expect(current.hits[rule]!.slice().sort()).toEqual(Object.keys(legacy[rule]!).sort());
});

function deadcodeKeys(source: string) {
  const tree = parse("web-deadcode.mjs", source);
  const list = tree.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => statement.declarationList.declarations)
    .find((declaration) => declaration.name.getText() === "legacy")?.initializer;
  if (!list || !ts.isObjectLiteralExpression(list))
    throw new Error("Expected the web dead-code legacy list");
  return list.properties.map((property) => {
    if (!ts.isPropertyAssignment(property) || !ts.isStringLiteral(property.name))
      throw new Error("Expected literal web dead-code keys");
    return property.name.text;
  });
}

function checkPilot(lists: typeof legacy, script: string) {
  const keys = [
    ...Object.values(lists).flatMap((list) => Object.keys(list)),
    ...deadcodeKeys(script),
  ];
  const hits = keys.filter((key) =>
    /(^|\/)(modules\/year-review(\/|#|$)|routes\/.*\byear-review\.tsx?(#|$))/.test(key),
  );
  expect(hits, "Remove year-review violations before using it as the module to copy.").toEqual([]);
}

test("the module to copy is in no legacy list", () => {
  checkPilot(legacy, read("../../../scripts/web-deadcode.mjs"));
  const empty = "const legacy = {};";
  const entry = { "modules/year-review/api.ts#1": "Copied response." };
  for (const rule of Object.keys(legacy))
    expect(() => checkPilot({ [rule]: entry }, empty)).toThrow("year-review");
  expect(() =>
    checkPilot({ WA7: { "routes/_app/year-review.tsx#1": "Inline guard." } }, empty),
  ).toThrow("year-review");
  expect(() =>
    checkPilot(
      {},
      'const legacy = {"modules/year-review/api.ts#getYearReview":"Only used in tests."};',
    ),
  ).toThrow("year-review");
  checkPilot({ WA1: { "modules/year-review-extra/api.ts#1": "Different module." } }, empty);
});

const fixture = (file: string, code: string) => scan([file], () => code).hits;
test("module files and their tests follow the layer names", () => {
  for (const file of [
    "api.ts",
    "index.ts",
    "types.ts",
    "components/card.tsx",
    "containers/card-container.tsx",
    "hooks/use-card.ts",
    "hooks/use-card.test.tsx",
    "config/card.ts",
  ])
    expect(validLayout("modules/a/" + file)).toBe(true);
  for (const file of [
    "api/card.ts",
    "card.ts",
    "containers/card.tsx",
    "hooks/card.ts",
    "components/nested/card.tsx",
    "other.test.ts",
  ])
    expect(fixture("modules/a/" + file, "").WA1).toHaveLength(1);
  expect(fixture("modules/bad.ts", "").WA1).toHaveLength(1);
  const path = "modules/a/hooks/use-card.test.tsx";
  expect(fixture(path, "").WA2).toHaveLength(1);
  expect(scan([path, "modules/a/hooks/use-card.ts"], () => "").hits.WA2).toEqual([]);
});
test("containers count host elements once and count newlines like wc -l", () => {
  const container = (code: string) => fixture("modules/a/containers/a-container.tsx", code);
  const markup = "<div><Card/><Card.Body/>" + "<br/>".repeat(7);
  expect(container(markup + "</div>").WA3).toEqual([]);
  expect(container(markup + "<p/></div>").WA3).toHaveLength(1);
  expect(container("x\n".repeat(200)).WA4).toEqual([]);
  expect(container("x\n".repeat(201)).WA4).toHaveLength(1);
});
test("only comments count as lint directives or Knip tags", () => {
  const check = (code: string) => inspect(parse("x.ts", code));
  expect(check('const s="// eslint-disable"; const x="/** @public */";')).toMatchObject({
    disables: [],
    tags: 0,
  });
  expect(
    check(
      "// eslint-disable-next-line no-empty, no-alert -- reason\nfoo(); /* eslint no-alert: off */",
    ).disables,
  ).toEqual(["no-empty", "no-alert", "no-alert"]);
  for (const code of [
    "// eslint-disable-next-line",
    "/* eslint-disable */",
    "// eslint-disable-line -- reason",
    "/* eslint-disable -- reason */",
  ])
    expect(() => check(code)).toThrow("must name");
  const file = "common/hooks/use-theme.ts";
  expect(fixture(file, "// eslint-disable-next-line no-empty").WA6).toEqual([file + "#no-empty"]);
  expect(fixture(file, "// eslint-disable-next-line no-alert").WA6).toEqual([file + "#no-alert"]);
  for (const tag of ["public", "internal", "alias", "beta"])
    expect(check("/** @" + tag + " */\nexport function x(){}")).toMatchObject({ tags: 1 });
});
const guard =
  'import {createFileRoute} from "@tanstack/react-router"; import {requireSession as check, AppShell} from "@/modules/auth"; export const Route=createFileRoute("/_app")({beforeLoad:check,component:AppShell});';
test("a route has only its factory and imported options", () => {
  const check = (code: string) => route(parse("routes/_app.tsx", code));
  expect(check(guard).thin).toBe(true);
  const legacyRoute = guard.replace("component:AppShell", "component:()=> <AppShell/>");
  const routeTotals = (code: string) =>
    totals(
      scan(["routes/_app.tsx"], () => code),
      1,
    );
  for (const more of [
    legacyRoute.replace("<AppShell/>", "<div><AppShell/></div>"),
    legacyRoute + "function extra(){}",
    legacyRoute + "const schema=z.object({});",
  ]) {
    expect(check(more).violations).toBeGreaterThan(check(legacyRoute).violations);
    expect(() => ratchet(routeTotals(legacyRoute), routeTotals(more))).toThrow("WA7");
  }
  for (const code of [
    guard + "const a=1;",
    guard + "function extra(){}",
    guard + "const schema=z.object({});",
    guard.replace("component:AppShell", "component:()=> <AppShell/>"),
    guard.replace("component:AppShell", "component:Local"),
    guard.replace("export const", "export let"),
    guard.replace("createFileRoute(", "fake("),
  ])
    expect(check(code).thin).toBe(false);
  expect(check(guard.replace("beforeLoad:check,", "")).options).not.toEqual(check(guard).options);
  expect(check(guard.replace("requireSession", "allowGuest")).options).not.toEqual(
    check(guard).options,
  );
  expect(check(guard.replace("@/modules/auth", "@/modules/other")).options).not.toEqual(
    check(guard).options,
  );
  const ids = (path: string) =>
    routeIds(parse("tree.ts", `interface FileRoutesById { "${path}": Route }`));
  expect(ids("/_app/ask")).not.toEqual(ids("/ask"));
  expect(scan(["routes/_app/ask.tsx"], () => guard).routes).not.toEqual(
    scan(["routes/ask.tsx"], () => guard).routes,
  );
  const root =
    'import {createRootRoute,Outlet} from "@tanstack/react-router"; export const Route=createRootRoute({component:Outlet});';
  expect(route(parse("routes/__root.tsx", root)).thin).toBe(true);
  expect(check(root).thin).toBe(false);
});
test("UI pins detect edits, additions and deletions", () => {
  const path = "components/ui/card.tsx";
  const hashes = uiHashes([path], () => "a");
  expect(uiHashes([path, "other.ts"], () => "a")).toEqual(hashes);
  expect(uiHashes([path], () => "b")).not.toEqual(hashes);
  expect(uiHashes([], () => "a")).not.toEqual(hashes);
  expect(uiHashes([path, "components/ui/new.tsx"], () => "a")).not.toEqual(hashes);
});
test("module API functions must check the response through request", () => {
  const file = "modules/me/api.ts";
  const unchecked = "const res = await api.me.$get(); return res.json();";
  const checked = "const res = await api.me.$get(); return request(res);";
  const calls = (code: string) => fixture(file, code).json;
  expect(calls(unchecked)).toHaveLength(1);
  expect(calls(checked)).toEqual([]);
  expect(calls('return res["json"]();')).toHaveLength(1);
  expect(calls("return (res.json)();")).toHaveLength(1);
  const guard = "if (!res.ok) throw new Error(`HTTP ${res.status}`);";
  const guarded = (name: string) => `async function ${name}(){ ${guard} return res.json(); }`;
  for (const [path, name] of [
    ["me", "getMe"],
    ["payments", "getOrder"],
    ["payments", "getPacks"],
  ] as const) {
    const api = `modules/${path}/api.ts`;
    const listed = Object.keys(legacy.json!);
    expect(listed).toContain(fixture(api, guarded(name)).json![0]);
    expect(listed).not.toContain(fixture(api, guarded(name + "Extra")).json![0]);
    expect(listed).not.toContain(fixture(api, `async function ${name}(){ ${unchecked} }`).json![0]);
  }
});

test("API responses remain inferred", () => {
  const api = "modules/a/api.ts";
  for (const code of [
    "x as Report",
    "<Report>x",
    "res.json() as Report",
    "let body: Report = await res.json()",
    "res.json().then((body: Report)=>body)",
    "const get=request;get<Report>()",
    "res.json<Report>()",
    "request<Report>",
    "function load(): Report{return x}",
    "const load=():Report=>x",
    "const data:Report=await res.json()",
    "request<Report>(x)",
    'import {request as get} from "@/lib/api";get<Report>(x)',
  ])
    expect(fixture(api, code).WA9).toHaveLength(1);
  for (const code of [
    "request<T>(x)",
    "client.request<T>()",
    "(await request(x)) as X",
    "const get=request;get<X>()",
    "useQuery<X>({})",
    'import {useQuery as query} from "@tanstack/react-query";query<X>({})',
    "useMutation<X>({})",
    "request(x).then((body:X)=>body)",
    "res.json()",
    'res["json"]()',
    "(res.json)()",
  ]) {
    expect(fixture("modules/a/hooks/use-x.ts", code).WA9).toHaveLength(1);
    expect(fixture("lib/api.ts", code).WA9).toEqual([]);
  }
  expect(
    fixture(
      "modules/a/hooks/use-x.ts",
      "useQuery({}); useMutation({}); request(x).then(body=>body)",
    ).WA9,
  ).toEqual([]);
  expect(
    fixture(api, "function load(id:string){return request(api.get(id))} res.json()").WA9,
  ).toEqual([]);
});

function totals({ hits }: ReturnType<typeof scan>, baseline: number): Record<string, number> {
  return {
    ...Object.fromEntries(
      Object.entries(hits).map(([rule, entries]) => [
        rule,
        rule === "WA6"
          ? entries.length
          : entries.reduce((sum, key) => sum + Number(key.split("#").at(-1)), 0),
      ]),
    ),
    "comment-baseline": baseline,
  };
}
function ratchet(base: Record<string, number>, head: Record<string, number>) {
  const failures = Object.entries(head)
    .filter(([rule, n]) => n > base[rule]!)
    .map(([rule, n]) => `${rule}: HEAD ${n} > merge base ${base[rule]}`);
  if (failures.length) throw new Error(failures.join("\n"));
}

function baseline(text: string) {
  const { baseline } = JSON.parse(text) as { baseline: number };
  if (!Number.isInteger(baseline)) throw new Error("Expected an integer in comment-baseline.json");
  return baseline;
}

function baseTotals(ref = "origin/main") {
  const cwd = join(root, "..");
  let listing: string;
  try {
    const base = execFileSync("git", ["merge-base", "HEAD", ref], {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
    listing = execFileSync("git", ["ls-tree", "-rz", base, "--", "src", "comment-baseline.json"], {
      cwd,
      encoding: "utf8",
      stdio: "pipe",
    });
  } catch (cause) {
    throw new Error("Cannot read origin/main, run: git fetch origin main", { cause });
  }
  const files: string[] = [];
  const blobs = new Map<string, string>();
  for (const entry of listing.split("\0")) {
    if (!entry) continue;
    const tab = entry.indexOf("\t");
    const path = entry.slice(tab + 1);
    if (path.startsWith("src/")) files.push(path.slice(4));
    if (/\.tsx?$/.test(path) || path === "comment-baseline.json")
      blobs.set(path, entry.slice(0, tab).split(" ")[2]!);
  }
  const data = execFileSync("git", ["cat-file", "--batch"], {
    cwd,
    input: [...blobs.values()].join("\n") + "\n",
    maxBuffer: 64 * 1024 * 1024,
  });
  let offset = 0;
  for (const path of blobs.keys()) {
    const end = data.indexOf(10, offset);
    const size = Number(data.toString("ascii", offset, end).split(" ")[2]);
    if (!Number.isInteger(size)) throw new Error("Cannot read " + path);
    offset = end + 1;
    blobs.set(path, data.toString("utf8", offset, offset + size));
    offset += size + 1;
  }
  return totals(
    scan(files, (file) => blobs.get("src/" + file)!),
    baseline(blobs.get("comment-baseline.json")!),
  );
}

test("no gate total increases over the merge base with origin/main", () => {
  ratchet(
    baseTotals(),
    totals(current, baseline(readFileSync(join(root, "../comment-baseline.json"), "utf8"))),
  );
}, 30_000);

test("a higher comment baseline fails the ratchet", () => {
  expect(() => ratchet({ "comment-baseline": 1 }, { "comment-baseline": 2 })).toThrow(
    "comment-baseline: HEAD 2 > merge base 1",
  );
});

test("editing legacy entries cannot hide a new violation or tag", () => {
  const file = "modules/a/api.ts";
  const count = (code: string) =>
    totals(
      scan([file], () => code),
      1,
    );
  const clean = count("request(x)");
  expect(() => ratchet(clean, clean)).not.toThrow();
  const code = "request<Response>(x)";
  const edited = { "modules/a/api.ts#1": "The test fixture declares a response." };
  expect(fixture(file, code).WA9).toEqual(Object.keys(edited));
  expect(() => ratchet(clean, count(code))).toThrow("WA9: HEAD 1 > merge base 0");
  for (const tag of ["public", "internal", "beta", "alias"])
    expect(() => ratchet(clean, count("/** @" + tag + " */\nexport function x(){}"))).toThrow(
      "tags: HEAD 1",
    );
});
test("the router session check cannot acquire a second Supabase import", () => {
  const file = "app/router.test.tsx";
  const code = 'import { supabase } from "@/lib/supabase";';
  expect(fixture(file, code).WL5).toEqual(Object.keys(legacy.WL5!));
  expect(fixture(file, code + code).WL5).not.toEqual(Object.keys(legacy.WL5!));
});

const knipPins = {
  $schema: "https://unpkg.com/knip@5/schema.json",
  workspaces: {
    "apps/web": {
      entry: [
        "src/main.tsx!",
        "src/routes/**/*.tsx!",
        "src/**/*.test.{ts,tsx}",
        "src/test/setup.ts",
        "scripts/*.ts!",
        "vite.config.ts!",
        "eslint.config.test.js",
      ],
      project: ["src/**/*.{ts,tsx}!", "scripts/*.ts!", "!src/**/*.test.{ts,tsx}!", "!src/test/**!"],
      ignore: ["src/routeTree.gen.ts"],
      ignoreDependencies: ["tailwindcss", "tw-animate-css", "shadcn", "@mediwise/design-tokens"],
      vite: false,
      vitest: false,
    },
  },
  ignoreIssues: { "apps/web/src/components/ui/**": ["exports", "types"] },
};
function verifyKnip(config: { workspaces: Record<string, unknown>; [key: string]: unknown }) {
  const workspaces = { ...config.workspaces };
  delete workspaces["apps/api"];
  expect(
    { ...config, workspaces },
    "Review web Knip coverage and update the pins only after verifying the production fixtures.",
  ).toEqual(knipPins);
}
test("web Knip coverage cannot shrink through config edits", () => {
  verifyKnip(JSON.parse(read("../../../knip.json")));
  const { workspaces, ignoreIssues } = knipPins;
  const web = workspaces["apps/web"];
  for (const key of ["ignore", "entry", "project"] as const) {
    const changed = { ...web, [key]: [...web[key], "!src/modules/**"] };
    expect(() => verifyKnip({ ...knipPins, workspaces: { "apps/web": changed } })).toThrow();
  }
  expect(() =>
    verifyKnip({
      ...knipPins,
      ignoreIssues: { ...ignoreIssues, "apps/web/src/modules/**": ["exports"] },
    }),
  ).toThrow();
  expect(() => verifyKnip({ ...knipPins, ignore: ["apps/web/src/**"] })).toThrow();
  expect(() => verifyKnip({ ...knipPins, workspaces: { ...workspaces, extra: {} } })).toThrow();
  verifyKnip({ ...knipPins, workspaces: { ...workspaces, "apps/api": { ignore: ["src/**"] } } });
});

test("the sweep reports missing images on either side and changed pixels", () => {
  const dir = mkdtempSync(join(root, "../.sweep-"));
  const white = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4AWP4DwQACfsD/c8LaHIAAAAASUVORK5CYII=",
    "base64",
  );
  const cyan = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4AWNg+P//PwAF/wL+rH64XwAAAABJRU5ErkJggg==",
    "base64",
  );
  const run = () =>
    spawnSync(process.execPath, [join(root, "../../../scripts/sweep-diff.mjs"), dir], {
      encoding: "utf8",
    });
  try {
    writeFileSync(join(dir, "before-card.png"), white);
    writeFileSync(join(dir, "after-card.png"), white);
    expect(run().status).toBe(0);
    writeFileSync(join(dir, "before-only.png"), white);
    writeFileSync(join(dir, "after-new.png"), white);
    const missing = run();
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("after-only.png");
    expect(missing.stderr).toContain("before-new.png");
    writeFileSync(join(dir, "after-only.png"), white);
    writeFileSync(join(dir, "before-new.png"), white);
    writeFileSync(join(dir, "after-card.png"), cyan);
    const changed = run();
    expect(changed.status).toBe(1);
    expect(changed.stdout.trim()).toBe("before-card.png after-card.png");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
