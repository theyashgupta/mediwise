import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { expect, test } from "vitest";
import { db } from "../../db/client.js";
import { profiles, reports, reportFiles, storageDeletions } from "../../db/schema.js";
import {
  finishDeletions,
  listRemovablePaths,
  queueStorageDeletion,
} from "./storage-deletions.repo.js";

test("skipping and cascading a profile refresh the deadline and a live copy protects the path", async () => {
  const ownerUserId = randomUUID();
  const [profile] = await db
    .insert(profiles)
    .values({ ownerUserId, name: "Test", relation: "self", ancestry: "unknown" })
    .returning();
  const rows = await db
    .insert(reports)
    .values([0, 1].map(() => ({ profileId: profile!.id, sourceKind: "pdf" as const })))
    .returning();
  const paths = rows.map((r) => ownerUserId + "/" + r.id + "/0.pdf");
  const files = await db
    .insert(reportFiles)
    .values(
      [...rows, rows[0]!].map((r, i) => ({
        reportId: r.id,
        mime: "application/pdf",
        size: 1,
        storagePath: paths[i % 2]!,
      })),
    )
    .returning();
  const queued = () =>
    db.select().from(storageDeletions).where(inArray(storageDeletions.storagePath, paths));
  await db
    .update(reportFiles)
    .set({ skipReason: "identity" })
    .where(eq(reportFiles.id, files[0]!.id));
  expect(await queued()).toHaveLength(1);
  expect(await listRemovablePaths(ownerUserId)).not.toContain(paths[0]);
  await db
    .update(storageDeletions)
    .set({ verifyAfter: new Date(0) })
    .where(eq(storageDeletions.storagePath, paths[0]!));
  await db
    .update(reportFiles)
    .set({ skipReason: "duplicate" })
    .where(eq(reportFiles.id, files[0]!.id));
  expect((await queued())[0]?.verifyAfter).toEqual(new Date(0));
  await db.delete(profiles).where(eq(profiles.id, profile!.id));
  expect(await queued()).toHaveLength(2);
  for (const row of await queued())
    expect(Math.round((row.verifyAfter.getTime() - Date.now()) / 60000)).toBe(130);
  expect(await listRemovablePaths(ownerUserId)).toEqual(expect.arrayContaining(paths));
  await db
    .update(storageDeletions)
    .set({ verifyAfter: new Date(0) })
    .where(inArray(storageDeletions.storagePath, paths));
  const startedAt = new Date();
  await queueStorageDeletion(paths[0]!);
  await finishDeletions(paths, startedAt);
  expect((await queued()).map((row) => row.storagePath)).toEqual([paths[0]]);
});
