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
