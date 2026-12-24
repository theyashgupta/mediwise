import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import ts from "typescript";
import { expect, test } from "vitest";

const insertExemptions: Record<string, string> = {
  "db/dense-history.ts#insertDenseHistory": "Seeds made-up data outside request handling.",
  "modules/assistant/assistant.repo.ts#insertClearedQuestion":
    "The spend cap needs this text-free usage record even after deletion.",
  "modules/assistant/assistant.repo.ts#upsertReview":
    "Each question has at most one review containing only a verdict.",
  "modules/episodes/episodes.repo.ts#insertEpisode":
    "Profile deletion cascades to episodes. Two concurrent creates give the same result as two sequential creates.",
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

const writeExemptions: Record<string, string> = {
  "db/claim-dev-data.ts#claimDevData": "An admin script moves development data.",
  "modules/reports/reports.repo.ts#updateReportFile": "The update touches only one file row.",
  "modules/retention/retention.repo.ts#deleteOldDrafts":
    "One statement sweeps all owners and cascades from reports to files.",
  "modules/retention/retention.repo.ts#deleteEmptyFailures":
    "One statement sweeps all owners and cascades from reports to files.",
};

/**
 * Prevent deadlocks by taking locks in order: account advisory lock -> profile row -> report rows -> file rows.
 *
 * @remarks
 * Episode and link writes that lock report rows also take the account lock.
 * The gate checks that the account lock precedes the first watched write in source order.
 * Database tests cover row lock order, which the gate cannot verify.
 */
function accountLockViolations(node: ts.Node) {
  let firstLock = Infinity;
  let firstWrite = Infinity;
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
      const name = ts.isPropertyAccessExpression(callee) ? callee.name : callee;
      if (ts.isIdentifier(name)) {
        calls.add(name.text);
        if (name.text === "lockActiveAccount" || name.text === "lockUserCredits") {
          firstLock = Math.min(firstLock, name.pos);
        }
      }
      if (ts.isPropertyAccessExpression(callee)) {
        const method = callee.name.text;
        if (method === "insert") inserts = true;
        const table = child.arguments[0];
        if (
          table &&
          ts.isIdentifier(table) &&
          ((method === "delete" &&
            ["profiles", "episodes", "reports", "reportFiles"].includes(table.text)) ||
            (method === "update" && table.text === "reportFiles"))
        ) {
          firstWrite = Math.min(firstWrite, callee.name.pos);
        }
      }
    }
    ts.forEachChild(child, visit);
  }

  visit(node);
  return {
    insert:
      inserts &&
      !calls.has("lockActiveAccount") &&
      !(calls.has("lockUserCredits") && calls.has("isAccountDeleted")),
    write: firstWrite < Infinity && firstLock >= firstWrite,
  };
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

function scanAccountLocks() {
  const inserts: string[] = [];
  const writes: string[] = [];
  const paths = readdirSync(import.meta.dirname, { recursive: true, encoding: "utf8" });
  for (const path of paths) {
    if (!path.endsWith(".ts") || path.endsWith(".test.ts")) continue;
    const file = path.split(sep).join("/");
    const source = readFileSync(join(import.meta.dirname, path), "utf8");
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
    for (const node of topLevelNodes(tree)) {
      const { insert, write } = accountLockViolations(node);
      if (!insert && !write) continue;
      const name =
        (ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node)) && node.name
          ? node.name.getText(tree)
          : `line:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1}`;
      const key = `${file}#${name}`;
      if (insert) inserts.push(key);
      if (write) writes.push(key);
    }
  }
  return { inserts, writes };
}

const hits = scanAccountLocks();

test("Each insert has an account lock or a documented exemption.", () => {
  expect(hits.inserts.sort()).toEqual(Object.keys(insertExemptions).sort());
});

test("Profile, episode, report and file deletes and file updates have an earlier account lock or a documented exemption.", () => {
  expect(hits.writes.sort()).toEqual(Object.keys(writeExemptions).sort());
});

test("An insert without an account lock is reported.", () => {
  const code = "async function save() { await tx.insert(reports).values(row); }";
  const tree = ts.createSourceFile("example.ts", code, ts.ScriptTarget.Latest);
  expect(accountLockViolations(tree.statements[0]!).insert).toBe(true);
});

test("Deleting an episode requires an earlier account lock.", () => {
  const tree = ts.createSourceFile(
    "example.ts",
    "async function remove() { await tx.delete(episodes); }",
    ts.ScriptTarget.Latest,
  );
  expect(accountLockViolations(tree.statements[0]!).write).toBe(true);
});

test("A lock between two writes leaves the first write unprotected.", () => {
  const tree = ts.createSourceFile(
    "example.ts",
    `async function remove() {
      await tx.delete(reportFiles);
      await lockActiveAccount(tx, ownerUserId);
      await tx.delete(profiles);
    }`,
    ts.ScriptTarget.Latest,
  );
  expect(accountLockViolations(tree.statements[0]!).write).toBe(true);
});
