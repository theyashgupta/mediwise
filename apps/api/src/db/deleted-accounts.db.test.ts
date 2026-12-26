import { and, eq, inArray, or, sql } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";
import { expect, onTestFinished, test, vi } from "vitest";
import { env } from "../config/env.js";
import { parkIfOverBudget } from "../jobs/budget.js";
import {
  failProcessReport,
  handleProcessReport,
  pauseProcessReport,
} from "../jobs/process-report.job.js";
import * as storage from "../lib/storage.js";
import {
  insertClearedQuestion,
  insertQuestion,
  upsertReview,
} from "../modules/assistant/assistant.repo.js";
import { insertConsents } from "../modules/consents/consents.repo.js";
import {
  debitQuestionPack,
  findBalance,
  insertGrant,
  lockUserCredits,
  type Tx,
} from "../modules/credits/credits.repo.js";
import {
  debitReportCredit,
  refundReport as refundReportCredit,
} from "../modules/credits/credits.service.js";
import { insertEpisode } from "../modules/episodes/episodes.repo.js";
import { deleteEpisode, setReportEpisode } from "../modules/episodes/episodes.service.js";
import { reportUsage } from "../modules/extraction/index.js";
import { insertDetectedLinks, upsertUserLink } from "../modules/links/links.repo.js";
import { deleteAllByOwner } from "../modules/me/me.repo.js";
import {
  findOrderById,
  insertOrder,
  recordPurchase,
  recordRefund,
} from "../modules/payments/payments.repo.js";
import {
  deleteProfile,
  insertProfile,
  insertSelfProfileIfMissing,
} from "../modules/profiles/profiles.repo.js";
import {
  insertDraftReport,
  queueDraftReport,
  requeueFailedReport,
  saveReportResult,
} from "../modules/reports/reports.repo.js";
import {
  deleteDraftsCreatedBefore,
  deleteReportById as deleteReport,
} from "../modules/reports/reports.service.js";
import { processReport } from "../modules/reports/process-report.service.js";
import { deleteOldDrafts } from "../modules/retention/retention.repo.js";
import { db } from "./client.js";
import { hashUserId } from "./deleted-accounts.js";
import {
  assistantQuestions,
  assistantReviews,
  consentRecords,
  creditsLedger,
  deletionLog,
  episodes,
  jobs,
  paymentOrders,
  profiles,
  reportFiles,
  reportLinks,
  reports,
  storageDeletions,
  studies,
  userKeys,
} from "./schema.js";
import { cipherFor, forgetUserKey } from "./user-keys.js";

const hash = (id: string) => createHash("sha256").update(id).digest("hex");

/** The backfill scans all owners, including plaintext fixtures that simulate a deletion in progress. */
function testOwner() {
  const userId = randomUUID();
  onTestFinished(async () => {
    await db.delete(assistantQuestions).where(eq(assistantQuestions.userId, userId));
    await db.delete(creditsLedger).where(eq(creditsLedger.userId, userId));
    await db.delete(consentRecords).where(eq(consentRecords.userId, userId));
    await db.delete(paymentOrders).where(eq(paymentOrders.userId, userId));
    await db.delete(jobs).where(eq(jobs.userId, userId));
    await db.delete(profiles).where(eq(profiles.ownerUserId, userId));
    await db.delete(userKeys).where(eq(userKeys.userId, userId));
    await db.delete(deletionLog).where(eq(deletionLog.userIdHash, hash(userId)));
    forgetUserKey(userId);
  });
  return userId;
}

async function fixture() {
  const userId = testOwner();
  const profileId = randomUUID();
  const reportId = randomUUID();
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    relation: "self",
    name: "Test",
    ancestry: "unknown",
  });
  await db.insert(reports).values({ id: reportId, profileId, sourceKind: "pdf" });
  return { userId, profileId, reportId };
}

test("A non-unique index covers the deletion log user hash.", async () => {
  const rows = await db.execute(sql`
    select indexdef from pg_indexes
    where schemaname = 'public' and tablename = 'deletion_log'
      and indexdef like 'CREATE INDEX % (user_id_hash)'
  `);
  expect(rows.length).toBeGreaterThan(0);
});

test("A failed deletion log insert rolls back profile, report and key deletion.", async () => {
  const { userId, profileId, reportId } = await fixture();
  await cipherFor(userId);
  await expect(deleteAllByOwner(userId, { userIdHash: null! })).rejects.toMatchObject({
    cause: { code: "23502", column_name: "user_id_hash" },
  });
  expect(await db.$count(profiles, eq(profiles.id, profileId))).toBe(1);
  expect(await db.$count(reports, eq(reports.id, reportId))).toBe(1);
  expect(await db.$count(userKeys, eq(userKeys.userId, userId))).toBe(1);
});

/**
 * Release the account lock only after PostgreSQL reports a blocked writer.
 *
 * @remarks
 * This keeps the race independent of machine speed. A lookup before the lock misses an uncommitted deletion.
 */
async function race(userId: string, write: () => Promise<unknown>, deleting = false) {
  let pending: Promise<PromiseSettledResult<unknown>[]> | undefined;
  let blocked = false;
  let finished = false;
  await db.transaction(async (tx) => {
    await lockUserCredits(tx, userId);
    if (!deleting) {
      await tx.insert(deletionLog).values({
        userIdHash: hash(userId),
        scope: "account",
        counts: { profiles: 1, reports: 1, files: 0 },
      });
    }
    pending = Promise.allSettled([write()]).finally(() => {
      finished = true;
    });
    for (let i = 0; i < 100 && !finished; i++) {
      const waiting = await tx.execute(sql`
        select 1 from pg_locks
        where locktype = 'advisory' and not granted
          and pg_backend_pid() = any(pg_blocking_pids(pid))
      `);
      if (waiting.length) {
        blocked = true;
        break;
      }
      await delay(10);
    }
  });
  const [result] = (await pending)!;
  if (result?.status === "rejected") {
    const error: unknown = result.reason;
    if (deleting || !(error instanceof Error)) throw error;
    const unauthorized = "status" in error && error.status === 401;
    if (!unauthorized && !/account.*delet|delet.*account/i.test(error.name + error.message)) {
      throw error;
    }
  }
  expect.soft(blocked).toBe(true);
  return result;
}

