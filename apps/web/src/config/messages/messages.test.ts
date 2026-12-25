import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";
import { messages } from ".";

/**
 * Lists every leaf of a message tree as `path:kind`, where kind is the type and, for a function, its arity.
 */
function shape(tree: object, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([key, value]: [string, unknown]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "function") return [`${path}:fn${value.length}`];
    if (value && typeof value === "object") return shape(value, path);
    return [`${path}:${typeof value}`];
  });
}

function leaf(tree: object, path: string) {
  return path
    .split(".")
    .reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], tree);
}

const printedNames = new Set<string>([]);

test("the English and Hindi message files have the same keys", () => {
  expect(shape(messages.hi)).toEqual(shape(messages.en));
});

test("every Hindi string except a printed name contains Devanagari", () => {
  const latinOnly = shape(messages.hi)
    .filter((entry) => entry.endsWith(":string"))
    .map((entry) => entry.slice(0, -":string".length))
    .filter((path) => {
      const value = leaf(messages.hi, path);
      return (
        typeof value === "string" && /\p{L}/u.test(value) && !/\p{Script=Devanagari}/u.test(value)
      );
    });
  expect(latinOnly.filter((path) => !printedNames.has(path))).toEqual([]);
});

const src = join(import.meta.dirname, "../..");
const skipped = [
  "config/messages/",
  "modules/admin/",
  "modules/kitchen-sink/",
  "modules/payments/config/policies.ts",
  "routeTree.gen.ts",
];
const copyAttributes = new Set([
  "aria-label",
  "aria-description",
  "aria-valuetext",
  "alt",
  "title",
  "placeholder",
  "label",
  "description",
  "message",
  "body",
  "heading",
]);
const copyProperties = new Set(["label", "title", "description", "message", "body", "placeholder"]);
const allowedText = new Set(["MediWise"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const isCopy = (text: string) => /\p{L}/u.test(text) && !allowedText.has(text.trim());

function literalText(node: ts.Node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(" ");
  }
  return undefined;
}

/**
 * Finds user-facing text written in a source file instead of the message files.
 *
 * @remarks
 * It checks JSX text, copy attributes, copy properties such as `label`, toast calls and error constructors.
 */
function hardCoded(path: string, source: string) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const report = (text: string) => {
    found.push(`${relative(src, path)}: ${text.trim()}`);
  };
  const check = (value: ts.Node | undefined) => {
    const text = value && literalText(value);
    if (text && isCopy(text)) report(text);
  };
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node) && isCopy(node.text)) report(node.text);
    if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) check(node.expression);
    if (ts.isJsxAttribute(node) && node.initializer && copyAttributes.has(node.name.getText())) {
      const init = node.initializer;
      check(ts.isJsxExpression(init) ? init.expression : init);
    }
    if (ts.isPropertyAssignment(node) && copyProperties.has(node.name.getText())) {
      check(node.initializer);
    }
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.expression.getText() === "toast"
    ) {
      check(node.arguments[0]);
    }
    if (ts.isNewExpression(node) && node.expression.getText().endsWith("Error")) {
      const message = node.arguments?.[0];
      if (message && isCopy(literalText(message) ?? "")) {
        report(message.getText());
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const pinned = {
  'components/ui/chart.tsx: "useChart must be used within a <ChartContainer />"': {
    count: 1,
    reason: "Chart context assertion for developers.",
  },
  "components/ui/dialog.tsx: Close": {
    count: 2,
    reason:
      "DialogContent disables the generated close button. No caller enables the optional DialogFooter close button.",
  },
  'components/ui/form.tsx: "useFormField should be used within <FormField>"': {
    count: 1,
    reason: "Form field context assertion for developers.",
  },
  "components/ui/sheet.tsx: Close": {
    count: 1,
    reason: "SheetContent disables the generated close button.",
  },
  'lib/supabase.ts: "supabaseKey is required."': {
    count: 1,
    reason: "Startup configuration check before the app renders.",
  },
  'modules/assistant/config/ask-search.ts: "Invalid ask search"': {
    count: 1,
    reason: "The router passes an object to the ask search validator.",
  },
  'modules/auth/config/login-search.ts: "Invalid login search"': {
    count: 1,
    reason: "The router passes an object to the login search validator.",
  },
  "modules/me/api.ts: `HTTP ${res.status}`": {
    count: 1,
    reason: "Account views read data or show a translated load error.",
  },
  "modules/payments/api.ts: `HTTP ${res.status}`": {
    count: 2,
    reason:
      "Purchase status reads order data and never renders query errors. The packs view shows payments.buy.loadError.",
  },
  'modules/payments/api.ts: "Cashfree checkout did not load"': {
    count: 2,
    reason:
      "A missing Cashfree client shows payments.buy.checkoutError. A script load failure shows payments.buy.checkoutError.",
  },
  'modules/reports/hooks/use-photo-flags.ts: "No canvas"': {
    count: 1,
    reason: "Photo checks return only flag data and discard errors.",
  },
  "test/render-app.tsx: `Failed to fetch ${method} ${url.pathname}`": {
    count: 1,
    reason: "Test helper for missing mock requests.",
  },
};

test("no user-facing text in apps/web/src sits outside the message files", () => {
  const files = sourceFiles(src).filter(
    (path) => !skipped.some((skip) => relative(src, path).startsWith(skip)),
  );
  const found = files.flatMap((path) => hardCoded(path, readFileSync(path, "utf8")));
  const expected = Object.entries(pinned).flatMap(([key, { count }]) =>
    Array<string>(count).fill(key),
  );
  expect(found.sort()).toEqual(expected.sort());
});

test("the tab and deletion instructions name the same screen", () => {
  expect(messages.en.shell.tabs.profiles).toBe("Profiles");
  expect(messages.hi.shell.tabs.profiles).toBe("प्रोफ़ाइल");
  expect(messages.en.payments.deletion.remove).toMatch(/^Open Profiles\./);
  expect(messages.hi.payments.deletion.remove).toMatch(/^“प्रोफ़ाइल” पेज खोलें।/);
});

test("the scan reports UI text and error messages but ignores unrelated constructors", () => {
  const path = "components/ui/sample.tsx";
  expect(
    hardCoded(
      join(src, path),
      [
        "<span>Close</span>;",
        'new Error("Failed");',
        "new ProblemError(`HTTP ${status}`);",
        'new URL("https://example.com");',
        'new Set("letters");',
      ].join("\n"),
    ),
  ).toEqual([`${path}: Close`, `${path}: "Failed"`, path + ": `HTTP ${status}`"]);
});

test("moving a literal preserves its key and every copy counts", () => {
  const path = join(src, "components/ui/sample.tsx");
  const source = "<span>Close</span>;";
  const hits = hardCoded(path, source);
  expect(hardCoded(path, "\n" + source)).toEqual(hits);
  expect(hardCoded(path, source + "\n" + source)).toEqual([...hits, ...hits]);
});
