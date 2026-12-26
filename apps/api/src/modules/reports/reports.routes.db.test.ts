import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { expect, onTestFinished, test, vi } from "vitest";
import { handleError } from "../../common/problem.js";
import { db } from "../../db/client.js";
import { creditsLedger, jobs, profiles, reportFiles, reports } from "../../db/schema.js";
import type { AuthEnv } from "../../middleware/auth.js";
import { giveConsents } from "../consents/index.js";
import { reportsRoutes } from "./reports.routes.js";

const list = vi.hoisted(() => vi.fn());
const createSignedUploadUrl = vi.hoisted(() =>
  vi.fn(async () => ({ signedUrl: "https://storage.example/0.pdf" })),
);
vi.mock("../../lib/storage.js", () => ({
  list,
  createSignedUploadUrl,
  remove: async () => {},
}));

const objects = [{ name: "0.pdf", metadata: { size: 1 } }];

async function draft(minutes: 0 | 59 | 61) {
  const userId = randomUUID();
  const profileId = randomUUID();
  const id = randomUUID();
  await giveConsents(userId, ["health_data"]);
  await db.insert(creditsLedger).values({ userId, reason: "grant", delta: 1 });
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    name: "Test",
    relation: "self",
    ancestry: "unknown",
  });
  await db.insert(reports).values({
    id,
    profileId,
    sourceKind: "pdf",
    status: "draft",
    createdAt: sql`statement_timestamp() - make_interval(mins => ${minutes})`,
  });
  await db.insert(reportFiles).values({
    reportId: id,
    storagePath: `${userId}/${id}/0.pdf`,
    mime: "application/pdf",
    size: 1,
  });
  list.mockReset().mockResolvedValue(objects);
  onTestFinished(async () => {
    await db.delete(jobs).where(eq(jobs.userId, userId));
  });

  const app = new Hono<AuthEnv>()
    .use(async (c, next) => {
      c.set("userId", userId);
      await next();
    })
    .route("/reports", reportsRoutes)
    .onError(handleError);

  return {
    id,
    create: () =>
      app.request("/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          files: [{ name: "report.pdf", mime: "application/pdf", size: 1 }],
        }),
      }),
    remove: () => app.request(`/reports/${id}`, { method: "DELETE" }),
    confirm: () => app.request(`/reports/${id}/uploaded`, { method: "POST" }),
    ledger: () => db.select().from(creditsLedger).where(eq(creditsLedger.userId, userId)),
    queued: () => db.select().from(jobs).where(eq(jobs.userId, userId)),
    expire: () =>
      db
        .update(reports)
        .set({ createdAt: sql`statement_timestamp() - interval '61 minutes'` })
        .where(eq(reports.id, id)),
  };
}

test("a fresh draft holds the only credit until deletion without changing the ledger", async () => {
  const upload = await draft(0);
  const before = await upload.ledger();

  expect((await upload.create()).status).toBe(402);
  expect((await upload.remove()).status).toBe(204);
  expect((await upload.create()).status).toBe(201);
  expect(await upload.ledger()).toEqual(before);
});

test("a failed upload URL leaves the only credit available for the next report", async () => {
  const upload = await draft(0);
  expect((await upload.remove()).status).toBe(204);
  const before = await upload.ledger();
  createSignedUploadUrl.mockRejectedValueOnce(new Error("Storage unavailable"));

  expect((await upload.create()).status).toBe(500);
  expect((await upload.create()).status).toBe(201);
  expect(await upload.ledger()).toEqual(before);
});

test.each([
  { files: "complete", minutes: 61 },
  { files: "incomplete", minutes: 61 },
  { files: "checked as the draft expires", minutes: 59 },
] as const)(
  "an expired draft requires a new upload when the files are $files",
  async ({ files, minutes }) => {
    const upload = await draft(minutes);
    list.mockImplementationOnce(async () => {
      if (minutes === 59) await upload.expire();
      return files === "incomplete" ? [] : objects;
    });
    const before = await upload.ledger();
    const response = await upload.confirm();

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      title: "This upload is too old. Upload the report again.",
    });
    const [row] = await db.select().from(reports).where(eq(reports.id, upload.id));
    expect(row?.status).toBe("draft");
    expect(await upload.queued()).toEqual([]);
    expect(await upload.ledger()).toEqual(before);
  },
);

test("a 59-minute draft with missing files stays a draft without a job or ledger change", async () => {
  const upload = await draft(59);
  list.mockResolvedValue([]);
  const before = await upload.ledger();
  const response = await upload.confirm();

  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ title: "Some files did not finish uploading" });
  const [row] = await db.select().from(reports).where(eq(reports.id, upload.id));
  expect(row?.status).toBe("draft");
  expect(await upload.queued()).toEqual([]);
  expect(await upload.ledger()).toEqual(before);
});

test("a 59-minute draft confirms and queues one job", async () => {
  const upload = await draft(59);
  const response = await upload.confirm();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ id: upload.id, status: "queued" });
  expect(await upload.queued()).toMatchObject([
    { kind: "process_report", payload: { reportId: upload.id } },
  ]);
});

test("confirming a queued report again after an hour returns 200 without another job", async () => {
  const upload = await draft(59);
  expect((await upload.confirm()).status).toBe(200);
  await upload.expire();
  const response = await upload.confirm();
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ id: upload.id, status: "queued" });
  expect(await upload.queued()).toHaveLength(1);
});