test("Account deletion waits for the owner's credit lock and commits the account log.", async () => {
  const { userId, profileId } = await fixture();
  const userIdHash = hash(userId);
  await race(userId, () => deleteAllByOwner(userId, { userIdHash }), true);
  expect(await db.$count(profiles, eq(profiles.id, profileId))).toBe(0);
  const rows = await db.select().from(deletionLog).where(eq(deletionLog.userIdHash, userIdHash));
  expect(rows).toMatchObject([{ scope: "account", counts: { profiles: 1, reports: 1 } }]);
});

async function testOrder(userId: string, providerPaymentId?: string) {
  const id = randomUUID();
  await insertOrder({ id, userId, packId: "test", credits: 5, amount: 9900, providerPaymentId });
  onTestFinished(async () => {
    await db.delete(creditsLedger).where(eq(creditsLedger.paymentOrderId, id));
    await db.delete(paymentOrders).where(eq(paymentOrders.id, id));
  });
  return id;
}

async function billingFixture() {
  const userId = testOwner();
  const providerPaymentId = randomUUID();
  const id = await testOrder(userId, providerPaymentId);
  const credit = { id: randomUUID(), paymentOrderId: id, paymentRef: providerPaymentId };
  await db.insert(creditsLedger).values({
    ...credit,
    userId,
    reason: "purchase",
    delta: 5,
    note: "Test note",
  });
  return { userId, id, providerPaymentId, credit };
}

async function expectBilling(
  account: Awaited<ReturnType<typeof billingFixture>>,
  deleted: boolean,
) {
  const { id, providerPaymentId, credit } = account;
  const userId = deleted ? null : account.userId;
  expect(await findOrderById(id)).toMatchObject({ userId, providerPaymentId });
  const [row] = await db.select().from(creditsLedger).where(eq(creditsLedger.id, credit.id));
  expect(row).toMatchObject({ ...credit, userId, note: deleted ? null : "Test note", delta: 5 });
}

async function gradeAnswer(userId: string) {
  const questionId = randomUUID();
  await db.insert(assistantQuestions).values({ id: questionId, userId, clearedAt: new Date() });
  await db.insert(assistantReviews).values({ questionId, verdict: "pass" });
  return questionId;
}

const gradeCount = (id: string) => db.$count(assistantReviews, eq(assistantReviews.questionId, id));

test("account deletion removes only the owner's billing links and notes", async () => {
  const owner = await billingFixture();
  const other = await billingFixture();

  await deleteAllByOwner(owner.userId, { userIdHash: hashUserId(owner.userId) });

  await expectBilling(owner, true);
  await expectBilling(other, false);
});

test("account deletion removes only the owner's grades even for cleared questions", async () => {
  const userId = testOwner();
  const question = await gradeAnswer(userId);
  const other = await gradeAnswer(testOwner());

  await deleteAllByOwner(userId, { userIdHash: hashUserId(userId) });

  expect(await gradeCount(question)).toBe(0);
  expect(await gradeCount(other)).toBe(1);
});

test("a review submitted after account deletion cannot restore a grade", async () => {
  const userId = testOwner();
  const id = randomUUID();
  await db.insert(assistantQuestions).values({ id, userId, question: "What changed?" });
  await deleteAllByOwner(userId, { userIdHash: hashUserId(userId) });

  await upsertReview(id, "minor");

  expect(await gradeCount(id)).toBe(0);
});

test("account deletion unlinks a purchase that commits while it waits for the order", async () => {
  const userId = testOwner();
  const paymentOrderId = await testOrder(userId);
  const id = randomUUID();
  let pending: Promise<PromiseSettledResult<void>[]> | undefined;
  try {
    await db.transaction(async (tx) => {
      await tx
        .select({ id: paymentOrders.id })
        .from(paymentOrders)
        .where(eq(paymentOrders.id, paymentOrderId))
        .for("update");
      pending = Promise.allSettled([deleteAllByOwner(userId, { userIdHash: hashUserId(userId) })]);
      await blockedPid(tx);
      await tx
        .insert(creditsLedger)
        .values({ id, userId, paymentOrderId, reason: "purchase", delta: 5 });
    });
  } catch (error) {
    await pending;
    throw error;
  }
  const [result] = (await pending)!;
  if (result?.status === "rejected") throw result.reason;

  const [row] = await db.select().from(creditsLedger).where(eq(creditsLedger.id, id));
  expect(row).toMatchObject({ userId: null, paymentOrderId, delta: 5 });
});

test.each(["purchase", "refund"])(
  "a %s webhook that read the order before deletion records no account ID",
  async (reason) => {
    const userId = testOwner();
    const id = await testOrder(userId);
    const order = (await findOrderById(id))!;
    expect(order.userId).toBe(userId);
    await deleteAllByOwner(userId, { userIdHash: hashUserId(userId) });

    const paymentRef = randomUUID();
    if (reason === "purchase") await recordPurchase(order, paymentRef);
    else await recordRefund(order, paymentRef, 2);

    const rows = await db.select().from(creditsLedger).where(eq(creditsLedger.paymentOrderId, id));
    expect(rows).toMatchObject([{ userId: null, reason, paymentRef }]);
  },
);

test("a report refund after account deletion leaves only the unlinked debit", async () => {
  const { userId, reportId } = await fixture();
  onTestFinished(async () => {
    await db.delete(creditsLedger).where(eq(creditsLedger.reportId, reportId));
  });
  await db.insert(creditsLedger).values({ userId, reportId, reason: "upload", delta: -1 });
  await deleteAllByOwner(userId, { userIdHash: hashUserId(userId) });

  await expect(refundReportCredit(reportId)).resolves.toBeUndefined();

  const rows = await db.select().from(creditsLedger).where(eq(creditsLedger.reportId, reportId));
  expect(rows).toMatchObject([{ userId: null, reason: "upload", delta: -1 }]);
});

