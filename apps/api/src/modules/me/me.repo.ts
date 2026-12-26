import type { AssistantAnswer, Narrative } from "@mediwise/shared";
import { and, asc, count, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "../../db/client.js";
import { lockUserCredits } from "../../db/deleted-accounts.js";
import { isSelfOf } from "../../db/fragments.js";
import {
  assistantQuestions,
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

const ownedProfileIds = (ownerUserId: string) =>
  db.select({ id: profiles.id }).from(profiles).where(eq(profiles.ownerUserId, ownerUserId));

const ownedReportIds = (ownerUserId: string) =>
  db
    .select({ id: reports.id })
    .from(reports)
    .where(inArray(reports.profileId, ownedProfileIds(ownerUserId)));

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

export async function listFilesByOwner(ownerUserId: string) {
  const [rows, cipher] = await Promise.all([
    db
      .select({
        reportId: reportFiles.reportId,
        path: reportFiles.storagePath,
        name: reportFiles.name,
      })
      .from(reportFiles)
      .where(inArray(reportFiles.reportId, ownedReportIds(ownerUserId)))
      .orderBy(asc(reportFiles.reportId), asc(reportFiles.pageIndex)),
    cipherFor(ownerUserId),
  ]);
  return rows.map((row) => ({ ...row, name: cipher.decrypt(row.name) }));
}

/**
 * Count files before cascading profile deletion.
 *
 * @remarks
 * Match pre-0031 jobs by report because they lack user IDs. Preserve question usage for monthly spend while
 * wiping text.
 */
export async function deleteAllByOwner(ownerUserId: string, log: { userIdHash: string }) {
  await db.transaction(async (tx) => {
    await lockUserCredits(tx, ownerUserId);
    const ownedProfiles = await tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.ownerUserId, ownerUserId))
      .for("update");
    const owned = await tx
      .select({ id: reports.id })
      .from(reports)
      .where(inArray(reports.profileId, ownedProfileIds(ownerUserId)))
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
    await tx
      .delete(jobs)
      .where(
        or(
          eq(jobs.userId, ownerUserId),
          ids.length > 0 ? inArray(sql`${jobs.payload}->>'reportId'`, ids) : undefined,
        ),
      );
    const files = await tx
      .delete(reportFiles)
      .where(inArray(reportFiles.reportId, ownedReportIds(ownerUserId)));
    await tx.delete(profiles).where(eq(profiles.ownerUserId, ownerUserId));
    await tx.delete(consentRecords).where(eq(consentRecords.userId, ownerUserId));
    await tx
      .update(assistantQuestions)
      .set(clearedQuestion)
      .where(and(eq(assistantQuestions.userId, ownerUserId), isNull(assistantQuestions.clearedAt)));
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

async function exportReportDetails(ownerUserId: string, cipher: Cipher) {
  const reportIds = ownedReportIds(ownerUserId);
  const studyIds = db
    .select({ id: studies.id })
    .from(studies)
    .where(inArray(studies.reportId, reportIds));
  const [fileRows, studyRows, measurements, findingRows, links, followUpRows] = await Promise.all([
    db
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
      .where(inArray(reportFiles.reportId, reportIds)),
    db.select().from(studies).where(inArray(studies.reportId, reportIds)),
    db.select().from(studyMeasurements).where(inArray(studyMeasurements.studyId, studyIds)),
    db.select().from(findings).where(inArray(findings.reportId, reportIds)),
    db
      .select()
      .from(reportLinks)
      .where(
        and(
          inArray(reportLinks.earlierReportId, reportIds),
          inArray(reportLinks.laterReportId, reportIds),
        ),
      ),
    db.select().from(followUps).where(inArray(followUps.reportId, reportIds)),
  ]);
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

async function exportShares(ownerUserId: string) {
  const owned = inArray(reportShares.reportId, ownedReportIds(ownerUserId));
  const shareIds = db.select({ id: reportShares.id }).from(reportShares).where(owned);
  const [shares, shareOpens] = await Promise.all([
    db
      .select({
        id: reportShares.id,
        reportId: reportShares.reportId,
        expiresAt: reportShares.expiresAt,
        endedAt: reportShares.endedAt,
        createdAt: reportShares.createdAt,
      })
      .from(reportShares)
      .where(owned),
    db.select().from(reportShareOpens).where(inArray(reportShareOpens.shareId, shareIds)),
  ]);
  return { shares, shareOpens };
}

async function exportBilling(ownerUserId: string) {
  const [credits, payments] = await Promise.all([
    db
      .select({
        id: creditsLedger.id,
        delta: creditsLedger.delta,
        reason: creditsLedger.reason,
        reportId: creditsLedger.reportId,
        paymentOrderId: creditsLedger.paymentOrderId,
        paymentRef: creditsLedger.paymentRef,
        note: creditsLedger.note,
        createdAt: creditsLedger.createdAt,
      })
      .from(creditsLedger)
      .where(eq(creditsLedger.userId, ownerUserId)),
    db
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
      .where(eq(paymentOrders.userId, ownerUserId)),
  ]);
  return { credits, payments };
}

async function exportHealthRecords(ownerUserId: string, cipher: Cipher) {
  const profileIds = ownedProfileIds(ownerUserId);
  const [profileRows, episodeRows, reportRows, markerRows] = await Promise.all([
    db.select().from(profiles).where(eq(profiles.ownerUserId, ownerUserId)),
    db.select().from(episodes).where(inArray(episodes.profileId, profileIds)),
    db.select().from(reports).where(inArray(reports.profileId, profileIds)),
    db
      .select()
      .from(reportMarkers)
      .where(inArray(reportMarkers.reportId, ownedReportIds(ownerUserId))),
  ]);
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

async function exportQuestionsAndConsents(ownerUserId: string, cipher: Cipher) {
  const [questionRows, consentRows] = await Promise.all([
    db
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
      .where(and(eq(assistantQuestions.userId, ownerUserId), isNull(assistantQuestions.clearedAt))),
    db
      .select({
        kind: consentRecords.kind,
        policyVersion: consentRecords.policyVersion,
        acceptedAt: consentRecords.acceptedAt,
        withdrawnAt: consentRecords.withdrawnAt,
        userAgentHash: consentRecords.userAgentHash,
      })
      .from(consentRecords)
      .where(eq(consentRecords.userId, ownerUserId))
      .orderBy(asc(consentRecords.acceptedAt)),
  ]);
  return {
    questions: questionRows.map((row) => ({
      ...row,
      question: cipher.decrypt(row.question),
      answer: cipher.decryptJson<AssistantAnswer>(row.answer),
    })),
    consents: consentRows,
  };
}

export async function exportByOwner(ownerUserId: string) {
  const cipher = await cipherFor(ownerUserId);
  const [records, details, activity, sharing, billing] = await Promise.all([
    exportHealthRecords(ownerUserId, cipher),
    exportReportDetails(ownerUserId, cipher),
    exportQuestionsAndConsents(ownerUserId, cipher),
    exportShares(ownerUserId),
    exportBilling(ownerUserId),
  ]);
  return { ...records, ...details, ...activity, ...sharing, ...billing };
}
