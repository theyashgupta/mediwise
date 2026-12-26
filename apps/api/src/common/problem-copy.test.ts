import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";
import { AppError } from "./errors.js";
import { problemText } from "./problem-copy.js";

test("AppError rejects messages without a translation at compile time", () => {
  // @ts-expect-error the sentence has no translation
  const error = new AppError(404, "Not in the catalog");
  expect(problemText(error.message, "hi")).toBe(error.message);
});

test("the expired upload message tells Hindi readers to upload the report again", () => {
  const message = "This upload is too old. Upload the report again.";
  expect(problemText(message, "hi")).toContain("रिपोर्ट फिर से अपलोड करें");
});

test("the Hindi retry limit message tells readers to try again tomorrow", () => {
  const message = "MediWise can read your reports 10 times in one day. Try again tomorrow.";
  expect(problemText(message, "hi")).toContain("कल फिर कोशिश करें।");
});

test("the Hindi report cost limit tells readers to try again tomorrow", () => {
  const message = "You reached your limit for reading reports today. Try again tomorrow.";
  expect(problemText(message, "hi")).toBe(
    "आज आपकी रिपोर्ट पढ़ने की सीमा पूरी हो गई है। कल फिर कोशिश करें।",
  );
});

test("the Hindi read failure asks for clearer photos or a smaller PDF", () => {
  const message = "We could not read this report. Upload clearer photos or a smaller PDF.";
  expect(problemText(message, "hi")).toBe("हम यह रिपोर्ट नहीं पढ़ सके। साफ़ फ़ोटो या छोटी PDF अपलोड करें।");
});

function missingTranslations(source: string) {
  if (!source.includes("problem")) return [];
  const file = ts.createSourceFile("source.ts", source, ts.ScriptTarget.Latest);
  const missing: string[] = [];
  function visit(node: ts.Node) {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "problem"
    ) {
      for (const arg of node.arguments.slice(2, 4)) {
        if (ts.isStringLiteralLike(arg) && problemText(arg.text, "hi") === arg.text)
          missing.push(arg.text);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return missing;
}

test("the scan detects missing problem titles and details", () => {
  expect(missingTranslations('problem(c, 400, "Missing title", "Missing detail")')).toEqual([
    "Missing title",
    "Missing detail",
  ]);
});

test("every literal problem title and detail has a Hindi translation", () => {
  const root = join(import.meta.dirname, "..");
  const missing = readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts"))
    .flatMap((entry) => {
      const path = join(entry.parentPath, entry.name);
      return missingTranslations(readFileSync(path, "utf8")).map((text) => ({ path, text }));
    });
  expect(missing).toEqual([]);
});

test.each(["Unauthorized", "Service Unavailable", "Content Too Large", "Too Many Requests"])(
  "the Hindi title for %s ends with a danda before its detail",
  (title) => {
    expect(problemText(title, "hi")).toMatch(/।$/);
  },
);
