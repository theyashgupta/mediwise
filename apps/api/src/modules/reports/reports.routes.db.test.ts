import { eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { expect, onTestFinished, test, vi } from "vitest";
import { handleError } from "../../common/problem.js";
import { env } from "../../config/env.js";
import { db } from "../../db/client.js";
import { creditsLedger, jobs, profiles, reportFiles, reports } from "../../db/schema.js";
import type { AuthEnv } from "../../middleware/auth.js";
import { giveConsents } from "../consents/index.js";
import { chargeReport } from "../credits/index.js";
import { failReport } from "./process-report.service.js";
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

async function uploadAccount(credits: number) {
  const userId = randomUUID();
  const profileId = randomUUID();
  await giveConsents(userId, ["health_data"]);
  if (credits > 0) {
    await db.insert(creditsLedger).values({ userId, reason: "grant", delta: credits });
  }
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    name: "Test",
    relation: "self",
    ancestry: "unknown",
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
    userId,
    profileId,
    app,
    rows: () =>
      db
        .select({ id: reports.id, status: reports.status })
        .from(reports)
        .where(eq(reports.profileId, profileId))
        .orderBy(reports.id),
    create: () =>
      app.request("/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId,
          files: [{ name: "report.pdf", mime: "application/pdf", size: 1 }],
        }),
      }),
  };
}

async function draft(minutes: 0 | 59 | 61) {
  const upload = await uploadAccount(1);
  const { userId, profileId, app } = upload;
  const id = randomUUID();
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
  return {
    ...upload,
    id,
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

test("POST /reports creates five drafts and rejects the sixth without writing a row", async () => {
  const upload = await uploadAccount(6);
  for (let i = 0; i < 5; i++) {
    expect((await upload.create()).status).toBe(201);
  }
  const before = await upload.rows();
  expect(before).toHaveLength(5);
  for (const row of before) expect(row.status).toBe("draft");
  expect((await upload.create()).status).toBe(429);
  expect(await upload.rows()).toEqual(before);
});

test("POST /reports returns 402 without creating a draft when there are no credits", async () => {
  const upload = await uploadAccount(0);
  expect((await upload.create()).status).toBe(402);
  expect(await upload.rows()).toEqual([]);
});

test("two parallel uploads with one free credit create only one draft", async () => {
  const upload = await uploadAccount(1);
  const responses = await Promise.all([upload.create(), upload.create()]);
  expect(responses.map((response) => response.status).toSorted()).toEqual([201, 402]);
  expect(await upload.rows()).toMatchObject([{ status: "draft" }]);
});

test("a failed and retried upload leaves room for four more reports today", async () => {
  const upload = await uploadAccount(6);
  expect((await upload.create()).status).toBe(201);
  const [report] = await upload.rows();
  const id = report!.id;
  const path = `/reports/${id}`;
  expect((await upload.app.request(`${path}/uploaded`, { method: "POST" })).status).toBe(200);
  await chargeReport(id, "job");
  await failReport(id, new Error("Read failed"));
  const retry = await upload.app.request(`${path}/retry`, { method: "POST" });
  expect(retry.status).toBe(200);
  expect(await retry.json()).toMatchObject({ id, status: "queued" });

  for (let i = 0; i < 4; i++) {
    expect((await upload.create()).status).toBe(201);
  }
  const before = await upload.rows();
  expect(before).toHaveLength(5);
  expect((await upload.create()).status).toBe(429);
  expect(await upload.rows()).toEqual(before);
});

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

test("the hard stop refuses an owner's retry and leaves the report failed", async () => {
  const upload = await draft(0);
  expect((await upload.confirm()).status).toBe(200);
  const previous = env.CLAUDE_HARD_STOP;
  env.CLAUDE_HARD_STOP = true;
  onTestFinished(() => {
    env.CLAUDE_HARD_STOP = previous;
  });

  const retry = () => upload.app.request(`/reports/${upload.id}/retry`, { method: "POST" });
  expect((await retry()).status).toBe(409);
  await chargeReport(upload.id, "job");
  await failReport(upload.id, new Error("Read failed"));
  await db.update(jobs).set({ status: "failed" }).where(eq(jobs.userId, upload.userId));
  const ledger = await upload.ledger();
  const response = await retry();

  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({
    title: "MediWise cannot read reports at the moment. Try again later.",
  });
  expect(await upload.rows()).toEqual([{ id: upload.id, status: "failed" }]);
  expect(await upload.queued()).toMatchObject([{ status: "failed" }]);
  expect(await upload.ledger()).toEqual(ledger);
});