test("the backfill removes billing links and grades only for previously deleted accounts", async () => {
  const owner = await billingFixture();
  const other = await billingFixture();
  const question = await gradeAnswer(owner.userId);
  const kept = await gradeAnswer(other.userId);
  const userIdHash = hashUserId(owner.userId);
  const [row] = await db.execute<{ hash: string }>(sql`
    select encode(sha256(convert_to(${owner.userId}, 'UTF8')), 'hex') as hash
  `);
  expect(row?.hash).toBe(userIdHash);
  await db.insert(deletionLog).values({
    userIdHash,
    scope: "account",
    counts: { profiles: 0, reports: 0, files: 0, questions: 1 },
  });

  const migration = new URL("./migrations/0035_unlink_deleted_accounts.sql", import.meta.url);
  const statements = readFileSync(migration, "utf8").split("--> statement-breakpoint");
  for (const statement of statements) {
    if (/^\s*(UPDATE|DELETE)\b/i.test(statement)) await db.execute(sql.raw(statement));
  }

  await expectBilling(owner, true);
  await expectBilling(other, false);
  expect(await gradeCount(question)).toBe(0);
  expect(await gradeCount(kept)).toBe(1);
});

const deletedGrantMessage = "This account is deleted. No credits were added.";

test("A pending grant adds no ledger row after deletion commits.", async () => {
  const userId = testOwner();
  const result = await race(userId, () => insertGrant(userId, 2, "Test"));
  expect(await db.$count(creditsLedger, eq(creditsLedger.userId, userId))).toBe(0);
  expect(result).toMatchObject({ status: "rejected", reason: { message: deletedGrantMessage } });
});

test("A grant for an already deleted account is rejected and adds no ledger row.", async () => {
  const userId = testOwner();
  await db.insert(deletionLog).values({
    userIdHash: hash(userId),
    scope: "account",
    counts: { profiles: 0, reports: 0, files: 0 },
  });
  await expect.soft(insertGrant(userId, 2, "Test")).rejects.toThrow(new Error(deletedGrantMessage));
  expect(await db.$count(creditsLedger, eq(creditsLedger.userId, userId))).toBe(0);
});

test.each(["report debit", "report refund", "question pack"] as const)(
  "A pending %s leaves the ledger unchanged after deletion commits.",
  async (kind) => {
    const { userId, reportId } = await fixture();
    await db.insert(creditsLedger).values({ userId, reason: "grant", delta: 2 });
    if (kind === "report refund") {
      await db.insert(creditsLedger).values({ userId, reportId, reason: "upload", delta: -1 });
    }
    const ledger = () =>
      db
        .select()
        .from(creditsLedger)
        .where(eq(creditsLedger.userId, userId))
        .orderBy(creditsLedger.id);
    const before = await ledger();
    await race(userId, async () => {
      if (kind === "report debit") return debitReportCredit(reportId);
      if (kind === "report refund") return refundReportCredit(reportId);
      return debitQuestionPack(userId, "Test", () => true);
    });
    expect(await ledger()).toEqual(before);
  },
);

test("A report save returns false when the profile is deleted before it writes.", async () => {
  const { userId, profileId, reportId } = await fixture();
  await cipherFor(userId);
  const transaction = db.transaction.bind(db);
  const spy = vi.spyOn(db, "transaction").mockImplementationOnce(async (callback, config) => {
    await deleteProfile(userId, profileId);
    return transaction(callback, config);
  });
  try {
    await expect(
      saveReportResult(reportId, {}, [{ reportId, rawName: "Test" }], [], []),
    ).resolves.toBe(false);
  } finally {
    spy.mockRestore();
  }
});

async function reportWithFile() {
  const owner = await fixture();
  const id = randomUUID();
  onTestFinished(async () => {
    await db.delete(reportFiles).where(eq(reportFiles.id, id));
    await db.delete(storageDeletions).where(eq(storageDeletions.storagePath, id));
  });
  await db.insert(reportFiles).values({
    id,
    reportId: owner.reportId,
    storagePath: id,
    mime: "application/pdf",
    size: 1,
  });
  return { ...owner, fileId: id };
}

async function blockedPid(tx: Tx, blocker = sql`pg_backend_pid()`, lock?: "advisory") {
  return vi.waitFor(
    async () => {
      const [row] = await tx.execute<{ pid: number }>(sql`
        select pid from pg_locks
        where not granted and ${blocker} = any(pg_blocking_pids(pid))
        ${lock ? sql`and locktype = ${lock}` : sql``}
      `);
      expect(row).toBeDefined();
      return row!.pid;
    },
    { interval: 10, timeout: 2000 },
  );
}

async function raceAfterWrite(
  target: typeof reports | typeof reportFiles | typeof profiles,
  first: () => Promise<unknown>,
  second: () => Promise<unknown>,
  lock?: "advisory",
) {
  let pending: Promise<PromiseSettledResult<unknown>[]> | undefined;
  const transaction = db.transaction.bind(db);
  const spy = vi.spyOn(db, "transaction").mockImplementationOnce((callback, config) =>
    transaction(async (tx) => {
      function pauseAfter<T extends unknown[], R>(execute: (...args: T) => Promise<R>) {
        return async (...args: T) => {
          const result = await execute(...args);
          pending = Promise.allSettled([second()]);
          await blockedPid(tx, undefined, lock);
          return result;
        };
      }

      const update = tx.update.bind(tx);
      tx.update = (table) => {
        const builder = update(table);
        if (Object.is(table, target)) {
          const set = builder.set.bind(builder);
          builder.set = (values) => {
            const query = set(values);
            query.execute = pauseAfter(query.execute);
            return query;
          };
        }
        return builder;
      };
      const remove = tx.delete.bind(tx);
      tx.delete = (table) => {
        const query = remove(table);
        if (Object.is(table, target)) {
          query.execute = pauseAfter(query.execute);
        }
        return query;
      };
      return callback(tx);
    }, config),
  );
  try {
    const [firstResult] = await Promise.allSettled([first()]);
    const secondResults = await pending;
    return [firstResult, ...(secondResults ?? [])];
  } finally {
    spy.mockRestore();
  }
}

