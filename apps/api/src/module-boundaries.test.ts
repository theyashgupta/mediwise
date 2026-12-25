import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";
import { z } from "zod";

const root = import.meta.dirname;
const paths = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.endsWith(".test.ts"))
  .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"))
  .sort();
const layout =
  /^modules\/([a-z0-9-]+)\/(index|[a-z0-9-]+\.(routes|service|repo|schemas)|\1\.[a-z0-9-]+)\.ts$/;
const invalidFiles = (files: string[]) =>
  files.filter((f) => f.startsWith("modules/") && !layout.test(f));

test("A1 module files follow the module layout", () => {
  const legacy: Record<string, string> = {};
  expect(current.A1).toEqual(Object.keys(legacy));
  const bad = ["modules/a/foo.ts", "modules/a/b.helper.ts", "modules/a/parts/a.repo.ts"];
  expect(invalidFiles([...bad, "modules/a/a.helper.ts", "modules/a/b.repo.ts"])).toEqual(bad);
});

function fileCache<T>() {
  const entries = new Map<string, { text: string; value: T }>();
  return (path: string, text: string, compute: () => T) => {
    const cached = entries.get(path);
    if (cached?.text === text) return cached.value;
    const value = compute();
    entries.set(path, { text, value });
    return value;
  };
}

const cachedSource = fileCache<ts.SourceFile>();
const cachedInspection = fileCache<ReturnType<typeof inspect>>();

function repoExports(files: Map<string, string>) {
  const options = { module: ts.ModuleKind.NodeNext, noLib: true, types: [] };
  const host = ts.createCompilerHost(options);
  host.getCurrentDirectory = () => "/";
  host.directoryExists = () => true;
  host.fileExists = (path) => files.has(path);
  host.getSourceFile = (path, language) => {
    const text = files.get(path);
    if (text === undefined) return;
    return cachedSource(path, text, () => {
      const file = ts.createSourceFile(path, text, language, true);
      const runtime = file.statements.filter((s) => !ts.isExportDeclaration(s) || !s.isTypeOnly);
      if (runtime.length === file.statements.length) return file;
      return ts.createSourceFile(
        path,
        runtime.map((s) => s.getFullText()).join(""),
        language,
        true,
      );
    });
  };
  const program = ts.createProgram([...files.keys()], options, host);
  const checker = program.getTypeChecker();

  function fromRepo(symbol: ts.Symbol | undefined, seen = new Set<ts.Symbol>()): boolean {
    if (!symbol || seen.has(symbol)) return false;
    if (symbol.declarations?.some(ts.isTypeOnlyImportOrExportDeclaration)) return false;
    seen.add(symbol);
    if (symbol.flags & ts.SymbolFlags.Alias)
      return fromRepo(checker.getImmediateAliasedSymbol(symbol), seen);
    const value = symbol.valueDeclaration;
    if (value?.getSourceFile().fileName.endsWith(".repo.ts")) return true;
    if (!value || !ts.isVariableDeclaration(value) || !value.initializer) return false;
    return fromRepo(checker.getSymbolAtLocation(value.initializer), seen);
  }

  const hits: string[] = [];
  for (const file of program.getSourceFiles()) {
    const name = /^\/modules\/([^/]+)\/index\.ts$/.exec(file.fileName)?.[1];
    const module = name && checker.getSymbolAtLocation(file);
    if (!module) continue;
    for (const item of checker.getExportsOfModule(module)) {
      if (fromRepo(item)) hits.push(`${name}#${item.name}`);
    }
  }
  return hits.sort();
}

test("A2 module indexes keep repo values private", () => {
  const legacy: Record<string, string> = {};
  expect(current.A2).toEqual(Object.keys(legacy).sort());
  const index = `
    export * from "./a.repo.js";
    export {viaService} from "./a.service.js";
    export type {read as Read, Row} from "./a.repo.js";
    import {read as local} from "./a.repo.js";
    export {local};
    import * as repo from "./a.repo.js";
    export const alias = repo.read;
  `;
  const fixture = new Map([
    ["/modules/a/a.repo.ts", "export const read = () => 1; export interface Row {}"],
    ["/modules/a/a.service.ts", 'export {read as viaService} from "./a.repo.js";'],
    ["/modules/a/index.ts", index],
    ["/modules/b/index.ts", 'export type * from "../a/a.repo.js";'],
  ]);
  expect(repoExports(fixture)).toEqual(["a#alias", "a#local", "a#read", "a#viaService"]);
});

