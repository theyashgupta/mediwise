import { readdirSync, readFileSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

const root = import.meta.dirname;
const paths = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.name.endsWith(".test.ts"))
  .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"))
  .sort();
const sources = new Map<string, string>();
for (const file of paths)
  if (file.endsWith(".ts")) sources.set("/" + file, readFileSync(join(root, file), "utf8"));

const layout =
  /^modules\/([a-z0-9-]+)\/(index|[a-z0-9-]+\.(routes|service|repo|schemas)|\1\.[a-z0-9-]+)\.ts$/;
const invalidFiles = (files: string[]) =>
  files.filter((f) => f.startsWith("modules/") && !layout.test(f));

test("A1 module files follow the module layout", () => {
  expect(invalidFiles(paths)).toEqual(["modules/spend/claude-cost.ts"]);
  const bad = ["modules/a/foo.ts", "modules/a/b.helper.ts", "modules/a/parts/a.repo.ts"];
  expect(invalidFiles([...bad, "modules/a/a.helper.ts", "modules/a/b.repo.ts"])).toEqual(bad);
});

function repoExports(files: Map<string, string>) {
  const options = { module: ts.ModuleKind.NodeNext, noLib: true, types: [] };
  const host = ts.createCompilerHost(options);
  host.getCurrentDirectory = () => "/";
  host.directoryExists = () => true;
  host.fileExists = (path) => files.has(path);
  host.getSourceFile = (path, language) => {
    const text = files.get(path);
    if (text === undefined) return;
    const file = ts.createSourceFile(path, text, language, true);
    const runtime = file.statements.filter((s) => !ts.isExportDeclaration(s) || !s.isTypeOnly);
    if (runtime.length === file.statements.length) return file;
    return ts.createSourceFile(path, runtime.map((s) => s.getFullText()).join(""), language, true);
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
  const legacy = `credits#findCreditUsage credits#findQuestionCounts
    findings#findEarlierVisits findings#findVisit findings#listFindings
    reports#markerLabName reports#openReport reports#reportColumns reports#reportFileNames
    storage-deletions#queueStorageDeletion`;
  expect(repoExports(sources)).toEqual(legacy.split(/\s+/));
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

function sdkValue(node: ts.Statement) {
  if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) return false;
  const clause = node.importClause;
  if (node.moduleSpecifier.text !== "@anthropic-ai/sdk" || clause?.isTypeOnly) return false;
  const names = clause?.namedBindings;
  if (!names || clause?.name || ts.isNamespaceImport(names)) return true;
  return names.elements.some((n) => !n.isTypeOnly);
}

const operators = new Set(["===", "!==", "==", "!=", "<", ">", "<=", ">="]);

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
    if (
      repo &&
      ts.isBinaryExpression(node) &&
      operators.has(node.operatorToken.getText(tree)) &&
      !zeroCheck(node.left, node.right) &&
      !zeroCheck(node.right, node.left)
    )
      comparisons++;
    for (const child of node.getChildren(tree)) visit(child);
  }
  visit(tree);
  if (file === "config/env.ts") environment = 0;
  return { file, kinds, database, supabase, environment, directives, comparisons };
}

const hits = [...sources].map(([path, text]) => inspect(path.slice(1), text));
function counts(key: "environment" | "comparisons") {
  return Object.fromEntries(hits.filter((hit) => hit[key]).map((hit) => [hit.file, hit[key]]));
}

