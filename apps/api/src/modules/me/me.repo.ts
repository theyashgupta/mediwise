import type { AssistantAnswer, Narrative } from "@mediwise/shared";
import { and, asc, count, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { lockUserCredits, type Tx } from "../../db/deleted-accounts.js";
import { isSelfOf } from "../../db/fragments.js";
import {
  assistantQuestions,
  assistantReviews,
  type CachedSentences,
  type ReportTranslations,
  clearedQuestion,
  consentRecords,
  creditsLedger,
  deletionLog,
  episodes,
  findings,
  followUps,
  jobs,
  paymentOrders,
  profiles,
  reportFiles,
  reportLinks,
  reportMarkers,
  reports,
  reportShareOpens,
  reportShares,
  studies,
  studyMeasurements,
  userKeys,
} from "../../db/schema.js";
import { type Cipher, cipherFor, forgetUserKey } from "../../db/user-keys.js";

const ownedProfileIds = (tx: Tx, ownerUserId: string) =>
  tx.select({ id: profiles.id }).from(profiles).where(eq(profiles.ownerUserId, ownerUserId));

const ownedReportIds = (tx: Tx, ownerUserId: string) =>
  tx
    .select({ id: reports.id })
    .from(reports)
    .where(inArray(reports.profileId, ownedProfileIds(tx, ownerUserId)));

export async function findSelfName(ownerUserId: string) {
  const [row] = await db
    .select({ name: profiles.name })
    .from(profiles)
    .where(isSelfOf(ownerUserId));
  return row && (await cipherFor(ownerUserId)).decrypt(row.name);
}

export async function updateSelfName(ownerUserId: string, name: string) {
  const cipher = await cipherFor(ownerUserId);
  const [row] = await db
    .update(profiles)
    .set({ name: cipher.encrypt(name) })
    .where(isSelfOf(ownerUserId))
    .returning({ name: profiles.name });
  return row && cipher.decrypt(row.name);
}

async function listFilesByOwner(tx: Tx, ownerUserId: string, cipher: Cipher, withFiles: boolean) {
  if (!withFiles) return [];
  const rows = await tx
    .select({
      reportId: reportFiles.reportId,
      path: reportFiles.storagePath,
      name: reportFiles.name,
    })
    .from(reportFiles)
    .where(inArray(reportFiles.reportId, ownedReportIds(tx, ownerUserId)))
    .orderBy(asc(reportFiles.reportId), asc(reportFiles.pageIndex));
  return rows.map((row) => ({ ...row, name: cipher.decrypt(row.name) }));
}

/**
 * Count files before cascading profile deletion.
 *
 * @remarks
 * Lock orders before clearing the ledger so concurrent webhooks cannot restore an account ID.
 * Match pre-0031 jobs by report because they lack user IDs.
 */
export async function deleteAllByOwner(ownerUserId: string, log: { userIdHash: string }) {
  await db.transaction(async (tx) => {
    await lockUserCredits(tx, ownerUserId);
    await tx
      .update(paymentOrders)
      .set({ userId: null })
      .where(eq(paymentOrders.userId, ownerUserId));
    await tx
      .update(creditsLedger)
      .set({ userId: null, note: null })
      .where(eq(creditsLedger.userId, ownerUserId));
    const ownedProfiles = await tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.ownerUserId, ownerUserId))
      .for("update");
    const owned = await tx
      .select({ id: reports.id })
      .from(reports)
      .where(inArray(reports.profileId, ownedProfileIds(tx, ownerUserId)))
      .for("update");
    const ids = owned.map((row) => row.id);
    const [questionCount] = await tx
      .select({ total: count() })
      .from(assistantQuestions)
      .where(eq(assistantQuestions.userId, ownerUserId));
    const [consentCount] = await tx
      .select({ total: count() })
      .from(consentRecords)
      .where(eq(consentRecords.userId, ownerUserId));
    const ownedJobs = or(
      eq(jobs.userId, ownerUserId),
      eq(sql`${jobs.payload}->>'userId'`, ownerUserId),
      inArray(sql`${jobs.payload}->>'reportId'`, ids),
    );
    const unused = and(isNull(jobs.usage), isNull(jobs.inputTokens), isNull(jobs.outputTokens));
    await tx.delete(jobs).where(and(ownedJobs, unused));
    await tx
      .update(jobs)
      .set({
        id: sql`default`,
        userId: null,
        payload: {},
        error: null,
        status: sql`case when ${jobs.status} = 'done' then ${jobs.status} else 'failed' end`,
      })
      .where(ownedJobs);
    const files = await tx
      .delete(reportFiles)
      .where(inArray(reportFiles.reportId, ownedReportIds(tx, ownerUserId)));
    await tx.delete(profiles).where(eq(profiles.ownerUserId, ownerUserId));
    await tx.delete(consentRecords).where(eq(consentRecords.userId, ownerUserId));
    await tx
      .update(assistantQuestions)
      .set(clearedQuestion)
      .where(and(eq(assistantQuestions.userId, ownerUserId), isNull(assistantQuestions.clearedAt)));
    const questions = tx
      .select({ id: assistantQuestions.id })
      .from(assistantQuestions)
      .where(eq(assistantQuestions.userId, ownerUserId));
    await tx.delete(assistantReviews).where(inArray(assistantReviews.questionId, questions));
    await tx.delete(userKeys).where(eq(userKeys.userId, ownerUserId));
    await tx.insert(deletionLog).values({
      userIdHash: log.userIdHash,
      scope: "account",
      counts: {
        profiles: ownedProfiles.length,
        reports: ids.length,
        files: files.count,
        questions: questionCount?.total ?? 0,
        consents: consentCount?.total ?? 0,
      },
    });
  });
  forgetUserKey(ownerUserId);
}