function zeroCheck(side: ts.Expression, other: ts.Expression) {
  if (!ts.isNumericLiteral(other) || other.text !== "0") return false;
  return ts.isPropertyAccessExpression(side) && ["length", "count"].includes(side.name.text);
}

function unwrap(expression: ts.Expression) {
  while (ts.isParenthesizedExpression(expression)) expression = expression.expression;
  return expression;
}

function lengthAccess(expression: ts.Expression) {
  if (!ts.isPropertyAccessExpression(expression) || expression.name.text !== "length") return false;
  while (ts.isPropertyAccessExpression(expression)) expression = expression.expression;
  return ts.isIdentifier(expression);
}

function simpleGuard(condition: ts.Expression) {
  if (
    ts.isPrefixUnaryExpression(condition) &&
    condition.operator === ts.SyntaxKind.ExclamationToken
  ) {
    const operand = unwrap(condition.operand);
    return ts.isIdentifier(operand) || lengthAccess(operand);
  }
  if (ts.isAwaitExpression(condition)) {
    const call = unwrap(condition.expression);
    return (
      ts.isCallExpression(call) &&
      !call.questionDotToken &&
      ts.isIdentifier(call.expression) &&
      call.expression.text === "isAccountDeleted"
    );
  }
  if (ts.isBinaryExpression(condition)) {
    const operator = condition.operatorToken.kind;
    return (
      (operator === ts.SyntaxKind.EqualsEqualsEqualsToken ||
        operator === ts.SyntaxKind.GreaterThanToken) &&
      lengthAccess(condition.left) &&
      zeroCheck(condition.left, condition.right)
    );
  }
  return lengthAccess(condition);
}

function sdkValue(node: ts.Statement) {
  if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) return false;
  const clause = node.importClause;
  if (node.moduleSpecifier.text !== "@anthropic-ai/sdk" || clause?.isTypeOnly) return false;
  const names = clause?.namedBindings;
  if (!names || clause?.name || ts.isNamespaceImport(names)) return true;
  return names.elements.some((n) => !n.isTypeOnly);
}

const operators = new Set(["===", "!==", "==", "!=", "<", ">", "<=", ">="]);

const routeMethods = new Set(["map", "filter", "reduce", "forEach", "some", "every", "find"]);

