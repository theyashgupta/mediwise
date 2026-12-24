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