test("A report save and profile deletion both finish without deadlocking.", async () => {
  const { userId, profileId, reportId, fileId } = await reportWithFile();
  await cipherFor(userId);
  const markers = [{ reportId, rawName: "Test" }];
  const labs = [{ id: fileId, labName: "Test" }];
  const results = await raceAfterWrite(
    reportFiles,
    () => saveReportResult(reportId, {}, markers, [], [], [], [], labs),
    () => deleteProfile(userId, profileId),
  );
  expect(results).toMatchObject([{ status: "fulfilled" }, { status: "fulfilled" }]);
});

/** Model a delete visiting the last heap row first while the competing scan visits it last. */
async function raceReportLocks(
  reportIds: string[],
  remove: () => Promise<unknown>,
  compete: () => Promise<unknown>,
) {
  let pending: Promise<PromiseSettledResult<unknown>[]> | undefined;
  const transaction = db.transaction.bind(db);
  const spy = vi.spyOn(db, "transaction").mockImplementationOnce((callback, config) =>
    transaction(async (tx) => {
      const deleteRows = tx.delete.bind(tx);
      tx.delete = (table) => {
        const query = deleteRows(table);
        const execute = query.execute;
        query.execute = async (...args) => {
          if (!pending) {
            await tx
              .select({ id: reports.id })
              .from(reports)
              .where(inArray(reports.id, reportIds))
              .orderBy(sql`ctid desc`)
              .limit(1)
              .for("update");
            pending = Promise.allSettled([compete()]);
            await blockedPid(tx);
          }
          return execute(...args);
        };
        return query;
      };
      return callback(tx);
    }, config),
  );
  try {
    const results = await Promise.allSettled([remove()]);
    results.push(...((await pending) ?? []));
    for (const result of results) {
      if (result.status === "rejected") throw result.reason;
    }
    expect(results).toHaveLength(2);
  } finally {
    spy.mockRestore();
  }
}

test("Sweeping old drafts and deleting one owner's drafts across two profiles finish without deadlocking.", async () => {
  const { userId, reportId } = await fixture();
  const profileId = randomUUID();
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    relation: "partner",
    name: "Test",
    ancestry: "unknown",
  });
  const createdAt = new Date("1900-01-01T00:00:00Z");
  const cutoff = new Date(createdAt.getTime() + 1);
  const otherId = randomUUID();
  await db.update(reports).set({ status: "draft", createdAt }).where(eq(reports.id, reportId));
  await db
    .insert(reports)
    .values({ id: otherId, profileId, sourceKind: "pdf", status: "draft", createdAt });
  const ids = [reportId, otherId];
  await raceReportLocks(
    ids,
    () => deleteDraftsCreatedBefore(userId, cutoff),
    () => deleteOldDrafts(cutoff),
  );
  expect(await db.$count(reports, inArray(reports.id, ids))).toBe(0);
});

test.each(["retention sweep", "owner draft deletion"])(
  "Account deletion finishes without deadlocking with %s.",
  async (kind) => {
    const { userId, reportId } = await reportWithFile();
    const createdAt = new Date("1900-01-01T00:00:00Z");
    const cutoff = new Date(createdAt.getTime() + 1);
    await db.update(reports).set({ status: "draft", createdAt }).where(eq(reports.id, reportId));
    const sweep = kind === "retention sweep";
    const results = await raceAfterWrite(
      reportFiles,
      () => deleteAllByOwner(userId, { userIdHash: hash(userId) }),
      () => (sweep ? deleteOldDrafts(cutoff) : deleteDraftsCreatedBefore(userId, cutoff)),
    );
    expect(results).toMatchObject([
      { status: "fulfilled" },
      sweep ? { status: "fulfilled" } : { status: "rejected", reason: { status: 401 } },
    ]);
  },
);

test("A report save does not deadlock with account deletion.", async () => {
  const { userId, reportId } = await fixture();
  await cipherFor(userId);
  const lab = randomUUID();
  const film = randomUUID();
  onTestFinished(async () => {
    await db.delete(reportFiles).where(eq(reportFiles.reportId, reportId));
    await db.delete(storageDeletions).where(inArray(storageDeletions.storagePath, [lab, film]));
  });
  await db.insert(reportFiles).values([
    { id: lab, reportId, storagePath: lab, mime: "application/pdf", size: 1, pageIndex: 0 },
    { id: film, reportId, storagePath: film, mime: "image/jpeg", size: 1, pageIndex: 1 },
  ]);

  type Saved = Awaited<ReturnType<typeof saveReportResult>>;
  let pending: Promise<PromiseSettledResult<Saved>[]> | undefined;
  const deletion = db.transaction(async (tx) => {
    await lockUserCredits(tx, userId);
    await tx.select().from(reportFiles).where(eq(reportFiles.id, film)).for("update");
    const study = {
      reportId,
      kind: "xray" as const,
      reportFileId: lab,
      filmFileId: film,
      pageIndex: 0,
    };
    pending = Promise.allSettled([
      saveReportResult(
        reportId,
        { birth: { dateOfBirth: "1990-04-12", approximate: true } },
        [],
        [],
        [],
        [{ study, measurements: [] }],
        [],
        [{ id: lab, labName: "Test" }],
      ),
    ]);
    await vi.waitFor(
      async () => {
        const waiting = await tx.execute(sql`
        select 1 from pg_locks
        where not granted and pg_backend_pid() = any(pg_blocking_pids(pid))
      `);
        expect(waiting.length).toBeGreaterThan(0);
      },
      { interval: 10, timeout: 2000 },
    );
    await tx.delete(reportFiles).where(eq(reportFiles.reportId, reportId));
    await tx.insert(deletionLog).values({
      userIdHash: hash(userId),
      scope: "account",
      counts: { profiles: 1, reports: 1, files: 2 },
    });
  });

  const results = await Promise.allSettled([deletion]);
  const saves = await pending;
  expect(results).toMatchObject([{ status: "fulfilled" }]);
  expect(saves).toMatchObject([{ status: "fulfilled", value: false }]);
  expect(await db.$count(studies, eq(studies.reportId, reportId))).toBe(0);
  expect(await db.$count(reportFiles, eq(reportFiles.reportId, reportId))).toBe(0);
});

