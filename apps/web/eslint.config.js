import local from "@mediwise/config/eslint-local/comments-jsdoc-only";
import base from "@mediwise/config/eslint";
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

export default defineConfig(
  base,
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
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/common/components/controls/**", "src/components/ui/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: ["button", "input", "select", "textarea"].map((name) => ({
            name: `@/components/ui/${name}`,
            message: "Use the control layer in @/common/components/controls.",
          })),
          patterns: [
            crossAppImports,
            { group: ["@capacitor/*", "@capacitor-community/*", "@capgo/*"] },
          ],
        },
      ],
    },
  },
);