function inspect(file: string, text: string) {
  const { importedFiles } = ts.preProcessFile(text);
  const imports = importedFiles.map(({ fileName: n }) =>
    n.startsWith(".") ? posix.join(posix.dirname(file), n) : n,
  );
  const repo = file.endsWith(".repo.ts");
  const job = !repo && file.startsWith("jobs/");
  const database = imports.filter((p) => job && /^(drizzle-orm|db)(\/|$)/.test(p));
  const supabase = imports.filter((p) => !file.startsWith("lib/") && p === "lib/supabase.js");
  let environment = imports.filter((path) => /^(node:)?process$/.test(path)).length;
  let comparisons = 0;
  let decisions = 0;
  const route = file.endsWith(".routes.ts");
  const fragments = file === "db/fragments.ts";
  const watch = fragments || (file.startsWith("modules/") && (repo || route));
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest);
  const local = /^modules\/([^/]+)\/(?:[^/]+\.service|\1\.(?!routes\.|schemas\.)[\w-]+)\.ts$/.test(
    file,
  );
  const kinds: string[] = [];
  if (!repo) {
    if (imports.some((p) => /^drizzle-orm(\/|$)/.test(p))) kinds.push("drizzle");
    if (imports.includes("db/client.js")) kinds.push("client");
    const external = (p: string) =>
      job ? !p.startsWith("jobs/") : !local || posix.dirname(p) !== posix.dirname(file);
    if (imports.some((p) => p.endsWith(".repo.js") && external(p))) kinds.push("repo");
    if (tree.statements.some(sdkValue)) kinds.push("sdk");
  }
  const directives: string[] = [];
  const disable = /\/[/*]\s*eslint-disable(?:-next-line|-line)?\b([^\n*]*)/g;
  function comparison(node: ts.Node) {
    return (
      (repo || fragments) &&
      ts.isBinaryExpression(node) &&
      operators.has(node.operatorToken.getText(tree)) &&
      !zeroCheck(node.left, node.right) &&
      !zeroCheck(node.right, node.left)
    );
  }
  function hasComparison(node: ts.Node): boolean {
    return comparison(node) || (!ts.isFunctionLike(node) && !!ts.forEachChild(node, hasComparison));
  }
  let checker: ts.TypeChecker | undefined;
  function parameterCall(condition: ts.Expression): boolean {
    if (
      ts.isPrefixUnaryExpression(condition) &&
      condition.operator === ts.SyntaxKind.ExclamationToken
    ) {
      condition = unwrap(condition.operand);
    }
    if (!ts.isCallExpression(condition) || !ts.isIdentifier(condition.expression)) return false;
    if (!checker) {
      const options = { noLib: true, noResolve: true, types: [] };
      const host = ts.createCompilerHost(options);
      host.getSourceFile = () => tree;
      checker = ts.createProgram([file], options, host).getTypeChecker();
    }
    const declaration = checker.getSymbolAtLocation(condition.expression)?.valueDeclaration;
    return !!declaration && ts.isParameter(declaration);
  }
  function decisionCount(node: ts.Node) {
    if (ts.isIfStatement(node) || ts.isConditionalExpression(node)) {
      const condition = unwrap(ts.isIfStatement(node) ? node.expression : node.condition);
      return simpleGuard(condition) || hasComparison(condition) || parameterCall(condition) ? 0 : 1;
    }
    if (ts.isExpressionStatement(node)) {
      const expression = unwrap(node.expression);
      if (
        ts.isBinaryExpression(expression) &&
        (expression.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
          expression.operatorToken.kind === ts.SyntaxKind.BarBarToken)
      )
        return 1;
    }
    if (ts.isSwitchStatement(node)) return hasComparison(node.expression) ? 0 : 1;
    if (route && ts.isIterationStatement(node, false)) return 1;
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      if (["includes", "has", "having"].includes(method) || (route && routeMethods.has(method)))
        return 1;
    }
    if (
      ts.isTaggedTemplateExpression(node) &&
      ts.isIdentifier(node.tag) &&
      node.tag.text === "sql"
    ) {
      const template = node.template;
      const sql = ts.isTemplateExpression(template)
        ? [template.head.text, ...template.templateSpans.map((span) => span.literal.text)].join(
            " ? ",
          )
        : template.text;
      return sql.match(/\bcase\b[^;]*?\bwhen\b/gi)?.length ?? 0;
    }
    return 0;
  }
  function visit(node: ts.Node) {
    if (ts.isToken(node)) {
      const trivia = text.slice(node.pos, node.getStart(tree));
      for (const [, config] of trivia.matchAll(/\/\*\s*eslint\s+([\s\S]*?)\*\//g))
        for (const [, rule] of config!.matchAll(/["']?([@\w/-]+)["']?\s*:/g))
          directives.push(file + "#" + rule);
      for (const [, rules] of trivia.matchAll(disable)) {
        const names = rules!.split("--")[0]!.trim() || "*";
        for (const rule of names.split(/,\s*/)) directives.push(file + "#" + rule);
      }
    }
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const key = ts.isPropertyAccessExpression(node)
        ? node.name.text
        : ts.isStringLiteralLike(node.argumentExpression) && node.argumentExpression.text;
      if (node.expression.getText(tree) === "process" && key === "env") environment++;
    }
    if (comparison(node)) comparisons++;
    if (watch) decisions += decisionCount(node);
    for (const child of node.getChildren(tree)) visit(child);
  }
  visit(tree);
  if (file === "config/env.ts") environment = 0;
  return { file, kinds, database, supabase, environment, directives, comparisons, decisions };
}

function scan(files: string[], read: (file: string) => string) {
  const sources = new Map<string, string>();
  for (const file of files) if (file.endsWith(".ts")) sources.set("/" + file, read(file));
  const hits = [...sources].map(([path, text]) =>
    cachedInspection(path, text, () => inspect(path.slice(1), text)),
  );
  return {
    A1: invalidFiles(files),
    A2: repoExports(sources),
    A3: hits.flatMap((h) => h.database.map((path) => h.file + "#" + path)),
    A4: hits.flatMap((h) => h.supabase.map(() => h.file)),
    A8: hits.flatMap((h) => h.directives),
    hits,
  };
}
const current = scan(paths, (file) => readFileSync(join(root, file), "utf8"));
function counts(key: "environment" | "comparisons" | "decisions", hits = current.hits) {
  return hits
    .filter((h) => h[key])
    .map((h) => h.file + "#" + h[key])
    .sort();
}

