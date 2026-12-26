import { policyVersion } from "@mediwise/shared";
import { randomUUID } from "node:crypto";
import { eq, getTableColumns, getTableName, is, or, sql } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { expect, onTestFinished, test } from "vitest";
import { db } from "../../db/client.js";
import * as schema from "../../db/schema.js";
import {
  assistantQuestions,
  consentRecords,
  deletionLog,
  jobs,
  profiles,
  readUsage,
  reportFiles,
  reports,
  userKeys,
} from "../../db/schema.js";
import { giveConsents } from "../consents/index.js";
import { type Cipher, cipherFor } from "../../db/user-keys.js";
import { reportUsage } from "../extraction/index.js";
import { ensureSelfProfile } from "../profiles/index.js";
import { getSpendSummary } from "../spend/index.js";
import { deleteAllByOwner, exportByOwner, findSelfName, updateSelfName } from "./me.repo.js";

async function ownerWithQuestions(questions: string[]) {
  const userId = randomUUID();
  const [profile] = await db
    .insert(profiles)
    .values({ ownerUserId: userId, name: "Test", relation: "self", ancestry: "unknown" })
    .returning();
  for (const question of questions) {
    await db.insert(assistantQuestions).values({
      userId,
      profileId: profile!.id,
      question,
      answer: JSON.stringify({
        sentences: [{ text: "Your first report is in MediWise.", cites: [] }],
      }),
      refusalKind: question.includes("worry") ? "worry" : null,
    });
  }
  return userId;
}

test("the data download holds the owner's questions with their answers and no question of another user", async () => {
  const alice = await ownerWithQuestions(["What was my HbA1c?", "Should I worry?"]);
  await ownerWithQuestions(["Bob's question?"]);

  const { questions } = (await exportByOwner(alice)).data;

  expect(questions.map(({ question }) => question).toSorted()).toEqual([
    "Should I worry?",
    "What was my HbA1c?",
  ]);
  expect(questions[0]).toMatchObject({
    answer: { sentences: [{ text: "Your first report is in MediWise." }] },
    createdAt: expect.any(Date),
  });
  expect(questions.find(({ question }) => question === "Should I worry?")?.refusalKind).toBe(
    "worry",
  );
});

test("the data download leaves out cleared questions", async () => {
  const alice = await ownerWithQuestions(["Kept?", "Cleared?"]);
  await db
    .update(assistantQuestions)
    .set({ clearedAt: new Date() })
    .where(eq(assistantQuestions.question, "Cleared?"));

  const { questions } = (await exportByOwner(alice)).data;

  expect(questions.map(({ question }) => question)).toEqual(["Kept?"]);
});

test("account deletion wipes the text of every question, keeps usage, cost and charge, and the deletion log counts them", async () => {
  const userId = await ownerWithQuestions(["One?", "Two?", "Should I worry?"]);
  await db
    .update(assistantQuestions)
    .set({ charged: true, costCents: 0.17, model: "claude-haiku-5-5" })
    .where(eq(assistantQuestions.userId, userId));
  const userIdHash = `hash-${userId}`;

  await deleteAllByOwner(userId, { userIdHash });

  const left = await db
    .select()
    .from(assistantQuestions)
    .where(eq(assistantQuestions.userId, userId));
  expect(left).toHaveLength(3);
  for (const row of left) {
    expect(row).toMatchObject({
      profileId: null,
      question: null,
      answer: null,
      refusalKind: null,
      charged: true,
      costCents: 0.17,
      model: "claude-haiku-5-5",
    });
    expect(row.clearedAt).not.toBeNull();
  }
  const [row] = await db.select().from(deletionLog).where(eq(deletionLog.userIdHash, userIdHash));
  expect(row?.counts).toEqual({ profiles: 1, reports: 0, files: 0, questions: 3, consents: 0 });
});