test("A pending draft creates neither report nor file after deletion commits.", async () => {
  const { userId, profileId } = await fixture();
  await cipherFor(userId);
  const id = randomUUID();
  onTestFinished(async () => {
    await db.delete(reportFiles).where(eq(reportFiles.reportId, id));
    await db.delete(storageDeletions).where(eq(storageDeletions.storagePath, id));
  });
  await race(userId, () =>
    insertDraftReport(
      userId,
      { id, profileId, sourceKind: "pdf" },
      [{ storagePath: id, mime: "application/pdf", size: 1, pageIndex: 0, name: "test.pdf" }],
      () => {},
    ),
  );
  expect(await db.$count(reports, eq(reports.id, id))).toBe(0);
  expect(await db.$count(reportFiles, eq(reportFiles.reportId, id))).toBe(0);
});

test.each(["charged", "uncharged"])(
  "A pending %s assistant question writes nothing after deletion commits.",
  async (kind) => {
    const { userId, profileId } = await fixture();
    await cipherFor(userId);
    const row = { userId, profileId, question: "Test?", answer: { sentences: [] } };
    await race(userId, () => insertQuestion(row, kind === "charged" ? () => true : undefined));
    expect(await db.$count(assistantQuestions, eq(assistantQuestions.userId, userId))).toBe(0);
  },
);

test("A completed call keeps its usage without question or answer text after account deletion.", async () => {
  const { userId, profileId, reportId } = await fixture();
  await deleteAllByOwner(userId, { userIdHash: hash(userId) });
  const usage = {
    model: "test",
    inputTokens: 20,
    outputTokens: 5,
    cachedInputTokens: 0,
    cacheWriteTokens: 0,
  };
  await insertClearedQuestion({
    userId,
    profileId,
    focusReportId: reportId,
    question: "Test?",
    answer: { sentences: [{ text: "Test answer.", cites: [] }] },
    usage,
    costCents: 0.25,
  });
  const rows = await db
    .select()
    .from(assistantQuestions)
    .where(eq(assistantQuestions.userId, userId));
  expect(rows).toMatchObject([
    {
      question: null,
      answer: null,
      profileId: null,
      focusReportId: null,
      charged: false,
      clearedAt: expect.any(Date),
      usage,
      costCents: 0.25,
    },
  ]);
  expect(await db.$count(userKeys, eq(userKeys.userId, userId))).toBe(0);
});

test("A pending first encryption key is never stored after deletion commits.", async () => {
  const userId = testOwner();
  await race(userId, () => cipherFor(userId));
  expect(await db.$count(userKeys, eq(userKeys.userId, userId))).toBe(0);
});

test.each(["self", "family"])(
  "A pending %s profile cannot recreate data after deletion.",
  async (kind) => {
    const userId = testOwner();
    await cipherFor(userId);
    await race(userId, async () => {
      if (kind === "self") return insertSelfProfileIfMissing(userId, "Test");
      return insertProfile(userId, { name: "Test", relation: "partner", ancestry: "unknown" });
    });
    expect(await db.$count(profiles, eq(profiles.ownerUserId, userId))).toBe(0);
  },
);

test("A pending consent cannot recreate data after deletion.", async () => {
  const userId = testOwner();
  await race(userId, () => insertConsents(userId, ["terms"], "2026-10-15", null));
  expect(await db.$count(consentRecords, eq(consentRecords.userId, userId))).toBe(0);
});

test("A pending payment order cannot recreate data after deletion.", async () => {
  const userId = testOwner();
  await race(userId, () =>
    insertOrder({ id: randomUUID(), userId, packId: "pack_1", credits: 1, amount: 4900 }),
  );
  expect(await db.$count(paymentOrders, eq(paymentOrders.userId, userId))).toBe(0);
});

test.each(["failed", "draft"] as const)(
  "A pending queue request leaves a %s report unchanged after deletion.",
  async (status) => {
    const { userId, reportId } = await fixture();
    await db.update(reports).set({ status }).where(eq(reports.id, reportId));
    await race(userId, () =>
      status === "failed"
        ? requeueFailedReport(userId, reportId, () => {})
        : queueDraftReport(userId, reportId),
    );
    expect(await db.$count(jobs, eq(jobs.userId, userId))).toBe(0);
    const [report] = await db
      .select({ status: reports.status })
      .from(reports)
      .where(eq(reports.id, reportId));
    expect(report?.status).toBe(status);
  },
);

test.each(["queued", "paused"] as const)(
  "Deleting a charged %s report restores the credit and removes the job.",
  async (status) => {
    const { userId, reportId } = await fixture();
    await insertGrant(userId, 1, "Test");
    expect(await debitReportCredit(reportId)).toBe(true);
    await db.update(reports).set({ status }).where(eq(reports.id, reportId));
    await db.insert(jobs).values({
      userId,
      kind: "process_report",
      payload: { userId, reportId },
      status: status === "paused" ? "paused_budget" : "queued",
    });

    expect(await deleteReport(userId, reportId)).toEqual({ deletedCount: 1 });
    expect(await db.$count(jobs, eq(jobs.userId, userId))).toBe(0);
    expect(await findBalance(userId)).toBe(1);
    expect(await refundCount(reportId)).toBe(1);
  },
);

test("Deleting a failed report with an outstanding debit restores the credit.", async () => {
  const { userId, reportId } = await fixture();
  await insertGrant(userId, 1, "Test");
  expect(await debitReportCredit(reportId)).toBe(true);
  await db.update(reports).set({ status: "failed" }).where(eq(reports.id, reportId));

  expect(await deleteReport(userId, reportId)).toEqual({ deletedCount: 1 });
  expect(await findBalance(userId)).toBe(1);
  expect(await refundCount(reportId)).toBe(1);
});

function refundCount(reportId: string) {
  return db.$count(
    creditsLedger,
    and(eq(creditsLedger.reportId, reportId), eq(creditsLedger.reason, "refund")),
  );
}