const pinned = {
  drizzle: {
    "db/claim-dev-data.ts": "Counts and matches development rows.",
    "db/client.ts": "Creates the Drizzle client.",
    "db/deleted-accounts.ts": "Queries account deletion records.",
    "db/encrypted-columns.ts": "Builds SQL for encrypted column scans.",
    "db/fragments.ts": "Defines shared query fragments.",
    "db/reread-reports.ts": "Filters reports by status and ID.",
    "db/schema.ts": "Defines tables and SQL defaults.",
    "db/user-keys.ts": "Filters stored encryption keys.",
    "eval/eval-findings.ts": "Selects reports for findings evaluation.",
  },
  client: {
    "db/backfill-report-titles.ts": "Closes the pool after the title backfill.",
    "db/claim-dev-data.ts": "Moves development data between accounts.",
    "db/count-orphan-files.ts": "Closes the pool after counting orphans.",
    "db/deleted-accounts.ts": "Checks for deleted accounts.",
    "db/dense-history.ts": "Seeds dense report history.",
    "db/encrypt-backfill.ts": "Closes the pool after encryption.",
    "db/encrypted-columns.ts": "Scans rows for encryption backfills.",
    "db/grant-credits.ts": "Closes the pool after credit grants.",
    "db/reread-reports.ts": "Loads completed reports for rereading.",
    "db/rewrap-keys.ts": "Closes the pool after key rotation.",
    "db/seed-history.ts": "Closes the pool after seeding.",
    "db/user-keys.ts": "Reads and writes user keys.",
    "eval/eval-findings.ts": "Reads stored evaluation reports.",
    "eval/review-assistant.ts": "Closes the pool after review.",
  },
  repo: {},
  sdk: {
    "eval/eval-assistant.ts": "Counts tokens for assistant evaluation.",
    "lib/anthropic.ts": "Creates the Anthropic client.",
    "modules/assistant/assistant.service.ts":
      "Recording HTTP status requires the SDK error class at runtime.",
  },
} satisfies Record<string, Record<string, string>>;
test.each([
  ["drizzle", 'import "drizzle-orm/sql";'],
  ["client", 'import "../db/client.js";'],
  ["repo", 'import "../modules/shares/shares.repo.js";'],
  ["sdk", 'import SDK from "@anthropic-ai/sdk";'],
] as const)("pins non-repo importers of %s", (kind, code) => {
  const files = current.hits.filter((h) => h.kinds.includes(kind)).map((h) => h.file);
  expect(files).toEqual(Object.keys(pinned[kind]).sort());
  expect(inspect("common/x.ts", code).kinds).toEqual([kind]);
});
test("module helpers may use local repos and SDK types", () => {
  const local = 'import "./a.repo.js"; import type SDK from "@anthropic-ai/sdk";';
  expect(inspect("modules/a/a.part.ts", local).kinds).toEqual([]);
});

test("A3 jobs outside repos do not import database code", () => {
  expect(current.A3).toEqual([]);
  const code = 'import "../db/client.js"; import "drizzle-orm/sql";';
  expect(inspect("jobs/task.ts", code).database).toHaveLength(2);
  expect(inspect("jobs/jobs.repo.ts", code).database).toEqual([]);
  const kinds = (path: string) => inspect("jobs/worker.ts", `import "${path}";`).kinds;
  expect(kinds("./jobs.repo.js")).toEqual([]);
  expect(kinds("../modules/shares/shares.repo.js")).toEqual(["repo"]);
});

test("A4 only lib imports the Supabase client", () => {
  expect(current.A4).toEqual([]);
  expect(inspect("example.ts", 'import "./lib/supabase.js";').supabase).toHaveLength(1);
});

test("A7 environment reads stay in config/env.ts", () => {
  const legacy: Record<string, string> = {};
  expect(counts("environment")).toEqual(Object.keys(legacy));
  const code = 'import "node:process"; import "process"; process["env"]; process.env;';
  expect(inspect("example.ts", code).environment).toBe(4);
});

test("A8 source files do not disable ESLint", () => {
  const legacy: Record<string, string> = {
    "eval/review.ts#no-control-regex":
      "Terminal safety requires matching control bytes that ESLint forbids.",
  };
  expect(current.A8).toEqual(Object.keys(legacy));
  expect(inspect("a.ts", "/* eslint-disable foo */").directives).toEqual(["a.ts#foo"]);
  expect(inspect("a.ts", "/* eslint foo: off */").directives).toEqual(["a.ts#foo"]);
});

