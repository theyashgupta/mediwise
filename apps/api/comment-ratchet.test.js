import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { checkCommentCount, countCommentLines } from "../../scripts/comment-ratchet.mjs";

test("comments count once per line and literal text is ignored", () => {
  const source = [
    "/**",
    " * Example",
    " */",
    "",
    "const pattern = /[//]/; // trailing",
    "const text = `first",
    "/* literal */",
    "${/* actual */ pattern}`;",
    "/* one */ /* two */",
  ].join("\r\n");
  expect(countCommentLines(source)).toBe(6);
});

test("the comment count must match the baseline and excludes test files", ({ onTestFinished }) => {
  const directory = mkdtempSync(join(tmpdir(), "comment-ratchet-"));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, "file.ts"), "/** Note */\nfunction f() {\n}\n");
  writeFileSync(join(directory, "file.test.ts"), "// ignored\n");
  expect(checkCommentCount(directory, 1)).toBe(0);
  expect(checkCommentCount(directory, 0)).toBe(1);
  expect(checkCommentCount(directory, 2)).toBe(1);
});

test("a JSX comment counts but JSX text does not", () => {
  expect(countCommentLines("<div>/* text */\n{/* note */}</div>", "view.tsx")).toBe(1);
});

test("the web baseline includes TSX and skips tests and the generated route tree", ({
  onTestFinished,
}) => {
  const directory = mkdtempSync(join(tmpdir(), "web-comments-"));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, "view.tsx"), "<div>{/* note */}</div>");
  writeFileSync(join(directory, "view.test.tsx"), "// ignored");
  writeFileSync(join(directory, "routeTree.gen.ts"), "// generated");
  expect(checkCommentCount(directory, 1, "Web")).toBe(0);
  expect(checkCommentCount(directory, 0, "Web")).toBe(1);
  expect(checkCommentCount(directory, 2, "Web")).toBe(1);
});