const pinned = {
  drizzle: `db/claim-dev-data.ts db/client.ts db/deleted-accounts.ts db/encrypted-columns.ts
    db/fragments.ts db/reread-reports.ts db/schema.ts db/user-keys.ts eval/eval-findings.ts jobs/worker.ts`,
  client: `db/backfill-report-titles.ts db/claim-dev-data.ts db/count-orphan-files.ts db/deleted-accounts.ts
    db/dense-history.ts db/encrypt-backfill.ts db/encrypted-columns.ts db/grant-credits.ts db/reread-reports.ts
    db/rewrap-keys.ts db/seed-history.ts db/user-keys.ts eval/eval-findings.ts eval/review-assistant.ts jobs/worker.ts`,
  repo: `modules/credits/index.ts modules/findings/index.ts modules/reports/index.ts modules/storage-deletions/index.ts`,
  sdk: "eval/eval-assistant.ts lib/anthropic.ts modules/assistant/assistant.service.ts",
};
test.each([
  ["drizzle", 'import "drizzle-orm/sql";'],
  ["client", 'import "../db/client.js";'],
  ["repo", 'import "../modules/shares/shares.repo.js";'],
  ["sdk", 'import SDK from "@anthropic-ai/sdk";'],
] as const)("pins non-repo importers of %s", (kind, code) => {
  const files = hits.filter((h) => h.kinds.includes(kind)).map((h) => h.file);
  expect(files).toEqual(pinned[kind].split(/\s+/));
  expect(inspect("common/x.ts", code).kinds).toEqual([kind]);
});
test("module helpers may use local repos and SDK types", () => {
  const local = 'import "./a.repo.js"; import type SDK from "@anthropic-ai/sdk";';
  expect(inspect("modules/a/a.part.ts", local).kinds).toEqual([]);
});

test("A3 jobs outside repos do not import database code", () => {
  expect(hits.flatMap((h) => h.database.map((path) => h.file + "#" + path))).toEqual([
    "jobs/worker.ts#drizzle-orm",
    "jobs/worker.ts#db/client.js",
    "jobs/worker.ts#db/schema.js",
  ]);
  const code = 'import "../db/client.js"; import "drizzle-orm/sql";';
  expect(inspect("jobs/task.ts", code).database).toHaveLength(2);
  expect(inspect("jobs/jobs.repo.ts", code).database).toEqual([]);
  const kinds = (path: string) => inspect("jobs/worker.ts", `import "${path}";`).kinds;
  expect(kinds("./jobs.repo.js")).toEqual([]);
  expect(kinds("../modules/shares/shares.repo.js")).toEqual(["repo"]);
});

test("A4 only lib imports the Supabase client", () => {
  expect(hits.flatMap((h) => h.supabase.map(() => h.file))).toEqual([
    "modules/credits/credits.service.ts",
  ]);
  expect(inspect("example.ts", 'import "./lib/supabase.js";').supabase).toHaveLength(1);
});

test("A7 environment reads stay in config/env.ts", () => {
  expect(counts("environment")).toEqual({ "eval/eval-medgemma.ts": 3 });
  const code = 'import "node:process"; import "process"; process["env"]; process.env;';
  expect(inspect("example.ts", code).environment).toBe(4);
});

test("A8 source files do not disable ESLint", () => {
  expect(hits.flatMap((h) => h.directives)).toEqual(["eval/review.ts#no-control-regex"]);
  expect(inspect("a.ts", "/* eslint-disable foo */").directives).toEqual(["a.ts#foo"]);
  expect(inspect("a.ts", "/* eslint foo: off */").directives).toEqual(["a.ts#foo"]);
});

test("A9 repo comparison counts cannot drift", () => {
  expect(counts("comparisons")).toEqual({
    "modules/admin/admin.repo.ts": 1,
    "modules/assistant/assistant.repo.ts": 2,
    "modules/credits/credits.repo.ts": 3,
    "modules/episodes/episodes.repo.ts": 1,
    "modules/findings/findings.repo.ts": 1,
    "modules/links/links.repo.ts": 2,
    "modules/reports/reports.repo.ts": 7,
    "modules/storage-deletions/storage-deletions.repo.ts": 1,
  });
  for (const operator of ["===", "!==", "==", "!=", "<", ">", "<=", ">="])
    expect(inspect("example.repo.ts", `sql\`x = \${a ${operator} b}\``).comparisons).toBe(1);
  const code =
    "a === b; x <= y; a.count > 1; 1 != b.length; 0 < a.count; b.length == 0; eq(a,b); sql`a > b`;";
  expect(inspect("example.repo.ts", code).comparisons).toBe(4);
});
