import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const api = new URL("../apps/api/", import.meta.url);

export function countLines(text) {
  const file = ts.createSourceFile("input.ts", text, ts.ScriptTarget.Latest);
  const comments = new Set();
  const code = new Set();

  function mark(lines, start, end) {
    const last = file.getLineAndCharacterOfPosition(end - 1).line;
    for (let i = file.getLineAndCharacterOfPosition(start).line; i <= last; i++) {
      lines.add(i);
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
      mark(comments, range.pos, range.end);
    }
    const start = node.getStart(file);
    if (start < node.end) mark(code, start, node.end);
  }

  visit(file);
  return { comments: comments.size, code: code.size };
}

export function checkDensity(directory, baseline) {
  let comments = 0;
  let code = 0;
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".ts") || entry.name.endsWith(".test.ts")) continue;
    const counts = countLines(readFileSync(join(entry.parentPath, entry.name), "utf8"));
    comments += counts.comments;
    code += counts.code;
  }
  const density = (100 * comments) / Math.max(code, 1);
  console.log(
    `API comment lines per 100 code lines: ${density.toFixed(2)} (${comments}/${code}), baseline ${baseline}`,
  );
  return density > baseline ? 1 : 0;
}

if (import.meta.main) {
  const { baseline } = JSON.parse(readFileSync(new URL("comment-baseline.json", api), "utf8"));
  process.exitCode = checkDensity(new URL("src/", api), baseline);
}
