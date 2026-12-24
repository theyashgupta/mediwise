import { readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

test("the generated route list matches the expected full paths", () => {
  const file = join(import.meta.dirname, "routeTree.gen.ts");
  const tree = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
  const routes = tree.statements
    .filter(ts.isInterfaceDeclaration)
    .find((node) => node.name.text === "FileRoutesByFullPath");
  if (!routes) throw new Error("Missing FileRoutesByFullPath");

  const paths = routes.members.map(({ name }) => {
    if (!name || !ts.isStringLiteral(name)) throw new Error("Expected a literal route path");
    return name.text;
  });
  expect(paths.sort()).toMatchInlineSnapshot(`
    [
      "/",
      "/admin",
      "/ask",
      "/auth/callback",
      "/compare",
      "/contact",
      "/credits",
      "/delete-account",
      "/design",
      "/dev/kitchen-sink",
      "/episodes/$episodeId",
      "/forgot-password",
      "/login",
      "/privacy",
      "/profiles",
      "/refunds",
      "/reports/",
      "/reports/$reportId",
      "/reports/$reportId/export",
      "/reports/$reportId/markers/$markerKey",
      "/reports/upload",
      "/reset-password",
      "/settings",
      "/share/$token",
      "/signup",
      "/terms",
      "/trends/",
      "/trends/$markerKey",
      "/year-review",
    ]
  `);
});
