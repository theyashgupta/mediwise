import { and, eq, gt, inArray, isNull, lt, notExists, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { reportFiles, storageDeletions } from "../../db/schema.js";

const path = storageDeletions.storagePath;

export async function listRemovablePaths(after?: string) {
  const live = db
    .select({ id: reportFiles.id })
    .from(reportFiles)
    .where(and(eq(reportFiles.storagePath, path), isNull(reportFiles.skipReason)));
  const rows = await db
    .select({ path })
    .from(storageDeletions)
    .where(and(after === undefined ? undefined : gt(path, after), notExists(live)))
    .orderBy(path)
    .limit(1000);
  return rows.map((row) => row.path);
}

/** A concurrent upload can extend the deadline during the storage call. */
export async function finishDeletions(paths: string[], startedAt: Date) {
  await db
    .delete(storageDeletions)
    .where(and(inArray(path, paths), lt(storageDeletions.verifyAfter, startedAt)));
}

export async function queueStorageDeletion(storagePath: string) {
  const verifyAfter = sql`now() + interval '130 minutes'`;
  await db
    .insert(storageDeletions)
    .values({ storagePath, verifyAfter })
    .onConflictDoUpdate({ target: path, set: { verifyAfter } });
}