test("A9 repo and fragment comparison counts cannot drift", () => {
  const legacy: Record<string, string> = {
    "db/fragments.ts#2":
      "Partial selects omit encrypted fields, so only selected columns can be decrypted.",
    "modules/admin/admin.repo.ts#1":
      "An omitted user filter must leave the query unscoped by user.",
    "modules/assistant/assistant.repo.ts#2":
      "Separate queries need a study ID join and an existence query returns a boolean.",
    "modules/findings/findings.repo.ts#1":
      "Separate measurement rows need a study ID join to rebuild each visit.",
    "modules/links/links.repo.ts#2":
      "The requested report can occupy either side of the link, so the join needs the opposite ID.",
    "modules/reports/reports.repo.ts#2":
      "Partial updates must leave omitted titles alone and separate measurements need a study ID join.",
    "modules/storage-deletions/storage-deletions.repo.ts#1":
      "The first page has no lower bound on storage paths.",
  };
  expect(counts("comparisons")).toEqual(Object.keys(legacy).sort());
  for (const operator of ["===", "!==", "==", "!=", "<", ">", "<=", ">="])
    expect(inspect("example.repo.ts", `sql\`x = \${a ${operator} b}\``).comparisons).toBe(1);
  const code =
    "a === b; x <= y; a.count > 1; 1 != b.length; 0 < a.count; b.length == 0; eq(a,b); sql`a > b`;";
  expect(inspect("example.repo.ts", code).comparisons).toBe(4);
});

test("A9b repo, fragment and route decisions cannot drift", () => {
  const legacy: Record<string, string> = {
    "db/fragments.ts#2":
      "Open: Refunds require a net debit. Markers without a file need the report lab.",
    "modules/admin/admin.repo.ts#1":
      "An empty queue yields a null aggregate that must stay null through date conversion.",
    "modules/assistant/assistant.repo.ts#2":
      "Decryption needs both inputs and only a supplied charge rule needs counts under lock.",
    "modules/assistant/assistant.routes.ts#1":
      "Per-route gating keeps sibling profile routes available when questions are disabled.",
    "modules/dashboard/dashboard.repo.ts#1":
      "Drizzle retains a nullable key type after the SQL null filter.",
    "modules/episodes/episodes.repo.ts#3":
      "Encrypted rows need a cipher and detaching a report leaves no target episode to update.",
    "modules/findings/findings.repo.ts#3":
      "Visits require keyed markers and surviving reports. Decryption requires a cipher.",
    "modules/links/links.repo.ts#1":
      "A readable link needs both the joined report and the key for its title.",
    "modules/payments/payments.routes.ts#1":
      "The webhook and order routes must return 404 before reading requests when payments are off.",
    "modules/profiles/profiles.repo.ts#2":
      "Existing self profiles can skip encryption. Markers without a file need the report lab.",
    "modules/reports/reports.repo.ts#5":
      "Open: Edits override generated titles. Reads need a cipher, null hashes cannot match, first pages lack cursors and usage merges need a base record.",
    "modules/trends/trends.repo.ts#2":
      "Optional marker keys constrain both queries only for a single-marker lookup.",
  };
  expect(counts("decisions")).toEqual(Object.keys(legacy).sort());
});

test.each([
  "switch (kind) {case 1: break;}",
  "if (row.flag) save();",
  "if (!row.paid) save();",
  "!name && other ? save() : skip();",
  "if (rows.length && other) save();",
  "if (!rows.length || other) save();",
  "if (rows.length === 0 && other) save();",
  "rows.length > 0 || other ? save() : skip();",
  "if (rows.count > 0) save();",
  "if (load().length) save();",
  "if (await isAccountDeleted(id) || other) save();",
  "if (isAccountDeleted(id)) save();",
  "if (await other(id)) save();",
  "row.flag && (await save());",
  "a || fail();",
  "x ? a : b",
  "ids.includes(id)",
  "ids.has(id)",
  "query.having(predicate)",
  "sql`case when x then 1 end`",
  "sql<number>`CASE ${column} WHEN 1 THEN 2 END`",
])("A9b detects %s", (code) => {
  for (const layer of ["repo", "routes"])
    expect(inspect(`modules/a/a.${layer}.ts`, code).decisions).toBe(1);
});

