import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { checkDensity, countLines } from "../../scripts/comment-ratchet.mjs";

test("comment and token lines overlap, while regex and template text stay code", () => {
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
  expect(countLines(source)).toEqual({ comments: 6, code: 4 });
});

test("density fails only above the baseline and ignores tests", ({ onTestFinished }) => {
  const directory = mkdtempSync(join(tmpdir(), "comment-ratchet-"));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  writeFileSync(join(directory, "file.ts"), "/** Note */\nfunction f() {\n}\n");
  writeFileSync(join(directory, "file.test.ts"), "// ignored\n");
  expect(checkDensity(directory, 50)).toBe(0);
  expect(checkDensity(directory, 49.99)).toBe(1);
});