test("consent rows go out with the data download, go away with the account, and the deletion log counts them", async () => {
  const owner = randomUUID();
  await giveConsents(owner, ["terms", "health_data"], "Mozilla/5.0 Test");
  await giveConsents(owner, ["assistant_review"]);

  const { consents } = (await exportByOwner(owner)).data;
  expect(consents.map(({ kind }) => kind).toSorted()).toEqual([
    "assistant_review",
    "health_data",
    "terms",
  ]);
  expect(consents.every(({ policyVersion: version }) => version === policyVersion)).toBe(true);
  expect(consents.find(({ kind }) => kind === "terms")?.userAgentHash).toMatch(/^[0-9a-f]{64}$/);

  const userIdHash = `hash-${owner}`;
  await deleteAllByOwner(owner, { userIdHash });
  expect(await db.select().from(consentRecords).where(eq(consentRecords.userId, owner))).toEqual(
    [],
  );
  expect((await exportByOwner(owner)).data.consents).toEqual([]);
  const [row] = await db.select().from(deletionLog).where(eq(deletionLog.userIdHash, userIdHash));
  expect(row?.counts.consents).toBe(3);
});

test("the self name is stored encrypted and the data download returns profiles in plaintext", async () => {
  const userId = randomUUID();
  await ensureSelfProfile(userId, "asha@example.com");
  const cipher = await cipherFor(userId);
  const [profile] = await db
    .update(profiles)
    .set({
      dateOfBirth: cipher.encrypt("1984-03-02"),
      yearReviewIntro: cipher.encryptJson({ hash: "h", sentences: ["Your year in one line."] }),
    })
    .where(eq(profiles.ownerUserId, userId))
    .returning({ id: profiles.id });

  expect(await updateSelfName(userId, "Asha Rao")).toBe("Asha Rao");
  expect(await findSelfName(userId)).toBe("Asha Rao");
  const [raw] = await db.select().from(profiles).where(eq(profiles.id, profile!.id));
  for (const column of [raw!.name, raw!.dateOfBirth, raw!.yearReviewIntro]) {
    expect(column).toMatch(/^v1:/);
  }

  const { profiles: exported } = (await exportByOwner(userId)).data;
  expect(exported[0]).toMatchObject({
    name: "Asha Rao",
    dateOfBirth: "1984-03-02",
    yearReviewIntro: { hash: "h", sentences: ["Your year in one line."] },
  });
});

test("account deletion removes the user's data key, so a leftover copy of the ciphertext can never be read", async () => {
  const userId = randomUUID();
  await ensureSelfProfile(userId, "asha@example.com");
  const [{ name: copy }] = (await db
    .select({ name: profiles.name })
    .from(profiles)
    .where(eq(profiles.ownerUserId, userId))) as [{ name: string }];
  expect(await db.select().from(userKeys).where(eq(userKeys.userId, userId))).toHaveLength(1);

  await deleteAllByOwner(userId, { userIdHash: randomUUID() });

  expect(await db.select().from(userKeys).where(eq(userKeys.userId, userId))).toHaveLength(0);
  const fresh = await cipherFor(userId);
  expect(() => fresh.decrypt(copy)).toThrow("another data key");
});

test("account deletion leaves no jobs row for the user, in any status, and keeps the jobs of another user", async () => {
  const owner = await ownerWithQuestions([]);
  const other = randomUUID();
  onTestFinished(async () => {
    await db.delete(jobs).where(eq(jobs.userId, other));
  });
  const [profile] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.ownerUserId, owner));
  const [report] = await db
    .insert(reports)
    .values({ profileId: profile!.id, sourceKind: "pdf" })
    .returning({ id: reports.id });
  const payload = { reportId: report!.id, userId: owner };
  await db.insert(jobs).values([
    ...(["queued", "running", "paused_budget", "done", "failed"] as const).map((status) => ({
      kind: "process_report",
      userId: owner,
      payload,
      status,
      error: status === "failed" ? "Claude could not read page 2" : null,
    })),
    { kind: "process_report", payload: { reportId: report!.id } },
    { kind: "process_report", userId: other, payload: { reportId: randomUUID(), userId: other } },
  ]);

  await deleteAllByOwner(owner, { userIdHash: `hash-${owner}` });

  const left = await db
    .select({ userId: jobs.userId })
    .from(jobs)
    .where(
      or(
        eq(jobs.userId, owner),
        eq(jobs.userId, other),
        sql`${jobs.payload}->>'reportId' = ${report!.id}`,
      ),
    );
  expect(left).toEqual([{ userId: other }]);
});