test.each([
  "!row",
  "rows.length === 0",
  "ids.reports.length > 0",
  "!rows.length",
  "rows.length",
  "await isAccountDeleted(id, tx)",
])("A9b permits %s as the entire if or ternary condition", (condition) => {
  const code = `if (${condition}) return; return ${condition} ? a : b;`;
  expect(inspect("modules/a/a.repo.ts", code).decisions).toBe(0);
});

test("A9 and A9b still count decisions moved to shared SQL fragments", () => {
  const code = "if (a === b) save(); if (row.flag) write();";
  expect(inspect("db/fragments.ts", code)).toMatchObject({ comparisons: 1, decisions: 1 });
});

test("A9b counts loops and collection operations only in module routes", () => {
  const code =
    "for (const row of rows) save(row); rows.map(f).filter(f).reduce(f); rows.forEach(f); rows.some(f); rows.every(f); rows.find(f);";
  expect(inspect("modules/a/a.routes.ts", code).decisions).toBe(8);
  expect(inspect("modules/a/a.repo.ts", code).decisions).toBe(0);
  expect(inspect("jobs/a.routes.ts", code).decisions).toBe(0);
});

test("A9b allows direct parameter calls inside nested transactions", () => {
  const code = `function save(rule) {
    return transaction(() => {
      if (!rule(row)) return;
      return rule(other) ? write() : skip();
    });
  }`;
  expect(inspect("modules/a/a.repo.ts", code).decisions).toBe(0);
});

test.each([
  "function rule(x) { return x; } if (rule(x)) save();",
  'import { rule } from "./rules.js"; rule(x) ? save() : skip();',
  "function save(rule) { if (rule(x) && row.flag) write(); }",
  "function save(row) { if (row.check()) write(); }",
  "function save(rule) { switch (rule(x)) { case true: write(); } }",
  "function save(rule) { return () => { const rule = local; if (rule(x)) write(); }; }",
])("A9b still counts %s", (code) => {
  expect(inspect("modules/a/a.repo.ts", code).decisions).toBe(1);
});

test("A9b skips comparisons covered by A9", () => {
  const code =
    "if (a < b) return; x === y ? a : b; if (rows.length === 0) return; if (flag) return a > b;";
  expect(inspect("modules/a/a.repo.ts", code)).toMatchObject({ comparisons: 3, decisions: 1 });
  expect(inspect("modules/a/a.routes.ts", code)).toMatchObject({ comparisons: 0, decisions: 3 });
});

