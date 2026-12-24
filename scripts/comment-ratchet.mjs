import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const api = new URL("../apps/api/", import.meta.url);

export function countCommentLines(text) {
  const file = ts.createSourceFile("input.ts", text, ts.ScriptTarget.Latest);
  const comments = new Set();

  function mark(start, end) {
    const last = file.getLineAndCharacterOfPosition(end - 1).line;
    for (let i = file.getLineAndCharacterOfPosition(start).line; i <= last; i++) {
      comments.add(i);
    }
  }

  function visit(node) {
    if (ts.isJSDoc(node)) return;
    if (!ts.isToken(node)) {
      node.getChildren(file).forEach(visit);
      return;
    }
    const pos = node.getFullStart();
    for (const range of [
      ...(ts.getLeadingCommentRanges(text, pos) ?? []),
      ...(ts.getTrailingCommentRanges(text, pos) ?? []),
    ]) {
      mark(range.pos, range.end);
    }
  }

  visit(file);
  return comments.size;
}

export function checkCommentCount(directory, baseline) {
  let comments = 0;
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".ts") || entry.name.endsWith(".test.ts")) continue;
    comments += countCommentLines(readFileSync(join(entry.parentPath, entry.name), "utf8"));
  }
  if (comments === baseline) return 0;

  const action =
    comments > baseline
      ? "Remove other comment lines, or raise the baseline in this commit and give the reason in the commit message."
      : `Lower the baseline to ${comments}.`;
  console.error(`API comment lines: ${comments}, baseline ${baseline}. ${action}`);
  return 1;
}

if (import.meta.main) {
  const { baseline } = JSON.parse(readFileSync(new URL("comment-baseline.json", api), "utf8"));
  process.exitCode = checkCommentCount(new URL("src/", api), baseline);
}