function deletionJobs(createdAt = new Date("2001-02-03T04:05:06.789Z")) {
  const fixture = eq(jobs.createdAt, createdAt);
  onTestFinished(async () => {
    await db.delete(jobs).where(fixture);
  });
  return { createdAt, remaining: () => db.select().from(jobs).where(fixture) };
}

test("account deletion keeps monthly spend and read counts without job identifiers", async () => {
  const userId = randomUUID();
  const reportId = randomUUID();
  const { createdAt, remaining } = deletionJobs();
  const usage = reportUsage();
  usage.extract.inputTokens = 10_000;
  const before = await getSpendSummary();
  const original = await db
    .insert(jobs)
    .values([
      {
        createdAt,
        userId,
        kind: "process_report",
        payload: { userId, reportId, fileId: randomUUID() },
        status: "done",
        usage,
      },
      {
        createdAt,
        userId,
        kind: "lost_usage",
        payload: { userId },
        status: "failed",
        inputTokens: 500,
        outputTokens: 1000,
        error: `Failed to read ${reportId}`,
      },
      { createdAt, userId, kind: "process_report", payload: { userId, reportId: randomUUID() } },
    ])
    .returning();
  const paid = await getSpendSummary();
  expect(paid.costCents).toBeGreaterThan(before.costCents);
  expect(paid.reads).toBe(before.reads + 1);

  await deleteAllByOwner(userId, { userIdHash: randomUUID() });

  const after = await getSpendSummary();
  expect(after.costCents).toBe(paid.costCents);
  expect(after.reads).toBe(paid.reads);
  const kept = await remaining();
  expect(kept.map((job) => job.status).toSorted()).toEqual(["done", "failed"]);
  for (const row of kept) {
    expect(original.map((job) => job.id)).not.toContain(row.id);
    const source = original.find((job) => job.status === row.status)!;
    expect(row).toEqual({
      ...source,
      id: row.id,
      userId: null,
      payload: {},
      error: null,
    });
  }
});

test.each([true, false])(
  "account deletion removes Hindi rejection text and keeps one read (legacy Hindi = %s)",
  async (legacy) => {
    const userId = randomUUID();
    const reportId = randomUUID();
    const { createdAt, remaining } = deletionJobs(new Date("2002-02-03T04:05:06.789Z"));
    const translate = { ...reportUsage().narrative, outputTokens: 500 };
    const rejected = { ...translate, rejections: ["changes the numbers 12 to 15"] };
    const usage = reportUsage();
    usage.extract.inputTokens = 1000;
    const [read] = await db
      .insert(jobs)
      .values([
        {
          createdAt,
          userId,
          kind: "process_report",
          payload: { userId, reportId },
          status: "done",
          usage: legacy ? { ...usage, translate: rejected } : usage,
        },
        {
          createdAt,
          userId,
          kind: "lost_usage",
          payload: { userId, translationOf: reportId },
          status: "failed",
          usage: { ...reportUsage(), translate: rejected },
        },
        { createdAt, userId, kind: "process_report", payload: { userId, reportId }, usage: null },
      ])
      .returning();
    const fixture = eq(readUsage.createdAt, createdAt);
    onTestFinished(async () => {
      await db.delete(readUsage).where(fixture);
    });
    const translated = { ...usage, translate };
    if (!legacy) {
      await db.update(readUsage).set({ usage: translated }).where(eq(readUsage.id, read!.id));
    }

    await deleteAllByOwner(userId, { userIdHash: randomUUID() });

    const kept = await remaining();
    expect(kept).toHaveLength(2);
    expect(kept.find((row) => row.kind === "process_report")?.usage).toEqual(
      legacy ? translated : usage,
    );
    expect(kept.find((row) => row.kind === "lost_usage")?.usage).toEqual({
      ...reportUsage(),
      translate,
    });
    for (const row of kept) {
      expect(row.userId).toBeNull();
      expect(row.payload).toEqual({});
    }
    expect(await db.select().from(readUsage).where(fixture)).toEqual([
      { id: read!.id, reportId, createdAt, usage: translated },
    ]);
  },
);

