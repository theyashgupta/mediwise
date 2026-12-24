import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

const exemptions: Record<string, string> = {
  "db/dense-history.ts#insertDenseHistory": "Seeds made-up data outside request handling.",
  "modules/assistant/assistant.repo.ts#insertClearedQuestion":
    "The spend cap needs this text-free usage record even after deletion.",
  "modules/assistant/assistant.repo.ts#upsertReview":
    "Each question has at most one review containing only a verdict.",
  "modules/episodes/episodes.repo.ts#insertEpisode":
    "Profile deletion cascades to episodes. Two concurrent creates give the same result as two sequential creates.",
  "modules/links/links.repo.ts#insertDetectedLinks":
    "Deletion of either report cascades to the link. A unique index covers the pair.",
  "modules/links/links.repo.ts#upsertUserLink":
    "Deletion of either report cascades to the link. A unique index covers the pair.",
  "modules/me/me.repo.ts#deleteAllByOwner":
    "Account deletion itself holds the lock through lockUserCredits.",
  "modules/payments/payments.repo.ts#recordPurchase":
    "Refusing the write would lose the retained record of a real payment.",
  "modules/payments/payments.repo.ts#recordRefund":
    "Refusing the write would lose the retained record of a real refund.",
  "modules/shares/shares.repo.ts#insertShare": "Report deletion cascades to shares.",
  "modules/shares/shares.repo.ts#insertShareOpen": "Share deletion cascades to share opens.",
  "modules/storage-deletions/storage-deletions.repo.ts#queueStorageDeletion":
    "The table has no owner and cleanup must run for deleted accounts.",
};

/**
 * Flag inserts that lack the account lock calls.
 *
 * @remarks
 * Only call presence is checked, so review lock order and use of the locked transaction.
 * Calls are pooled per top-level declaration, including nested callbacks.
 * An exemption covers the whole function.
 */
function insertsWithoutAccountLock(node: ts.Node) {
  let inserts = false;
  const calls = new Set<string>();

  function visit(child: ts.Node) {
    if (
      ts.isTaggedTemplateExpression(child) &&
      ts.isIdentifier(child.tag) &&
      child.tag.text === "sql"
    ) {
      const template = child.template;
      const parts = ts.isTemplateExpression(template)
        ? [template.head.text, ...template.templateSpans.map((span) => span.literal.text)]
        : [template.text];
      if (parts.some((part) => /\binsert\s+into\b/i.test(part))) inserts = true;
    }
    if (ts.isCallExpression(child)) {
      const callee = child.expression;
      if (ts.isPropertyAccessExpression(callee) && callee.name.text === "insert") inserts = true;
      if (ts.isIdentifier(callee)) calls.add(callee.text);
      if (ts.isPropertyAccessExpression(callee)) calls.add(callee.name.text);
    }
    ts.forEachChild(child, visit);
  }

  visit(node);
  return (
    inserts &&
    !calls.has("lockActiveAccount") &&
    !(calls.has("lockUserCredits") && calls.has("isAccountDeleted"))
  );
}

function* topLevelNodes(tree: ts.SourceFile) {
  for (const statement of tree.statements) {
    if (ts.isVariableStatement(statement)) {
      yield* statement.declarationList.declarations;
    } else if (ts.isClassDeclaration(statement)) {
      yield* statement.members;
      yield* statement.heritageClauses ?? [];
      yield* statement.modifiers ?? [];
    } else {
      yield statement;
    }
  }
}

test("Each insert has an account lock or a documented exemption.", () => {
  const hits: string[] = [];
  const paths = readdirSync(import.meta.dirname, { recursive: true, encoding: "utf8" });
  for (const path of paths) {
    if (!path.endsWith(".ts") || path.endsWith(".test.ts")) continue;
    const file = path.split(sep).join("/");
    const source = readFileSync(join(import.meta.dirname, path), "utf8");
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
    for (const node of topLevelNodes(tree)) {
      if (!insertsWithoutAccountLock(node)) continue;
      if ((ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) && node.name) {
        hits.push(`${file}#${node.name.getText(tree)}`);
      } else {
        const { line } = tree.getLineAndCharacterOfPosition(node.getStart(tree));
        hits.push(`${file}#line:${line + 1}`);
      }
    }
  }
  expect(hits.sort()).toEqual(Object.keys(exemptions).sort());
});