test.each(["done", "failed", "draft", "queued", "paused"] as const)(
  "Deleting a %s report leaves its settled ledger unchanged.",
  async (status) => {
    const { userId, reportId } = await fixture();
    await insertGrant(userId, 1, "Test");
    expect(await debitReportCredit(reportId)).toBe(true);
    await db.update(reports).set({ status }).where(eq(reports.id, reportId));
    if (status === "failed" || status === "queued" || status === "paused") {
      await db.insert(creditsLedger).values({ userId, reportId, reason: "refund", delta: 1 });
    }
    const ledger = () =>
      db
        .select()
        .from(creditsLedger)
        .where(eq(creditsLedger.userId, userId))
        .orderBy(creditsLedger.id);
    const before = await ledger();
    expect(await deleteReport(userId, reportId)).toEqual({ deletedCount: 1 });
    expect(await ledger()).toEqual(before);
  },
);

test("A debit waiting for report deletion takes no credit after the deletion commits.", async () => {
  const { userId, reportId } = await fixture();
  await insertGrant(userId, 1, "Test");
  const results = await raceAfterWrite(
    reports,
    () => deleteReport(userId, reportId),
    () => debitReportCredit(reportId),
    "advisory",
  );
  expect(results).toMatchObject([
    { status: "fulfilled", value: { deletedCount: 1 } },
    { status: "fulfilled" },
  ]);
  expect(await db.$count(creditsLedger, eq(creditsLedger.reportId, reportId))).toBe(0);
  expect(results[1]).toMatchObject({ value: "deleted" });
});

test.each(["paused", "processing"] as const)(
  "Deleting a profile refunds a %s report before its job resumes.",
  async (status) => {
    const { userId, profileId, reportId } = await fixture();
    await insertGrant(userId, 1, "Test");
    expect(await debitReportCredit(reportId)).toBe(true);
    await db.update(reports).set({ status }).where(eq(reports.id, reportId));
    const payload = { userId, reportId };
    await db.insert(jobs).values({
      userId,
      kind: "process_report",
      payload,
      status: status === "paused" ? "paused_budget" : "queued",
      attempts: 1,
      runAfter: new Date(Date.now() + 60_000),
    });

    await deleteProfile(userId, profileId);
    expect(await findBalance(userId)).toBe(1);
    expect(await refundCount(reportId)).toBe(1);

    await handleProcessReport(payload, reportUsage());
    expect(await findBalance(userId)).toBe(1);
    expect(await refundCount(reportId)).toBe(1);
  },
);

test("Deleting a profile refunds an abandoned processing report exactly once.", async () => {
  const { userId, profileId, reportId } = await fixture();
  await insertGrant(userId, 1, "Test");
  expect(await debitReportCredit(reportId)).toBe(true);
  await db.update(reports).set({ status: "processing" }).where(eq(reports.id, reportId));
  await db.insert(jobs).values({
    userId,
    kind: "process_report",
    payload: { userId, reportId },
    status: "failed",
    attempts: 3,
  });

  await deleteProfile(userId, profileId);
  expect(await findBalance(userId)).toBe(1);
  expect(await refundCount(reportId)).toBe(1);

  await refundReportCredit(reportId);
  expect(await findBalance(userId)).toBe(1);
  expect(await refundCount(reportId)).toBe(1);
});

async function runningReportAtBudgetCap() {
  const { userId, profileId, reportId } = await fixture();
  await insertGrant(userId, 1, "Test");
  expect(await debitReportCredit(reportId)).toBe(true);
  await db.update(reports).set({ status: "processing" }).where(eq(reports.id, reportId));
  const [job] = await db
    .insert(jobs)
    .values({ userId, kind: "process_report", payload: { userId, reportId }, status: "running" })
    .returning();

  await db.insert(jobs).values({
    userId,
    kind: "process_report",
    payload: { userId, reportId: randomUUID() },
    status: "done",
    inputTokens: 0,
    outputTokens: env.CLAUDE_MONTHLY_CAP_CENTS * 1000,
  });

  return { userId, profileId, reportId, job: job! };
}

test("Parking a running job after profile deletion refunds the report credit exactly once.", async () => {
  const { userId, profileId, reportId, job } = await runningReportAtBudgetCap();
  await deleteProfile(userId, profileId);
  expect(await findBalance(userId)).toBe(0);
  expect(await parkIfOverBudget(job)).toBe(true);
  expect(await findBalance(userId)).toBe(1);
  expect(await refundCount(reportId)).toBe(1);
});

test("Parking a running job during profile deletion refunds the report credit exactly once.", async () => {
  const { userId, profileId, reportId, job } = await runningReportAtBudgetCap();
  await cipherFor(userId);
  const results = await raceAfterWrite(
    profiles,
    () => deleteProfile(userId, profileId),
    () => parkIfOverBudget(job),
  );

  expect(results).toMatchObject([{ status: "fulfilled" }, { status: "fulfilled", value: true }]);
  expect(await findBalance(userId)).toBe(1);
  expect(await refundCount(reportId)).toBe(1);
});

test("A job refunds a previous debit when profile deletion removed the report before retry.", async () => {
  const { userId, profileId, reportId } = await fixture();
  await insertGrant(userId, 1, "Test");
  expect(await debitReportCredit(reportId)).toBe(true);
  await deleteProfile(userId, profileId);

  await expect(handleProcessReport({ userId, reportId }, reportUsage())).resolves.toBeUndefined();
  expect(await findBalance(userId)).toBe(1);
  expect(await refundCount(reportId)).toBe(1);
});

test("Rereading a completed report never refunds its debit when deletion interrupts the download.", async () => {
  const { userId, profileId, reportId, image, download } = await film();
  await db.update(jobs).set({ status: "done" }).where(eq(jobs.userId, userId));
  expect(await debitReportCredit(reportId)).toBe(true);
  await db.update(reports).set({ status: "done" }).where(eq(reports.id, reportId));
  download.mockImplementationOnce(async () => {
    await deleteProfile(userId, profileId);
    return image;
  });

  expect(await processReport(reportId, reportUsage())).toBe(false);
  expect(await db.$count(reports, eq(reports.id, reportId))).toBe(0);
  expect(await refundCount(reportId)).toBe(0);
  expect(await findBalance(userId)).toBe(0);
});