test.each(["queued", "running", "paused_budget"] as const)(
  "account deletion retires a %s job without moving its tokens into this month",
  async (status) => {
    const userId = await ownerWithQuestions([]);
    const [profile] = await db.select().from(profiles).where(eq(profiles.ownerUserId, userId));
    const [report] = await db
      .insert(reports)
      .values({ profileId: profile!.id, sourceKind: "pdf" })
      .returning({ id: reports.id });
    const { createdAt, remaining } = deletionJobs();
    const updatedAt = new Date("2001-02-04T00:00:00Z");
    await db.insert(jobs).values({
      createdAt,
      updatedAt,
      kind: "process_report",
      payload: { reportId: report!.id },
      status,
      outputTokens: 1000,
    });

    await deleteAllByOwner(userId, { userIdHash: randomUUID() });

    const [kept] = await remaining();
    expect(kept).toMatchObject({ status: "failed", updatedAt, outputTokens: 1000 });
    expect(kept!.payload).toEqual({});
  },
);

test("the file list of the data download names each file as uploaded, not as stored ciphertext", async () => {
  const userId = randomUUID();
  await ensureSelfProfile(userId, "asha@example.com");
  const cipher = await cipherFor(userId);
  const [profile] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.ownerUserId, userId));
  const [report] = await db
    .insert(reports)
    .values({ profileId: profile!.id, sourceKind: "pdf", status: "done" })
    .returning({ id: reports.id });
  await db.insert(reportFiles).values({
    reportId: report!.id,
    storagePath: `${userId}/${report!.id}/0.pdf`,
    mime: "application/pdf",
    size: 1,
    name: cipher.encrypt("asha-cbc.pdf"),
  });

  expect((await exportByOwner(userId, true)).files).toEqual([
    { reportId: report!.id, path: `${userId}/${report!.id}/0.pdf`, name: "asha-cbc.pdf" },
  ]);
});

test("account deletion counts deleted file rows including skipped files", async () => {
  const owner = await ownerWithQuestions([]);
  const [profile] = await db.select().from(profiles).where(eq(profiles.ownerUserId, owner));
  const [report] = await db
    .insert(reports)
    .values({ profileId: profile!.id, sourceKind: "pdf" })
    .returning();
  const file = { reportId: report!.id, mime: "application/pdf", size: 1 };
  await db.insert(reportFiles).values([
    { ...file, storagePath: owner + "/a" },
    { ...file, storagePath: owner + "/b", skipReason: "duplicate" },
  ]);
  await deleteAllByOwner(owner, { userIdHash: owner });
  const [row] = await db.select().from(deletionLog).where(eq(deletionLog.userIdHash, owner));
  expect(row?.counts.files).toBe(2);
});

