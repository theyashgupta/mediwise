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

test("a module cannot import another module's internal service", async () => {
  const [result] = await lint.lintText('import "../shares/shares.service.js";', {
    filePath: "src/modules/health/health.service.ts",
  });
  expect(result.messages.map((message) => message.ruleId)).toContain("import/no-restricted-paths");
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

const lint = new ESLint({ cwd: import.meta.dirname });
const honoImports = ["hono", "hono/factory", "@hono/node-server"];
const databaseImports = ["drizzle-orm", "drizzle-orm/pg-core", "../../db/client.js"];
const anthropicImport = "../../lib/anthropic.js";
const moduleBans = [...honoImports, ...databaseImports, anthropicImport];

async function boundaryErrors(filePath, code) {
  const [result] = await lint.lintText(code, { filePath });
  expect(result.fatalErrorCount).toBe(0);
  return result.messages.filter(({ ruleId }) =>
    ["no-restricted-imports", "no-restricted-syntax"].includes(ruleId),
  );
}

for (const [file, banned, allowed] of [
  ["health.routes.ts", [...databaseImports, "./health.repo.js", anthropicImport], honoImports],
  [
    "health.repo.ts",
    [
      ...honoImports,
      "../../common/errors.js",
      "./health.service.js",
      "../../lib/storage.js",
      anthropicImport,
    ],
    databaseImports,
  ],
  ["health.service.ts", moduleBans, ["./health.repo.js"]],
  ["health.schemas.ts", moduleBans, ["zod"]],
  ["health.helper.ts", moduleBans, ["./health.service.js"]],
  ["index.ts", moduleBans, ["./health.routes.js"]],
  ["../extraction/extraction.service.ts", [...honoImports, ...databaseImports], [anthropicImport]],
  ["../../common/example.service.ts", [...honoImports, "../lib/anthropic.js"], ["zod"]],
  ["../../jobs/worker.ts", ["../lib/anthropic.js"], ["../modules/extraction/index.js"]],
  ["../../lib/example.ts", ["./anthropic.js"], ["./storage.js"]],
  ["health.service.test.ts", [], moduleBans],
]) {
  const filePath = `src/modules/health/${file}`;
  test.each(banned)(
    `${file} rejects %s`,
    async (source) => {
      expect(await boundaryErrors(filePath, `import "${source}";`)).toHaveLength(1);
    },
    30_000,
  );
  test(`${file} accepts its permitted imports`, async () => {
    expect(
      await boundaryErrors(filePath, allowed.map((source) => `import "${source}";`).join("\n")),
    ).toEqual([]);
  }, 30_000);
}

test("a module cannot load a dependency dynamically", async () => {
  const errors = await boundaryErrors(
    "src/modules/health/health.routes.ts",
    'await import("./health.service.js");',
  );
  expect(errors.map((error) => error.ruleId)).toEqual(["no-restricted-syntax"]);
}, 30_000);

const shareRoutes = "src/modules/shares/shares.routes.ts";
const paymentRoutes = "src/modules/payments/payments.routes.ts";

test.each([
  'c.req.param("token")',
  "c.req.query()",
  "c.req.json()",
  "c.req.text()",
  "c.req.parseBody()",
  "c.req.raw",
  'c.req["json"]()',
  "const request = c.req",
  "const { param } = c.req",
  "const { req: request } = c",
])(
  "L5 rejects %s in routes",
  async (code) => {
    expect(await boundaryErrors(shareRoutes, code)).toHaveLength(1);
  },
  30_000,
);

test("L5 allows validated input and headers, with text only for payments", async () => {
  const input = 'c.req.valid("param"); c.req.header("x-id");';
  expect(await boundaryErrors(shareRoutes, input)).toEqual([]);
  expect(await boundaryErrors(paymentRoutes, input + "c.req.text();")).toEqual([]);
  expect(await boundaryErrors(paymentRoutes, 'c.req.json(); import("./other.js");')).toHaveLength(
    2,
  );
}, 30_000);