test("A completed report keeps its debit when deletion interrupts a reread with no job.", async () => {
  const read = await film();
  await db.delete(jobs).where(eq(jobs.userId, read.userId));
  await expectRereadWithoutRefund(read);
});

test("A done job supersedes a failed job when deletion interrupts a reread.", async () => {
  const read = await film();
  const { userId, payload } = read;
  await db.delete(jobs).where(eq(jobs.userId, userId));
  const job = { userId, kind: "process_report", payload };
  await db.insert(jobs).values([
    { ...job, status: "failed", createdAt: new Date(Date.now() - 60_000) },
    { ...job, status: "done", createdAt: new Date() },
  ]);
  await expectRereadWithoutRefund(read);
});

async function expectRereadWithoutRefund(read: Awaited<ReturnType<typeof film>>) {
  const { userId, profileId, reportId, image, download } = read;
  expect(await debitReportCredit(reportId)).toBe(true);
  await db.update(reports).set({ status: "done" }).where(eq(reports.id, reportId));
  download.mockImplementationOnce(async () => {
    const [report] = await db
      .select({ status: reports.status })
      .from(reports)
      .where(eq(reports.id, reportId));
    expect(report?.status).toBe("processing");
    await deleteProfile(userId, profileId);
    return image;
  });

  expect(await processReport(reportId, reportUsage())).toBe(false);
  expect(await db.$count(reports, eq(reports.id, reportId))).toBe(0);
  expect(await refundCount(reportId)).toBe(0);
  expect(await findBalance(userId)).toBe(0);
}

async function film() {
  const { userId, profileId, reportId } = await fixture();
  const payload = { userId, reportId };
  const image = await sharp({ create: { width: 20, height: 20, channels: 3, background: "white" } })
    .jpeg()
    .toBuffer();
  const download = vi.spyOn(storage, "download").mockResolvedValue(image);
  onTestFinished(async () => {
    download.mockRestore();
    await db.delete(reportFiles).where(eq(reportFiles.reportId, reportId));
    await db.delete(storageDeletions).where(eq(storageDeletions.storagePath, reportId));
  });
  await db.insert(reportFiles).values({
    reportId,
    storagePath: reportId,
    mime: "image/jpeg",
    size: image.length,
    pageClasses: ["raw_image"],
  });
  await db.insert(creditsLedger).values({ userId, reason: "grant", delta: 1 });
  await db.insert(jobs).values({ userId, payload, kind: "process_report", status: "running" });
  return { userId, profileId, reportId, payload, image, download };
}

test.each(["during download", "before the save transaction"])(
  "The job refunds a film read when the profile is deleted %s.",
  async (timing) => {
    const { userId, profileId, reportId, payload, image, download } = await film();
    download.mockImplementationOnce(async () => {
      expect(await findBalance(userId)).toBe(0);
      if (timing === "during download") {
        await deleteProfile(userId, profileId);
      } else {
        const transaction = db.transaction.bind(db);
        const spy = vi.spyOn(db, "transaction").mockImplementationOnce(async (callback, config) => {
          await deleteProfile(userId, profileId);
          return transaction(callback, config);
        });
        onTestFinished(() => spy.mockRestore());
      }
      return image;
    });

    await expect(handleProcessReport(payload, reportUsage())).resolves.toBeUndefined();
    expect(await db.$count(reports, eq(reports.id, reportId))).toBe(0);
    expect(await findBalance(userId)).toBe(1);
  },
);

test("The job finishes without recreating data when account deletion commits during download.", async () => {
  const { userId, profileId, reportId, payload, image, download } = await film();
  const userIdHash = hash(userId);
  let ledgerIds: string[] = [];
  onTestFinished(async () => {
    await db.delete(creditsLedger).where(inArray(creditsLedger.id, ledgerIds));
  });
  download.mockImplementationOnce(async () => {
    const rows = await db
      .select({ id: creditsLedger.id })
      .from(creditsLedger)
      .where(eq(creditsLedger.userId, userId));
    ledgerIds = rows.map((row) => row.id);
    await deleteAllByOwner(userId, { userIdHash });
    return image;
  });
  await expect(handleProcessReport(payload, reportUsage())).resolves.toBeUndefined();

  expect(download).toHaveBeenCalledTimes(1);
  expect(await db.$count(deletionLog, eq(deletionLog.userIdHash, userIdHash))).toBe(1);
  expect(await db.$count(profiles, eq(profiles.ownerUserId, userId))).toBe(0);
  expect(await db.$count(reports, eq(reports.profileId, profileId))).toBe(0);
  expect(await db.$count(reportFiles, eq(reportFiles.reportId, reportId))).toBe(0);
  expect(await db.$count(userKeys, eq(userKeys.userId, userId))).toBe(0);
  expect(await db.$count(jobs, eq(jobs.userId, userId))).toBe(0);
  expect(await db.$count(creditsLedger, eq(creditsLedger.userId, userId))).toBe(0);
  const ledger = await db
    .select({ reason: creditsLedger.reason, userId: creditsLedger.userId })
    .from(creditsLedger)
    .where(or(inArray(creditsLedger.id, ledgerIds), eq(creditsLedger.reportId, reportId)));
  expect(ledger.every((row) => row.userId === null)).toBe(true);
  expect(ledger.map((row) => row.reason).sort()).toEqual(["grant", "upload"]);
});

async function groupedReport() {
  const owner = await fixture();
  const cipher = await cipherFor(owner.userId);
  const episodeId = randomUUID();
  await db.insert(episodes).values({
    id: episodeId,
    profileId: owner.profileId,
    name: cipher.encrypt("Test"),
    startedOn: "2025-01-01",
  });
  await db.update(reports).set({ status: "done", episodeId }).where(eq(reports.id, owner.reportId));
  return { ...owner, episodeId };
}

