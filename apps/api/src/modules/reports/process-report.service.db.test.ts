import { eq } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { expect, onTestFinished, test, vi } from "vitest";
import { db } from "../../db/client.js";
import {
  deletionLog,
  profiles,
  reportFiles,
  reports,
  storageDeletions,
  userKeys,
} from "../../db/schema.js";
import { cipherFor, forgetUserKey } from "../../db/user-keys.js";
import { download } from "../../lib/storage.js";
import { reportUsage } from "../extraction/index.js";
import { processReport } from "./process-report.service.js";

vi.mock("../../lib/storage.js", () => ({ download: vi.fn() }));

/** A classified film reaches the result save without a network request or lab extraction. */
async function film() {
  const userId = randomUUID();
  const profileId = randomUUID();
  const reportId = randomUUID();
  const userIdHash = createHash("sha256").update(userId).digest("hex");
  onTestFinished(async () => {
    await db.delete(profiles).where(eq(profiles.id, profileId));
    await db.delete(storageDeletions).where(eq(storageDeletions.storagePath, reportId));
    await db.delete(userKeys).where(eq(userKeys.userId, userId));
    await db.delete(deletionLog).where(eq(deletionLog.userIdHash, userIdHash));
    forgetUserKey(userId);
  });
  const cipher = await cipherFor(userId);
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    name: cipher.encrypt("Test"),
    relation: "self",
    ancestry: "unknown",
  });
  await db.insert(reports).values({ id: reportId, profileId, sourceKind: "photos" });
  const image = await sharp({
    create: { width: 20, height: 20, channels: 3, background: "white" },
  })
    .jpeg()
    .toBuffer();
  await db.insert(reportFiles).values({
    reportId,
    mime: "image/jpeg",
    storagePath: reportId,
    size: image.length,
    pageClasses: ["raw_image"],
  });
  const markDeleted = () =>
    db.insert(deletionLog).values({
      userIdHash,
      scope: "account",
      counts: { profiles: 1, reports: 1, files: 1 },
    });
  const read = async () => {
    const [report] = await db.select().from(reports).where(eq(reports.id, reportId));
    return report;
  };
  vi.mocked(download).mockReset().mockResolvedValue(image);
  return { reportId, image, markDeleted, read };
}

test("The worker finishes the same film for a live account.", async () => {
  const { reportId, read } = await film();
  expect(await processReport(reportId, reportUsage())).toBe(true);
  expect((await read())?.status).toBe("done");
});

test("The worker quietly leaves an existing queued report untouched for a deleted owner.", async () => {
  const { reportId, markDeleted, read } = await film();
  await markDeleted();
  const before = await read();
  expect(before?.status).toBe("queued");
  expect(await processReport(reportId, reportUsage())).toBe(false);
  expect(await read()).toEqual(before);
  expect(download).not.toHaveBeenCalled();
});

test("The worker quietly discards results when deletion commits during the read.", async () => {
  const { reportId, image, markDeleted, read } = await film();
  let snapshot: Awaited<ReturnType<typeof read>>;
  vi.mocked(download).mockImplementationOnce(async () => {
    await markDeleted();
    snapshot = await read();
    return image;
  });
  expect(await processReport(reportId, reportUsage())).toBe(false);
  expect(snapshot?.status).toBe("processing");
  expect(await read()).toEqual(snapshot);
});