function totals({ A1, A2, A3, A4, A8, hits }: ReturnType<typeof scan>, baseline: number) {
  const sum = (key: "environment" | "comparisons" | "decisions") =>
    hits.reduce((n, h) => n + h[key], 0);
  const importers = hits.filter((h) => !/^(db|eval)\//.test(h.file));
  return {
    A1: A1.length,
    A2: A2.length,
    A3: A3.length,
    A4: A4.length,
    A7: sum("environment"),
    A8: A8.length,
    A9: sum("comparisons"),
    A9b: sum("decisions"),
    ...Object.fromEntries(
      Object.keys(pinned).map((kind) => [
        `importer pins (${kind})`,
        importers.filter((h) => h.kinds.includes(kind)).length,
      ]),
    ),
    "comment-baseline": baseline,
  };
}

const overrideFile = "ratchet-override.json";
const overridesSchema = z.array(
  z.object({ total: z.string(), from: z.int(), to: z.int(), reason: z.string() }),
);
type Overrides = z.infer<typeof overridesSchema>;

function ratchet(
  base: Record<string, number>,
  head: Record<string, number>,
  entries: Overrides = [],
  previous: Overrides = [],
) {
  const allowed = entries.filter(
    ({ total, from, to, reason }) =>
      reason.trim().length > 0 &&
      !previous.some(
        (old) => old.total === total && old.from === from && old.to === to && old.reason === reason,
      ),
  );
  const failures = Object.entries(head)
    .filter(
      ([rule, n]) =>
        n > (base[rule] ?? 0) &&
        !allowed.some(({ total, from, to }) => total === rule && from === base[rule] && to === n),
    )
    .map(([rule, n]) => `${rule}: HEAD ${n} > merge base ${base[rule]}`);
  if (failures.length) {
    throw new Error(
      [
        ...failures,
        'Add a new entry to apps/api/ratchet-override.json with "total", "from" (merge base), "to" (HEAD) and a non-empty "reason".',
      ].join("\n"),
    );
  }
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
    listing = execFileSync(
      "git",
      ["ls-tree", "-rz", base, "--", "src", "comment-baseline.json", overrideFile],
      {
        cwd,
        encoding: "utf8",
        stdio: "pipe",
      },
    );
  } catch (cause) {
    throw new Error("Cannot read origin/main, run: git fetch origin main", { cause });
  }
  const files: string[] = [];
  const blobs = new Map<string, string>();
  for (const entry of listing.split("\0")) {
    if (!entry || entry.endsWith(".test.ts")) continue;
    const tab = entry.indexOf("\t");
    const path = entry.slice(tab + 1);
    if (path.startsWith("src/")) files.push(path.slice(4));
    if (path.endsWith(".ts") || path === "comment-baseline.json" || path === overrideFile)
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
  return {
    counts: totals(
      scan(files, (file) => blobs.get("src/" + file)!),
      baseline(blobs.get("comment-baseline.json")!),
    ),
    entries: overridesSchema.parse(JSON.parse(blobs.get(overrideFile) ?? "[]")),
  };
}

test("no gate total increases over the merge base with origin/main", () => {
  const base = baseTotals();
  ratchet(
    base.counts,
    totals(current, baseline(readFileSync(join(root, "../comment-baseline.json"), "utf8"))),
    overridesSchema.parse(JSON.parse(readFileSync(join(root, "..", overrideFile), "utf8"))),
    base.entries,
  );
}, 30_000);

test("a higher comment baseline fails the ratchet", () => {
  expect(() => ratchet({ "comment-baseline": 1 }, { "comment-baseline": 2 })).toThrow(
    "comment-baseline: HEAD 2 > merge base 1",
  );
});

test("editing the pins to match a new violation still fails the ratchet", () => {
  const file = "modules/a/a.repo.ts";
  const base = scan([file], () => "if (row) save();");
  const head = scan([file, "modules/b/b.repo.ts"], () => "if (row) save();");
  const edited = {
    "modules/a/a.repo.ts#1": "Checks the first row.",
    "modules/b/b.repo.ts#1": "Checks the second row.",
  };
  expect(counts("decisions", head.hits)).toEqual(Object.keys(edited));
  expect(() => ratchet(totals(base, 1), totals(head, 1))).toThrow("A9b: HEAD 2 > merge base 1");
});

test("renaming a repo preserves the ratchet totals", () => {
  const fixture = (name: string) =>
    totals(
      scan([`modules/a/${name}.repo.ts`], () => "if (row) save();"),
      1,
    );
  expect(() => ratchet(fixture("old"), fixture("new"))).not.toThrow();
});

test("a missing base ref fails with fetch instructions", () => {
  expect(() => baseTotals("refs/remotes/origin/missing-gate-fixture")).toThrow(
    "run: git fetch origin main",
  );
});

test("importer totals exclude db and eval scripts but catch a new job importer", () => {
  const fixture = (paths: string[]) =>
    totals(
      scan(paths, () => 'import "../db/client.js";'),
      1,
    );
  const scripts = ["db/script.ts", "eval/script.ts"];
  expect(() => ratchet(fixture([]), fixture(scripts))).not.toThrow();
  expect(() => ratchet(fixture(scripts), fixture([...scripts, "jobs/task.ts"]))).toThrow(
    "importer pins (client): HEAD 1 > merge base 0",
  );
});

const override = { total: "A9b", from: 1, to: 2, reason: "Temporary exception" };

test("only a new exact override permits a rise and old entries do not block a decrease", () => {
  ratchet({ A9b: 1 }, { A9b: 2 }, [override], []);
  ratchet({ A9b: 2 }, { A9b: 1 }, [override], [override]);
});

test.each([
  { ...override, from: 0 },
  { ...override, to: 3 },
  { ...override, reason: "  " },
  { ...override, total: "unknown" },
])("a mismatched override fails the gate for %j", (entry) => {
  expect(() => ratchet({ A9b: 1 }, { A9b: 2 }, [entry])).toThrow("ratchet-override.json");
});

test("an entry in the merge base cannot authorize the same rise again", () => {
  expect(() => ratchet({ A9b: 1 }, { A9b: 2 }, [override], [{ ...override }])).toThrow(
    "A9b: HEAD 2 > merge base 1",
  );
});