/** Hold the report so the profile cascade queues first and the episode deletion queues behind it. */
async function raceEpisodeDeletion() {
  const { userId, profileId, reportId, episodeId } = await groupedReport();
  const pending: Promise<PromiseSettledResult<void>[]>[] = [];
  let results;
  try {
    await db.transaction(async (tx) => {
      await tx
        .select({ id: reports.id })
        .from(reports)
        .where(eq(reports.id, reportId))
        .for("update");
      pending.push(Promise.allSettled([deleteProfile(userId, profileId)]));
      const profilePid = await blockedPid(tx);
      pending.push(Promise.allSettled([deleteEpisode(userId, episodeId)]));
      await blockedPid(tx, sql`${profilePid}::int`);
    });
  } finally {
    results = await Promise.all(pending);
  }
  return results.flat();
}

test("Profile and episode deletion finish without deadlocking over a grouped report.", async () => {
  expect(await raceEpisodeDeletion()).toMatchObject([
    { status: "fulfilled" },
    { status: "fulfilled" },
  ]);
});

test("Creating an episode from two reports and deleting their old episode finish without deadlocking.", async () => {
  const { userId, profileId, reportId, episodeId } = await groupedReport();
  const otherId = randomUUID();
  await db
    .insert(reports)
    .values({ id: otherId, profileId, sourceKind: "pdf", status: "done", episodeId });
  const ids = [reportId, otherId];
  await raceReportLocks(
    ids,
    () => deleteEpisode(userId, episodeId),
    () => insertEpisode({ profileId, name: "New", note: null, startedOn: "2025-01-01" }, ids),
  );
  const remaining = await db
    .select({ id: episodes.id })
    .from(episodes)
    .where(eq(episodes.profileId, profileId));
  expect(remaining).toHaveLength(1);
  expect(await db.$count(reports, eq(reports.episodeId, remaining[0]!.id))).toBe(2);
});

test("Ungrouping a report and deleting its episode finish without deadlocking.", async () => {
  const { userId, reportId, episodeId } = await groupedReport();
  const results = await raceAfterWrite(
    reports,
    () => setReportEpisode(userId, reportId, null),
    () => deleteEpisode(userId, episodeId),
  );
  expect(results).toMatchObject([{ status: "fulfilled" }, { status: "fulfilled" }]);
});

test("Assigning a report to an episode waits for the account lock.", async () => {
  const { userId, profileId, episodeId } = await groupedReport();
  const id = randomUUID();
  await db.insert(reports).values({ id, profileId, sourceKind: "pdf", status: "done" });
  await race(userId, () => setReportEpisode(userId, id, episodeId), true);
  const [report] = await db
    .select({ episodeId: reports.episodeId })
    .from(reports)
    .where(eq(reports.id, id));
  expect(report?.episodeId).toBe(episodeId);
});

test.each(["detector", "user"] as const)(
  "A %s link waits for the account lock.",
  async (createdBy) => {
    const { userId, profileId, reportId } = await fixture();
    const laterReportId = randomUUID();
    await db.update(reports).set({ status: "done" }).where(eq(reports.id, reportId));
    await db
      .insert(reports)
      .values({ id: laterReportId, profileId, sourceKind: "pdf", status: "done" });
    const link = { earlierReportId: reportId, laterReportId, kind: "repeat" as const };
    await race(
      userId,
      () =>
        createdBy === "detector"
          ? insertDetectedLinks(userId, [link])
          : upsertUserLink(userId, link),
      true,
    );
    const rows = await db
      .select()
      .from(reportLinks)
      .where(eq(reportLinks.laterReportId, laterReportId));
    expect(rows).toMatchObject([{ ...link, createdBy }]);
  },
);

test.each(["run", "fail", "pause"])(
  "a competing save protects a finished report from a late %s",
  async (action) => {
    const { userId, reportId, payload, download } = await film();
    await cipherFor(userId);
    await debitReportCredit(reportId);
    let pending: Promise<void> | undefined;
    await db.transaction(async (tx) => {
      await lockUserCredits(tx, userId);
      await tx.update(reports).set({ status: "done" }).where(eq(reports.id, reportId));
      pending =
        action === "run"
          ? handleProcessReport(payload, reportUsage())
          : action === "fail"
            ? failProcessReport(payload, new Error("Stopped"))
            : pauseProcessReport(payload);
      await blockedPid(tx);
    });
    await pending;
    expect(download).not.toHaveBeenCalled();
    const [report] = await db.select().from(reports).where(eq(reports.id, reportId));
    expect(report?.status).toBe("done");
    expect(await findBalance(userId)).toBe(0);
    expect(await refundCount(reportId)).toBe(0);
  },
);

test("a rerun skips a finished report even without an upload debit", async () => {
  const { userId, reportId, payload, download } = await film();
  await db.update(reports).set({ status: "done" }).where(eq(reports.id, reportId));
  await handleProcessReport(payload, reportUsage());
  expect(download).not.toHaveBeenCalled();
  expect(await findBalance(userId)).toBe(1);
});

test("parking after deletion starts its unfinished scan restores the credit before resume", async () => {
  const { userId, profileId, reportId, job } = await runningReportAtBudgetCap();
  await cipherFor(userId);
  const draft = randomUUID();
  await db.insert(reports).values({ id: draft, profileId, sourceKind: "pdf", status: "draft" });
  let deleting: Promise<void> | undefined;
  let parking: Promise<boolean> | undefined;
  await db.transaction(async (tx) => {
    await tx.select().from(reports).where(eq(reports.id, draft)).for("update");
    deleting = deleteProfile(userId, profileId);
    const pid = await blockedPid(tx);
    let finished = false;
    parking = parkIfOverBudget(job).finally(() => {
      finished = true;
    });
    await vi.waitFor(async () => {
      const waiting = await tx.execute(sql`
        select pid from pg_locks where not granted and locktype = 'advisory'
        and ${pid}::int = any(pg_blocking_pids(pid))
      `);
      expect(finished || waiting.length > 0).toBe(true);
    });
  });
  await deleting;
  expect(await parking).toBe(true);
  expect(await findBalance(userId)).toBe(1);
  expect(await refundCount(reportId)).toBe(1);
});
