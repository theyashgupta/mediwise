import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

export function countCommentLines(text, filename = "input.ts") {
  const kind = filename.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(filename, text, ts.ScriptTarget.Latest, false, kind);
  const comments = new Set();

  function mark(start, end) {
    const last = file.getLineAndCharacterOfPosition(end - 1).line;
    for (let i = file.getLineAndCharacterOfPosition(start).line; i <= last; i++) {
      comments.add(i);
    }
  }

  function visit(node) {
    if (ts.isJSDoc(node) || ts.isJsxText(node)) return;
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

export function checkCommentCount(directory, baseline, app = "API") {
  let comments = 0;
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || /\.test\.tsx?$/.test(entry.name)) continue;
    if (
      app === "Web"
        ? entry.name === "routeTree.gen.ts" || !/\.tsx?$/.test(entry.name)
        : !entry.name.endsWith(".ts")
    )
      continue;
    comments += countCommentLines(
      readFileSync(join(entry.parentPath, entry.name), "utf8"),
      entry.name,
    );
  }
  if (comments === baseline) return 0;

  const action =
    comments > baseline
      ? "Remove other comment lines, or raise the baseline in this commit and give the reason in the commit message."
      : `Lower the baseline to ${comments}.`;
  console.error(`${app} comment lines: ${comments}, baseline ${baseline}. ${action}`);
  return 1;
}

if (import.meta.main) {
  for (const app of ["API", "Web"]) {
    const root = new URL(`../apps/${app.toLowerCase()}/`, import.meta.url);
    const { baseline } = JSON.parse(readFileSync(new URL("comment-baseline.json", root), "utf8"));
    if (checkCommentCount(new URL("src/", root), baseline, app)) process.exitCode = 1;
  }
}