const exportedTables = [
  [
    profiles,
    "profiles",
    "id ownerUserId name relation dateOfBirth dateOfBirthApproximate sex ancestry isSelf " +
      "permissionConfirmedAt guardianConfirmedAt yearReviewIntro " +
      "episodeProposalDismissedOn createdAt",
    {},
  ],
  [
    reports,
    "reports",
    "id profileId status labName title titleEdited collectedAt reportedAt dateAmbiguous " +
      "sourceKind score tier coverage verdict patterns doctorQuestions narrative " +
      "narrativeStatus translations note episodeId error createdAt",
    {},
  ],
  [
    schema.reportMarkers,
    "markers",
    "id reportId markerKey rawName value valueText unit printedValue printedUnit labRangeLow " +
      "labRangeHigh status calibratedLow calibratedHigh note derived reportFileId",
    {},
  ],
  [
    assistantQuestions,
    "questions",
    "id profileId focusReportId question answer refusalKind charged flaggedAt createdAt",
    {
      userId: "Account filter",
      rules: "Internal rule names",
      model: "Internal model selection",
      usage: "Internal token counts",
      costCents: "Internal processing cost",
      clearedAt: "Cleared questions stay out of the download",
    },
  ],
  [
    consentRecords,
    "consents",
    "kind policyVersion acceptedAt withdrawnAt userAgentHash",
    { id: "Internal record identifier", userId: "Account filter" },
  ],
  [schema.episodes, "episodes", "id profileId name startedOn endedOn note summary createdAt", {}],
  [
    reportFiles,
    "reportFiles",
    "id reportId mime size pageIndex name pageClasses skipReason labName",
    { storagePath: "Private storage location", sha256: "Internal duplicate detection" },
  ],
  [
    schema.studies,
    "studies",
    "id reportId kind bodyRegion findingsText impressionText familyHistory specimen adequacy " +
      "resultText performedAt signedBy reportFileId pageIndex filmFileId",
    {},
  ],
  [
    schema.studyMeasurements,
    "studyMeasurements",
    "id studyId key value valueText unit printedRange status",
    {},
  ],
  [
    schema.findings,
    "findings",
    "id reportId kind severity title body citedKeys citedStudyIds rank",
    {},
  ],
  [
    schema.reportLinks,
    "reportLinks",
    "id earlierReportId laterReportId kind createdBy state createdAt",
    {},
  ],
  [schema.followUps, "followUps", "id reportId kind markerKey title why nextAction rank", {}],
  [
    schema.creditsLedger,
    "credits",
    "id delta reason reportId paymentOrderId paymentRef createdAt",
    { userId: "Account filter", note: "Free text from an operator" },
  ],
  [
    schema.paymentOrders,
    "payments",
    "id packId credits amount providerPaymentId status paidAt createdAt",
    { userId: "Account filter" },
  ],
  [
    schema.reportShares,
    "shares",
    "id reportId expiresAt endedAt createdAt",
    { tokenHash: "Private share token hash", ownerUserId: "The report identifies the owner" },
  ],
  [schema.reportShareOpens, "shareOpens", "id shareId openedAt", {}],
] as const;

const exportKeys = exportedTables.map(([, key]) => key);

const excludedTables = {
  jobs: "Internal work queue",
  read_usage: "Internal cost counts",
  marker_alias_suggestions: "The marker already holds the raw name and unit",
  assistant_reviews: "Internal answer quality grades",
  user_keys: "Secret key material",
  deletion_log: "Account hash recorded only after deletion",
  storage_deletions: "Internal cleanup queue without an owner column",
};

async function seedProfile(userId: string, tag: string, dateOfBirth: string, cipher: Cipher) {
  const { encrypt, encryptJson } = cipher;
  const profileId = randomUUID();
  const episodeId = randomUUID();
  const profile = {
    id: profileId,
    name: `profile-${tag}`,
    dateOfBirth,
    yearReviewIntro: { hash: `intro-${tag}`, sentences: [`review-${tag}`] },
  };
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    relation: "self",
    isSelf: true,
    ancestry: "unknown",
    name: encrypt(profile.name),
    dateOfBirth: encrypt(dateOfBirth),
    yearReviewIntro: encryptJson(profile.yearReviewIntro),
  });
  const episode = {
    id: episodeId,
    name: `episode-${tag}`,
    note: `episode-note-${tag}`,
    summary: { hash: `summary-${tag}`, sentences: [`sentence-${tag}`] },
  };
  await db.insert(schema.episodes).values({
    id: episodeId,
    profileId,
    startedOn: "2025-01-01",
    name: encrypt(episode.name),
    note: encrypt(episode.note),
    summary: encryptJson(episode.summary),
  });
  return { profiles: profile, episodes: episode };
}

