import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { expect, onTestFinished, test } from "vitest";
import { db } from "../../db/client.js";
import { jobs, profiles, reports } from "../../db/schema.js";
import { listAbandonedReportIds } from "./admin.repo.js";

test("only unfinished reports whose newest read job failed are abandoned", async () => {
  const userId = randomUUID();
  const profileId = randomUUID();
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    name: "Test profile",
    relation: "self",
    ancestry: "south_asian",
  });
  onTestFinished(async () => {
    await db.delete(jobs).where(eq(jobs.userId, userId));
    await db.delete(profiles).where(eq(profiles.id, profileId));
  });

  const report = (status: typeof reports.$inferSelect.status) => ({
    id: randomUUID(),
    profileId,
    sourceKind: "pdf" as const,
    status,
  });
  const queued = report("queued");
  const unfinished = [queued, report("processing"), report("paused")];
  const retried = report("queued");
  const withFailedRead = [
    ...unfinished,
    report("done"),
    report("failed"),
    report("draft"),
    retried,
  ];
  const unrelated = report("processing");
  const fixtures = [...withFailedRead, unrelated];
  await db.insert(reports).values(fixtures);
  const ids = new Set<string>(fixtures.map(({ id }) => id));
  const read = (reportId: string) => ({ kind: "process_report", userId, payload: { reportId } });
  await db.insert(jobs).values([
    ...withFailedRead.map(({ id }) => ({
      ...read(id),
      status: "failed" as const,
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-04"),
    })),
    {
      ...read(retried.id),
      status: "queued",
      createdAt: new Date("2026-01-02"),
      updatedAt: new Date("2026-01-03"),
    },
    { ...read(queued.id), status: "failed", createdAt: new Date("2026-01-02") },
    { ...read(unrelated.id), kind: "other", status: "failed" },
  ]);

  const abandoned = await listAbandonedReportIds();
  expect(abandoned.filter((id) => ids.has(id))).toEqual(unfinished.map(({ id }) => id).sort());
});
