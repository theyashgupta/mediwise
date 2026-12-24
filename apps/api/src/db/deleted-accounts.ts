import { and, eq, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { AppError } from "../common/errors.js";
import { db } from "./client.js";
import { deletionLog } from "./schema.js";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const hashUserId = (userId: string) => createHash("sha256").update(userId).digest("hex");

/**
 * A lookup before the account lock can miss a concurrent deletion.
 *
 * @remarks
 * `db` in `db/client.ts` runs with `prepare: false` because the Supabase transaction pooler does not support
 * prepared statements.
 */
export async function isAccountDeleted(userId: string, executor: Tx | typeof db = db) {
  const [row] = await executor
    .select({ id: deletionLog.id })
    .from(deletionLog)
    .where(and(eq(deletionLog.userIdHash, hashUserId(userId)), eq(deletionLog.scope, "account")))
    .limit(1);
  return row !== undefined;
}

/** Account deletion and credit changes must serialize on the same transaction lock. */
export async function lockUserCredits(tx: Tx, userId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${userId}))`);
}

/** A separate statement after the lock sees a deletion that committed while this writer waited. */
export async function lockActiveAccount(tx: Tx, userId: string) {
  await lockUserCredits(tx, userId);
  if (await isAccountDeleted(userId, tx)) throw new AppError(401, "Unauthorized");
}