async function seedReports(profileId: string, episodeId: string, tag: string, cipher: Cipher) {
  const { encrypt, encryptJson } = cipher;
  const earlierReportId = randomUUID();
  const reportId = randomUUID();
  const report = {
    id: reportId,
    title: `report-${tag}`,
    note: `report-note-${tag}`,
    error: `error-${tag}`,
    doctorQuestions: [`prompt-${tag}`],
    narrative: {
      sections: [{ heading: "The headline", sentences: [{ text: `text-${tag}`, markerKeys: [] }] }],
    },
    translations: { hi: { status: "done", text: { title: `translation-${tag}` } } },
  };
  await db.insert(reports).values([
    { id: earlierReportId, profileId, sourceKind: "pdf" },
    {
      id: reportId,
      profileId,
      episodeId,
      sourceKind: "pdf",
      title: encrypt(report.title),
      note: encrypt(report.note),
      error: encrypt(report.error),
      doctorQuestions: encryptJson(report.doctorQuestions),
      narrative: encryptJson(report.narrative),
      translations: encryptJson(report.translations),
    },
  ]);
  const link = { id: randomUUID(), earlierReportId, laterReportId: reportId };
  await db.insert(schema.reportLinks).values({
    ...link,
    kind: "repeat",
    createdBy: "user",
    state: "confirmed",
  });
  return { reports: report, reportLinks: link };
}

async function seedStudy(reportId: string, tag: string, { encrypt }: Cipher) {
  const reportFileId = randomUUID();
  const studyId = randomUUID();
  const storagePath = `private/${randomUUID()}.pdf`;
  const sha256 = randomUUID();
  const file = { id: reportFileId, reportId, name: `file-${tag}.pdf` };
  await db.insert(reportFiles).values({
    ...file,
    name: encrypt(file.name),
    storagePath,
    sha256,
    mime: "application/pdf",
    size: 1,
  });
  const marker = { id: randomUUID(), reportId, reportFileId, rawName: `marker-${tag}` };
  await db.insert(schema.reportMarkers).values(marker);
  const study = { id: studyId, reportId, reportFileId, pageIndex: 0, bodyRegion: `region-${tag}` };
  await db.insert(schema.studies).values({ ...study, kind: "xray" });
  const measurement = { id: randomUUID(), studyId, key: `measure-${tag}` };
  await db.insert(schema.studyMeasurements).values(measurement);
  const finding = { id: randomUUID(), reportId, title: `finding-${tag}`, body: `body-${tag}` };
  await db.insert(schema.findings).values({
    ...finding,
    title: encrypt(finding.title),
    body: encrypt(finding.body),
    kind: "study",
    severity: "watch",
    citedKeys: [],
    citedStudyIds: [studyId],
    rank: 1,
  });
  const followUp = {
    id: randomUUID(),
    reportId,
    title: `follow-${tag}`,
    why: `why-${tag}`,
    nextAction: `action-${tag}`,
    rank: 1,
  };
  await db.insert(schema.followUps).values({ ...followUp, kind: "retest" });
  return {
    rows: {
      reportFiles: file,
      markers: marker,
      studies: study,
      studyMeasurements: measurement,
      findings: finding,
      followUps: followUp,
    },
    secrets: [storagePath, sha256],
  };
}

async function seedAccount(userId: string, profileId: string, tag: string, cipher: Cipher) {
  const { encrypt, encryptJson } = cipher;
  const paymentOrderId = randomUUID();
  const consentId = randomUUID();
  const payment = { id: paymentOrderId, packId: `pack-${tag}`, credits: 1, amount: 10 };
  await db.insert(schema.paymentOrders).values({ ...payment, userId });
  const credit = { id: randomUUID(), paymentOrderId, delta: 1 };
  const operatorNote = `credit-${tag}`;
  await db.insert(schema.creditsLedger).values({
    ...credit,
    userId,
    reason: "purchase",
    note: operatorNote,
  });
  const question = {
    id: randomUUID(),
    profileId,
    charged: true,
    question: `question-${tag}`,
    answer: { sentences: [{ text: `answer-${tag}`, cites: [] }] },
  };
  await db.insert(assistantQuestions).values({
    ...question,
    userId,
    question: encrypt(question.question),
    answer: encryptJson(question.answer),
  });
  const consent = { kind: "terms", policyVersion, userAgentHash: `agent-${tag}` } as const;
  await db.insert(consentRecords).values({ ...consent, id: consentId, userId });

  return {
    rows: { payments: payment, credits: credit, questions: question, consents: consent },
    consentId,
    operatorNote,
  };
}

