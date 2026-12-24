import { count, eq } from "drizzle-orm";
import { z } from "zod";
import { env } from "../config/env.js";
import { errorMessage, log } from "../middleware/logger.js";
import { isSelfOf } from "./fragments.js";
import { cipherFor } from "./user-keys.js";
import { db } from "./client.js";
import { rekeyRows } from "./encrypted-columns.js";
import { profiles, reports } from "./schema.js";

/** Remove the empty self profile created at sign-in to make room for the owner's only self profile. */
async function claimDevData(userId: string) {
  const devCipher = await cipherFor(env.DEV_USER_ID);
  return db.transaction(async (tx) => {
    const [devSelf] = await tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(isSelfOf(env.DEV_USER_ID));
    const [userSelf] = await tx.select({ id: profiles.id }).from(profiles).where(isSelfOf(userId));
    if (devSelf && userSelf) {
      const [reportCount] = await tx
        .select({ value: count() })
        .from(reports)
        .where(eq(reports.profileId, userSelf.id));
      if (reportCount?.value) {
        throw new Error(`The self profile of ${userId} has reports. Move them by hand.`);
      }
      await tx.delete(profiles).where(eq(profiles.id, userSelf.id));
    }
    const moved = await tx
      .update(profiles)
      .set({ ownerUserId: userId })
      .where(eq(profiles.ownerUserId, env.DEV_USER_ID))
      .returning({ id: profiles.id });
    await rekeyRows(tx, devCipher, userId);
    return moved;
  });
}

const userId = z
  .uuid()
  .parse(process.argv[2], { error: () => "Usage: pnpm db:claim-dev-data <supabase-user-id>" });
try {
  const moved = await claimDevData(userId);
  log.info(`moved ${moved.length} profiles from ${env.DEV_USER_ID} to ${userId}`);
} catch (error) {
  log.error(errorMessage(error));
  process.exitCode = 1;
}
await db.$client.end();
