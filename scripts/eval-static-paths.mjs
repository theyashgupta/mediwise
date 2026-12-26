import { execFileSync } from "node:child_process";
import { basename } from "node:path";

const roots = ["apps/api/src/", "apps/web/src/", "packages/shared/src/"];
const special = new Set(["120000", "160000"]);

function forbidden(path) {
  return (
    !roots.some((root) => path.startsWith(root)) ||
    path.split("/").some((part) => part.startsWith(".")) ||
    /^(?:package\.(?:json|yaml)$|prettier\.config\.)/.test(basename(path)) ||
    path.startsWith("apps/web/src/config/site-files.") ||
    (path.startsWith("apps/web/src/routes/") && basename(path).includes("__virtual."))
  );
}

function addsDirectives(path, changes) {
  if (!/\.tsx?$/.test(path) || /\.test\.tsx?$/.test(path)) return false;
  const directive =
    /\/\*\s*eslint\s|(?:^[ \t*]*|\/[/*][/* \t]*)(?:@ts-expect-error|@ts-ignore|@ts-nocheck|prettier-ignore|eslint-disable)/g;
  let increase = 0;
  for (const line of changes.split("\n")) {
    if (line[0] !== "+" && line[0] !== "-") continue;
    const text = line.slice(1);
    let count = text.match(directive)?.length ?? 0;
    for (const tag of text.matchAll(/@(?:public|beta|alias|internal)\b/g)) {
      const prefix = text.slice(0, tag.index);
      const end = prefix.lastIndexOf("*/");
      const rest = end < 0 ? prefix : prefix.slice(end + 2);
      if ((end < 0 && /^[ \t]*(?:\*|$)/.test(prefix)) || /\/\*\*|\/[/*][/* \t]*$/.test(rest))
        count++;
    }
    increase += line[0] === "+" ? count : -count;
  }
  return increase > 0;
}

export function rejectedPaths(cwd = process.cwd()) {
  const diff = (...args) =>
    execFileSync("git", ["diff", "--cached", ...args], {
      cwd,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  const fields = diff("--raw", "--no-renames", "-z").split("\0");
  const rejected = [];
  for (let i = 0; i < fields.length - 1; i += 2) {
    const [before, after] = fields[i].slice(1).split(" ");
    const path = fields[i + 1];
    if (special.has(before) || special.has(after) || forbidden(path)) {
      rejected.push(path);
    } else {
      const patch = diff("--no-renames", "--text", "-U0", "--", ":(literal)" + path);
      const changes = patch.slice(patch.indexOf("\n@@ "));
      if (
        /^\+(?:.*(?:[{};]|\*\/))?[^\S\r\n]*@(?:plugin|config)\b/m.test(changes) ||
        addsDirectives(path, changes)
      )
        rejected.push(path);
    }
  }
  return rejected;
}

if (import.meta.main && !process.env.VITEST) {
  const rejected = rejectedPaths();
  for (const path of rejected) console.log(JSON.stringify(path));
  if (rejected.length) process.exitCode = 1;
}