async function seedSecondProfile(userId: string, tag: string, { encrypt }: Cipher) {
  const profile = { id: randomUUID(), name: `sibling-${tag}`, isSelf: false };
  await db.insert(profiles).values({
    ...profile,
    ownerUserId: userId,
    name: encrypt(profile.name),
    relation: "sibling",
    ancestry: "unknown",
  });
  const episode = { id: randomUUID(), profileId: profile.id, name: `sibling-episode-${tag}` };
  await db.insert(schema.episodes).values({
    ...episode,
    name: encrypt(episode.name),
    startedOn: "2025-02-01",
  });
  const report = {
    id: randomUUID(),
    profileId: profile.id,
    episodeId: episode.id,
    title: `sibling-report-${tag}`,
  };
  await db.insert(reports).values({ ...report, title: encrypt(report.title), sourceKind: "pdf" });
  const marker = { id: randomUUID(), reportId: report.id, rawName: `sibling-marker-${tag}` };
  await db.insert(schema.reportMarkers).values(marker);
  return { profile, episode, report, marker };
}

async function seedDownload(dateOfBirth: string) {
  const userId = randomUUID();
  const tag = randomUUID();
  const cipher = await cipherFor(userId);
  const profile = await seedProfile(userId, tag, dateOfBirth, cipher);
  const second = await seedSecondProfile(userId, tag, cipher);
  const profileId = profile.profiles.id;
  const reports = await seedReports(profileId, profile.episodes.id, tag, cipher);
  const reportId = reports.reports.id;
  const study = await seedStudy(reportId, tag, cipher);
  const account = await seedAccount(userId, profileId, tag, cipher);
  const shareId = randomUUID();
  const tokenHash = randomUUID();
  const share = { id: shareId, reportId };
  await db.insert(schema.reportShares).values({
    ...share,
    ownerUserId: userId,
    tokenHash,
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  const open = { id: randomUUID(), shareId };
  await db.insert(schema.reportShareOpens).values(open);

  const rows = {
    ...profile,
    ...reports,
    ...study.rows,
    ...account.rows,
    shares: share,
    shareOpens: open,
  };
  const earlierReportId = reports.reportLinks.earlierReportId;
  const ids = Object.values(rows).flatMap((row) => ("id" in row ? [row.id] : []));
  return {
    userId,
    rows,
    earlierReportId,
    second,
    privateValues: [
      userId,
      ...ids,
      earlierReportId,
      second.profile.id,
      second.episode.id,
      second.report.id,
      second.marker.id,
      account.consentId,
      tag,
      dateOfBirth,
    ],
    secrets: [...study.secrets, tokenHash, account.operatorNote],
  };
}

test("the data download keeps reports, markers and files consistent when a report arrives", async () => {
  const userId = randomUUID();
  const cipher = await cipherFor(userId);
  const { profile, report, marker } = await seedSecondProfile(userId, "first", cipher);
  const file = (reportId: string) => ({
    reportId,
    storagePath: `${userId}/${reportId}/0.pdf`,
    name: cipher.encrypt(`${reportId}.pdf`),
    mime: "application/pdf",
    size: 1,
  });
  await db.insert(reportFiles).values(file(report.id));

  const { pending } = await db.transaction(async (tx) => {
    await tx.execute(sql`lock table report_markers in access exclusive mode`);
    const pending = Promise.allSettled([exportByOwner(userId, true)]);
    const deadline = Date.now() + 3000;
    while (true) {
      const waiting = await tx.execute(sql`
        select 1 from pg_locks
        where relation = 'report_markers'::regclass and mode = 'AccessShareLock'
          and not granted and pg_backend_pid() = any(pg_blocking_pids(pid))
      `);
      if (waiting.length) break;
      if (Date.now() >= deadline) {
        throw new Error("Timed out waiting for the export to read report_markers");
      }
    }

    const reportId = randomUUID();
    await tx.insert(reports).values({ id: reportId, profileId: profile.id, sourceKind: "pdf" });
    await tx.insert(schema.reportMarkers).values({ reportId, rawName: "second" });
    await tx.insert(reportFiles).values(file(reportId));
    return { pending };
  });

  const [result] = await pending;
  if (result.status === "rejected") throw result.reason;
  const { data: download, files } = result.value;
  const reportIds = download.reports.map(({ id }) => id);
  expect.soft(reportIds).toEqual([report.id]);
  expect(download.markers).toContainEqual(expect.objectContaining(marker));
  expect(download.reportFiles).toContainEqual(expect.objectContaining({ reportId: report.id }));
  for (const row of [...download.markers, ...download.reportFiles]) {
    expect.soft(reportIds).toContain(row.reportId);
  }
  const stored = files.map(({ reportId, name }) => ({ reportId, name }));
  const exported = download.reportFiles.map(({ reportId, name }) => ({ reportId, name }));
  expect(stored).toHaveLength(exported.length);
  expect(stored).toEqual(expect.arrayContaining(exported));
});

test("the data download holds a row of every kind that the account has", async () => {
  const owner = await seedDownload("1991-01-01");
  await seedDownload("1992-02-02");

  const { data: download } = await exportByOwner(owner.userId);

  for (const key of exportKeys) {
    expect
      .soft(download[key], key)
      .toEqual(expect.arrayContaining([expect.objectContaining(owner.rows[key])]));
  }
  expect(download.profiles).toContainEqual(expect.objectContaining(owner.second.profile));
  expect(download.episodes).toContainEqual(expect.objectContaining(owner.second.episode));
  expect(download.reports).toContainEqual(expect.objectContaining(owner.second.report));
  expect(download.markers).toContainEqual(expect.objectContaining(owner.second.marker));
  expect(download.reports).toContainEqual(expect.objectContaining({ id: owner.earlierReportId }));
});

test("the data download never holds data of another account", async () => {
  const a = await seedDownload("1991-01-01");
  const b = await seedDownload("1992-02-02");
  const crossLinkId = randomUUID();
  await db.insert(schema.reportLinks).values({
    id: crossLinkId,
    earlierReportId: a.rows.reports.id,
    laterReportId: b.rows.reports.id,
    kind: "repeat",
    createdBy: "user",
    state: "confirmed",
  });

  for (const [owner, other] of [
    [a, b],
    [b, a],
  ] as const) {
    const { data: download } = await exportByOwner(owner.userId);
    const json = JSON.stringify(download);
    const forbidden = [crossLinkId, ...other.privateValues, ...owner.secrets, ...other.secrets];
    for (const value of ["v1:", ...forbidden]) {
      expect(json).not.toContain(value);
    }
    expect.soft(Object.keys(download).toSorted()).toEqual(exportKeys.toSorted());
  }
});

test("every table of the schema is exported or left out with a reason", () => {
  const tables = Object.values(schema)
    .filter((value) => is(value, PgTable))
    .map((table) => getTableName(table));

  const exported = exportedTables.map(([table]) => getTableName(table));
  const classified = [...exported, ...Object.keys(excludedTables)];
  expect(tables.toSorted()).toEqual(classified.toSorted());
});

test("every column is in the data download or left out with a reason", async () => {
  const owner = await seedDownload("1991-01-01");
  const { data: download } = await exportByOwner(owner.userId);

  for (const [table, key, columns, excluded] of exportedTables) {
    const exported = columns.split(" ");
    const classified = [...exported, ...Object.keys(excluded)];
    expect.soft(Object.keys(download[key][0] ?? {}).toSorted(), key).toEqual(exported.toSorted());
    expect.soft(Object.keys(getTableColumns(table)).toSorted(), key).toEqual(classified.toSorted());
  }
});
