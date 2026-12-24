import local from "@mediwise/config/eslint-local/comments-jsdoc-only";
import base from "@mediwise/config/eslint";
import { readdirSync } from "node:fs";
import { defineConfig } from "eslint/config";

const modules = readdirSync(new URL("./src/modules", import.meta.url), { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

const hono = { regex: "^(@hono/|hono(/|$))", message: "Keep Hono in routes." };
const drizzle = { regex: "^drizzle-orm(/|$)", message: "Keep Drizzle in repos." };
const client = {
  regex: "(^|/)db/client(\\.[jt]s)?$",
  message: "Keep the database client in repos.",
};
const anthropic = {
  regex: "((^|/)lib/|^\\./)anthropic(\\.[jt]s)?$",
  message: "Use the extraction service for Claude calls.",
};
const repo = { regex: "\\.repo(\\.[jt]s)?$", message: "Routes call services." };
const repoBans = [
  hono,
  { regex: "(^|/)common/errors(\\.[jt]s)?$", message: "Throw application errors in services." },
  { regex: "\\.service(\\.[jt]s)?$", message: "Services call repos." },
  { regex: "(^|/)lib/storage(\\.[jt]s)?$", message: "Call storage from a service." },
];

const routes = "src/**/*.routes.ts";
const repos = "src/**/*.repo.ts";
const services = "src/**/*.service.ts";
const modulesGlob = "src/modules/**/*.ts";
const extraction = "src/modules/extraction/extraction.service.ts";

const moduleSyntax = {
  imports: { selector: "ImportExpression", message: "Use static imports in modules." },
  request: (allowed) => ({
    selector: [
      `MemberExpression:matches([property.name=req], [property.value=req]):not(MemberExpression[computed=false][property.name=/^(${allowed})$/] > MemberExpression.object)`,
      "ObjectPattern > Property:matches([key.name=req], [key.value=req])",
    ].join(", "),
    message: "Read validated input and headers directly on c.req.",
  }),
};

function routeSyntax(file, allowed) {
  return {
    files: [file],
    rules: {
      "no-restricted-syntax": ["error", moduleSyntax.imports, moduleSyntax.request(allowed)],
    },
  };
}

function restrict(files, ignores, patterns) {
  return {
    files: [files],
    ignores: ["**/*.test.ts", ...ignores],
    rules: {
      "no-restricted-imports": ["error", { patterns }],
    },
  };
}

export default defineConfig(
  base,
  {
    files: ["src/**/*.ts"],
    plugins: { local },
    rules: { "local/comments-jsdoc-only": "error" },
  },
  {
    files: ["src/db/client.ts", "src/lib/anthropic.ts", "src/lib/supabase.ts"],
    rules: {
      "local/comments-jsdoc-only": ["error", { allowConstants: ["db", "anthropic", "supabase"] }],
    },
  },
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
              from: ["./src/app.ts", "./src/index.ts", "./src/jobs"],
              message: "Modules may not import app.ts, index.ts or jobs.",
            },
          ],
        },
      ],
    },
  },
  {
    files: [modulesGlob],
    ignores: ["**/*.test.ts"],
    rules: { "no-restricted-syntax": ["error", moduleSyntax.imports] },
  },
  routeSyntax(routes, "valid|header"),
  routeSyntax("src/modules/payments/payments.routes.ts", "valid|header|text"),
  restrict(routes, [], [drizzle, client, repo, anthropic]),
  restrict(repos, [], [...repoBans, anthropic]),
  restrict(extraction, [], [hono, drizzle, client]),
  restrict(modulesGlob, [routes, repos, extraction], [hono, drizzle, client, anthropic]),
  restrict(services, [modulesGlob], [hono, anthropic]),
  restrict("src/**/*.ts", [modulesGlob, routes, repos, services], [anthropic]),
  {
    files: ["src/middleware/logger.ts"],
    rules: { "no-console": "off" },
  },
);