async function exportReportDetails(tx: Tx, ownerUserId: string, cipher: Cipher) {
  const reportIds = ownedReportIds(tx, ownerUserId);
  const studyIds = tx
    .select({ id: studies.id })
    .from(studies)
    .where(inArray(studies.reportId, reportIds));
  const fileRows = await tx
    .select({
      id: reportFiles.id,
      reportId: reportFiles.reportId,
      mime: reportFiles.mime,
      size: reportFiles.size,
      pageIndex: reportFiles.pageIndex,
      name: reportFiles.name,
      pageClasses: reportFiles.pageClasses,
      skipReason: reportFiles.skipReason,
      labName: reportFiles.labName,
    })
    .from(reportFiles)
    .where(inArray(reportFiles.reportId, reportIds));
  const studyRows = await tx.select().from(studies).where(inArray(studies.reportId, reportIds));
  const measurements = await tx
    .select()
    .from(studyMeasurements)
    .where(inArray(studyMeasurements.studyId, studyIds));
  const findingRows = await tx.select().from(findings).where(inArray(findings.reportId, reportIds));
  const links = await tx
    .select()
    .from(reportLinks)
    .where(
      and(
        inArray(reportLinks.earlierReportId, reportIds),
        inArray(reportLinks.laterReportId, reportIds),
      ),
    );
  const followUpRows = await tx
    .select()
    .from(followUps)
    .where(inArray(followUps.reportId, reportIds));
  return {
    reportFiles: fileRows.map((row) => ({ ...row, name: cipher.decrypt(row.name) })),
    studies: studyRows,
    studyMeasurements: measurements,
    findings: findingRows.map((row) => ({
      ...row,
      title: cipher.decrypt(row.title),
      body: cipher.decrypt(row.body),
    })),
    reportLinks: links,
    followUps: followUpRows,
  };
}

async function exportShares(tx: Tx, ownerUserId: string) {
  const owned = inArray(reportShares.reportId, ownedReportIds(tx, ownerUserId));
  const shareIds = tx.select({ id: reportShares.id }).from(reportShares).where(owned);
  const shares = await tx
    .select({
      id: reportShares.id,
      reportId: reportShares.reportId,
      expiresAt: reportShares.expiresAt,
      endedAt: reportShares.endedAt,
      createdAt: reportShares.createdAt,
    })
    .from(reportShares)
    .where(owned);
  const shareOpens = await tx
    .select()
    .from(reportShareOpens)
    .where(inArray(reportShareOpens.shareId, shareIds));
  return { shares, shareOpens };
}

