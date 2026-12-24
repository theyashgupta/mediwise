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
