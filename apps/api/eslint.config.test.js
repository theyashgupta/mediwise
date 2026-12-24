import { ESLint } from "eslint";
import { expect, test } from "vitest";

/** Loads the real ESLint config and its plugins, about 1.5 s alone and over 20 s on a loaded 8 GB Mac. */
test("a service that imports app.ts and Hono fails the boundary rules", async () => {
  const eslint = new ESLint({ cwd: import.meta.dirname });
  const code =
    'import { Hono } from "hono";\nimport { app } from "../../app.js";\n\nexport const x = [Hono, app];\n';
  const [result] = await eslint.lintText(code, { filePath: "src/modules/health/x.service.ts" });
  expect(result?.messages.map((m) => m.ruleId)).toEqual(
    expect.arrayContaining(["import/no-restricted-paths", "no-restricted-imports"]),
  );
}, 30_000);

async function commentErrors(code, filePath = "src/example.ts") {
  const eslint = new ESLint({ cwd: import.meta.dirname });
  const [result] = await eslint.lintText(code, { filePath });
  expect(result.fatalErrorCount).toBe(0);
  return result.messages
    .filter((message) => message.ruleId === "local/comments-jsdoc-only")
    .map((message) => message.line);
}

test("L8 allows JSDoc on db in the database client but rejects it in an unrelated file", async () => {
  const code = "/** Pooler constraint */\nexport const db = 1;";
  expect(await commentErrors(code, "src/db/client.ts")).toEqual([]);
  expect(await commentErrors(code, "src/example.ts")).toEqual([1]);
}, 30_000);

test("prose, floating docs, types and plain constants fail L8", async () => {
  const code = [
    "// MEDI-123 https://example.org",
    "/* prose */",
    "/** Plain */",
    "export const n = 1;",
    "/** Type */",
    "type T = string;",
    "/** Interface */",
    "interface I {}",
    "/** Floating */",
    "",
    "function f() {}",
    "/** Parsed data */",
    "const env = envSchema.parse(input);",
  ].join("\n");
  expect(await commentErrors(code)).toEqual([1, 2, 3, 5, 7, 9, 12]);
}, 30_000);

test("L8 accepts pragmas and docs directly above supported declarations", async () => {
  const code = [
    "// prettier-ignore",
    "export function f() {}",
    "class A {\n/** Method */\nm() {}\n}",
    "const handler = () => true;",
    "const routes = new Hono().get('/', handler);",
    "const port = z.coerce.number().int();",
    "const xSchema = z.string().optional();",
    "const other = xSchema.refine(f);",
    "const table = pgTable('t', {});",
    "const auth = createMiddleware(f);",
    "const limit = hourlyLimit(10);",
    "const obj = {\n/** Property */\nf: () => true };",
  ].join("\n/** Reason */\n");
  expect(await commentErrors(code)).toEqual([]);
}, 30_000);