async function exportBilling(tx: Tx, ownerUserId: string) {
  const credits = await tx
    .select({
      id: creditsLedger.id,
      delta: creditsLedger.delta,
      reason: creditsLedger.reason,
      reportId: creditsLedger.reportId,
      paymentOrderId: creditsLedger.paymentOrderId,
      paymentRef: creditsLedger.paymentRef,
      createdAt: creditsLedger.createdAt,
    })
    .from(creditsLedger)
    .where(eq(creditsLedger.userId, ownerUserId));
  const payments = await tx
    .select({
      id: paymentOrders.id,
      packId: paymentOrders.packId,
      credits: paymentOrders.credits,
      amount: paymentOrders.amount,
      providerPaymentId: paymentOrders.providerPaymentId,
      status: paymentOrders.status,
      paidAt: paymentOrders.paidAt,
      createdAt: paymentOrders.createdAt,
    })
    .from(paymentOrders)
    .where(eq(paymentOrders.userId, ownerUserId));
  return { credits, payments };
}

async function exportHealthRecords(tx: Tx, ownerUserId: string, cipher: Cipher) {
  const profileIds = ownedProfileIds(tx, ownerUserId);
  const profileRows = await tx.select().from(profiles).where(eq(profiles.ownerUserId, ownerUserId));
  const episodeRows = await tx
    .select()
    .from(episodes)
    .where(inArray(episodes.profileId, profileIds));
  const reportRows = await tx.select().from(reports).where(inArray(reports.profileId, profileIds));
  const markerRows = await tx
    .select()
    .from(reportMarkers)
    .where(inArray(reportMarkers.reportId, ownedReportIds(tx, ownerUserId)));
  return {
    profiles: profileRows.map((row) => ({
      ...row,
      name: cipher.decrypt(row.name),
      dateOfBirth: cipher.decrypt(row.dateOfBirth),
      yearReviewIntro: cipher.decryptJson<CachedSentences>(row.yearReviewIntro),
    })),
    episodes: episodeRows.map((row) => ({
      ...row,
      name: cipher.decrypt(row.name),
      note: cipher.decrypt(row.note),
      summary: cipher.decryptJson<CachedSentences>(row.summary),
    })),
    reports: reportRows.map((row) => ({
      ...row,
      title: cipher.decrypt(row.title),
      note: cipher.decrypt(row.note),
      error: cipher.decrypt(row.error),
      doctorQuestions: cipher.decryptJson<string[]>(row.doctorQuestions),
      narrative: cipher.decryptJson<Narrative>(row.narrative),
      translations: cipher.decryptJson<ReportTranslations>(row.translations),
    })),
    markers: markerRows,
  };
}

async function exportQuestionsAndConsents(tx: Tx, ownerUserId: string, cipher: Cipher) {
  const questionRows = await tx
    .select({
      id: assistantQuestions.id,
      profileId: assistantQuestions.profileId,
      focusReportId: assistantQuestions.focusReportId,
      question: assistantQuestions.question,
      answer: assistantQuestions.answer,
      refusalKind: assistantQuestions.refusalKind,
      charged: assistantQuestions.charged,
      flaggedAt: assistantQuestions.flaggedAt,
      createdAt: assistantQuestions.createdAt,
    })
    .from(assistantQuestions)
    .where(and(eq(assistantQuestions.userId, ownerUserId), isNull(assistantQuestions.clearedAt)));
  const consentRows = await tx
    .select({
      kind: consentRecords.kind,
      policyVersion: consentRecords.policyVersion,
      acceptedAt: consentRecords.acceptedAt,
      withdrawnAt: consentRecords.withdrawnAt,
      userAgentHash: consentRecords.userAgentHash,
    })
    .from(consentRecords)
    .where(eq(consentRecords.userId, ownerUserId))
    .orderBy(asc(consentRecords.acceptedAt));
  return {
    questions: questionRows.map((row) => ({
      ...row,
      question: cipher.decrypt(row.question),
      answer: cipher.decryptJson<AssistantAnswer>(row.answer),
    })),
    consents: consentRows,
  };
}

export async function exportByOwner(ownerUserId: string, withFiles = false) {
  const cipher = await cipherFor(ownerUserId);
  return db.transaction(
    async (tx) => {
      const records = await exportHealthRecords(tx, ownerUserId, cipher);
      const details = await exportReportDetails(tx, ownerUserId, cipher);
      const activity = await exportQuestionsAndConsents(tx, ownerUserId, cipher);
      const sharing = await exportShares(tx, ownerUserId);
      const billing = await exportBilling(tx, ownerUserId);
      const files = await listFilesByOwner(tx, ownerUserId, cipher, withFiles);
      return { data: { ...records, ...details, ...activity, ...sharing, ...billing }, files };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
