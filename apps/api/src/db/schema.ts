import type { PatternMatch } from "@mediwise/engine";
import {
  ancestries,
  assistantRefusalKinds,
  consentKinds,
  pageClasses,
  relations,
  reportStatuses,
  reportLinkKinds,
  reportLinkStates,
  findingKinds,
  findingSeverities,
  sexes,
  studyKinds,
} from "@mediwise/shared";
import { sql } from "drizzle-orm";
import type { ReportUsage, StepUsage } from "../modules/extraction/index.js";
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const reportStatus = pgEnum("report_status", reportStatuses);
export const sourceKind = pgEnum("source_kind", ["pdf", "photos"]);
export const tier = pgEnum("tier", ["apex", "platinum", "gold", "silver", "bronze"]);
export const markerStatus = pgEnum("marker_status", ["optimal", "watch", "risk"]);
export const followUpKind = pgEnum("follow_up_kind", ["retest", "supplement", "measure"]);
export const jobStatus = pgEnum("job_status", [
  "queued",
  "running",
  "paused_budget",
  "done",
  "failed",
]);
export const creditReason = pgEnum("credit_reason", [
  "grant",
  "upload",
  "refund",
  "purchase",
  "questions",
]);
export const paymentOrderStatus = pgEnum("payment_order_status", ["created", "paid", "refunded"]);

export type CachedSentences = { hash: string; sentences: string[] | null };
export type ReportTranslations = {
  hi?: { status: "done" | "failed"; text: Record<string, string> };
};

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const profiles = pgTable(
  "profiles",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerUserId: text("owner_user_id").notNull(),
    name: text().notNull(),
    relation: text({ enum: relations }).notNull(),
    dateOfBirth: text("date_of_birth"),
    dateOfBirthApproximate: boolean("date_of_birth_approximate").notNull().default(false),
    sex: text({ enum: sexes }),
    ancestry: text({ enum: ancestries }).notNull(),
    isSelf: boolean("is_self").notNull().default(false),
    permissionConfirmedAt: timestamp("permission_confirmed_at", { withTimezone: true }),
    guardianConfirmedAt: timestamp("guardian_confirmed_at", { withTimezone: true }),
    yearReviewIntro: text("year_review_intro"),
    episodeProposalDismissedOn: date("episode_proposal_dismissed_on"),
    createdAt: createdAt(),
  },
  (t) => [
    index("profiles_owner_user_id_idx").on(t.ownerUserId),
    uniqueIndex("profiles_one_self_per_owner_idx")
      .on(t.ownerUserId)
      .where(sql`${t.isSelf}`),
  ],
);

/**
 * A study and a marker take their file's lab, so `title` never names a lab.
 *
 * @remarks
 * `lab_name` is the lab of the lab panel pages. `title_edited` keeps a re-read from replacing a user's title.
 */
export const reports = pgTable(
  "reports",
  {
    id: uuid().primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    status: reportStatus().notNull().default("queued"),
    labName: text("lab_name"),
    title: text(),
    titleEdited: boolean("title_edited").notNull().default(false),
    collectedAt: date("collected_at"),
    reportedAt: date("reported_at"),
    dateAmbiguous: boolean("date_ambiguous").notNull().default(false),
    sourceKind: sourceKind("source_kind").notNull(),
    score: integer(),
    tier: tier(),
    coverage: integer(),
    verdict: text(),
    patterns: jsonb().$type<PatternMatch[]>(),
    doctorQuestions: text("doctor_questions"),
    narrative: text(),
    narrativeStatus: text("narrative_status", { enum: ["done", "failed"] }),
    translations: text(),
    note: text(),
    episodeId: uuid("episode_id").references(() => episodes.id, { onDelete: "set null" }),
    error: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index("reports_profile_id_idx").on(t.profileId),
    index("reports_episode_id_idx").on(t.episodeId),
  ],
);

/** `summary` caches the Claude paragraph by the hash of its input. */
export const episodes = pgTable(
  "episodes",
  {
    id: uuid().primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    name: text().notNull(),
    startedOn: date("started_on").notNull(),
    endedOn: date("ended_on"),
    note: text(),
    summary: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index("episodes_profile_id_idx").on(t.profileId),
    check("episodes_dates", sql`${t.endedOn} is null or ${t.endedOn} >= ${t.startedOn}`),
  ],
);

/**
 * Page classes use upload order.
 *
 * @remarks
 * Stored pages skip identity documents, so count only non-identity entries when indexing them. Skipped files
 * have no stored object.
 */
export const reportFiles = pgTable(
  "report_files",
  {
    id: uuid().primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    storagePath: text("storage_path").notNull(),
    mime: text().notNull(),
    size: integer().notNull(),
    pageIndex: integer("page_index").notNull().default(0),
    name: text(),
    sha256: text(),
    pageClasses: text("page_classes", { enum: pageClasses }).array(),
    skipReason: text("skip_reason", { enum: ["duplicate", "identity"] }),
    labName: text("lab_name"),
  },
  (t) => [index("report_files_sha256_idx").on(t.sha256)],
);

export const reportMarkers = pgTable(
  "report_markers",
  {
    id: uuid().primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    markerKey: text("marker_key"),
    rawName: text("raw_name").notNull(),
    value: doublePrecision(),
    valueText: text("value_text"),
    unit: text(),
    printedValue: doublePrecision("printed_value"),
    printedUnit: text("printed_unit"),
    labRangeLow: doublePrecision("lab_range_low"),
    labRangeHigh: doublePrecision("lab_range_high"),
    status: markerStatus(),
    calibratedLow: doublePrecision("calibrated_low"),
    calibratedHigh: doublePrecision("calibrated_high"),
    note: text(),
    derived: boolean().notNull().default(false),
    reportFileId: uuid("report_file_id").references(() => reportFiles.id, {
      onDelete: "set null",
    }),
  },
  (t) => [index("report_markers_report_id_idx").on(t.reportId)],
);

/** Page indices refer to the upload even after redaction, and linked films are never interpreted. */
export const studies = pgTable(
  "studies",
  {
    id: uuid().primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    kind: text({ enum: studyKinds }).notNull(),
    bodyRegion: text("body_region"),
    findingsText: text("findings_text"),
    impressionText: text("impression_text"),
    familyHistory: text("family_history"),
    specimen: text(),
    adequacy: text(),
    resultText: text("result_text"),
    performedAt: date("performed_at"),
    signedBy: text("signed_by"),
    reportFileId: uuid("report_file_id")
      .notNull()
      .references(() => reportFiles.id, { onDelete: "cascade" }),
    pageIndex: integer("page_index").notNull(),
    filmFileId: uuid("film_file_id").references(() => reportFiles.id, { onDelete: "set null" }),
  },
  (t) => [index("studies_report_id_idx").on(t.reportId)],
);

export const studyMeasurements = pgTable(
  "study_measurements",
  {
    id: uuid().primaryKey().defaultRandom(),
    studyId: uuid("study_id")
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    key: text().notNull(),
    value: doublePrecision(),
    valueText: text("value_text"),
    unit: text(),
    printedRange: text("printed_range"),
    status: markerStatus(),
  },
  (t) => [index("study_measurements_study_id_idx").on(t.studyId)],
);

export const findings = pgTable(
  "findings",
  {
    id: uuid().primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    kind: text({ enum: findingKinds }).notNull(),
    severity: text({ enum: findingSeverities }).notNull(),
    title: text().notNull(),
    body: text().notNull(),
    citedKeys: text("cited_keys").array().notNull(),
    citedStudyIds: uuid("cited_study_ids").array().notNull(),
    rank: integer().notNull(),
  },
  (t) => [index("findings_report_id_idx").on(t.reportId)],
);

/** A linked later report can settle an earlier alert unless the user dismissed the link. */
export const reportLinks = pgTable(
  "report_links",
  {
    id: uuid().primaryKey().defaultRandom(),
    earlierReportId: uuid("earlier_report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    laterReportId: uuid("later_report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    kind: text({ enum: reportLinkKinds }).notNull(),
    createdBy: text("created_by", { enum: ["user", "detector"] }).notNull(),
    state: text({ enum: reportLinkStates }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("report_links_pair_idx").on(t.earlierReportId, t.laterReportId),
    check("report_links_two_reports", sql`${t.earlierReportId} <> ${t.laterReportId}`),
    index("report_links_later_report_id_idx").on(t.laterReportId),
  ],
);

export const followUps = pgTable("follow_ups", {
  id: uuid().primaryKey().defaultRandom(),
  reportId: uuid("report_id")
    .notNull()
    .references(() => reports.id, { onDelete: "cascade" }),
  kind: followUpKind().notNull(),
  markerKey: text("marker_key"),
  title: text().notNull(),
  why: text().notNull(),
  nextAction: text("next_action").notNull(),
  rank: integer().notNull(),
});

export const jobs = pgTable(
  "jobs",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: text().notNull(),
    userId: text("user_id"),
    payload: jsonb().notNull(),
    status: jobStatus().notNull().default("queued"),
    attempts: integer().notNull().default(0),
    error: text(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    usage: jsonb().$type<ReportUsage>(),
    runAfter: timestamp("run_after", { withTimezone: true }).notNull().defaultNow(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("jobs_status_idx").on(t.status), index("jobs_user_id_idx").on(t.userId)],
);

export const readUsage = pgTable("read_usage", {
  id: uuid().primaryKey(),
  reportId: text("report_id"),
  usage: jsonb().$type<ReportUsage>().notNull(),
  createdAt: createdAt(),
});

export const paymentOrders = pgTable(
  "payment_orders",
  {
    id: uuid().primaryKey(),
    userId: text("user_id"),
    packId: text("pack_id").notNull(),
    credits: integer().notNull(),
    amount: integer().notNull(),
    providerPaymentId: text("provider_payment_id").unique(),
    status: paymentOrderStatus().notNull().default("created"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("payment_orders_user_id_idx").on(t.userId)],
);

/**
 * Ledger deltas sum to the balance.
 *
 * @remarks
 * Unique provider payment and refund IDs prevent repeated debits or credits. One purchase per order also
 * guards against distinct webhook payments for the same order.
 */
export const creditsLedger = pgTable(
  "credits_ledger",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text("user_id"),
    delta: integer().notNull(),
    reason: creditReason().notNull(),
    reportId: uuid("report_id"),
    paymentOrderId: uuid("payment_order_id").references(() => paymentOrders.id),
    paymentRef: text("payment_ref").unique(),
    note: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index("credits_ledger_user_id_idx").on(t.userId),
    index("credits_ledger_report_id_idx").on(t.reportId),
    uniqueIndex("credits_ledger_one_purchase_per_order_idx")
      .on(t.paymentOrderId)
      .where(sql`${t.reason} = 'purchase'`),
  ],
);

export const markerAliasSuggestions = pgTable("marker_alias_suggestions", {
  id: uuid().primaryKey().defaultRandom(),
  reportMarkerId: uuid("report_marker_id")
    .notNull()
    .references(() => reportMarkers.id, { onDelete: "cascade" }),
  rawName: text("raw_name").notNull(),
  unit: text(),
  suggestedMarkerKey: text("suggested_marker_key"),
  createdAt: createdAt(),
});

/** Storing only the token hash prevents a database copy from granting report access. */
export const reportShares = pgTable(
  "report_shares",
  {
    id: uuid().primaryKey().defaultRandom(),
    reportId: uuid("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("report_shares_report_id_idx").on(t.reportId)],
);

export const reportShareOpens = pgTable(
  "report_share_opens",
  {
    id: uuid().primaryKey().defaultRandom(),
    shareId: uuid("share_id")
      .notNull()
      .references(() => reportShares.id, { onDelete: "cascade" }),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("report_share_opens_share_id_idx").on(t.shareId)],
);

/** Report deletion leaves answer sentences intact, while clearing chat erases both texts but retains usage. */
export const assistantQuestions = pgTable(
  "assistant_questions",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    profileId: uuid("profile_id").references(() => profiles.id, { onDelete: "set null" }),
    focusReportId: uuid("focus_report_id").references(() => reports.id, { onDelete: "set null" }),
    question: text(),
    answer: text(),
    refusalKind: text("refusal_kind", { enum: assistantRefusalKinds }),
    rules: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    model: text(),
    usage: jsonb().$type<StepUsage>(),
    costCents: doublePrecision("cost_cents").notNull().default(0),
    charged: boolean().notNull().default(false),
    flaggedAt: timestamp("flagged_at", { withTimezone: true }),
    clearedAt: timestamp("cleared_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("assistant_questions_profile_id_created_at_idx").on(t.profileId, t.createdAt),
    index("assistant_questions_user_id_idx").on(t.userId),
  ],
);

/** Append new acceptances to preserve proof of consent for each version. */
export const consentRecords = pgTable(
  "consent_records",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    kind: text({ enum: consentKinds }).notNull(),
    policyVersion: text("policy_version").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
    withdrawnAt: timestamp("withdrawn_at", { withTimezone: true }),
    userAgentHash: text("user_agent_hash"),
  },
  (t) => [
    uniqueIndex("consent_records_one_per_version_idx")
      .on(t.userId, t.kind, t.policyVersion)
      .where(sql`${t.withdrawnAt} is null`),
    check("consent_records_kind", sql`${t.kind} in ('terms', 'health_data', 'assistant_review')`),
    check("consent_records_policy_version", sql`${t.policyVersion} <> ''`),
  ],
);

/** The master ID prefix lets rotation rewrap user keys without rewriting encrypted fields. */
export const userKeys = pgTable("user_keys", {
  id: uuid().primaryKey().defaultRandom(),
  userId: text("user_id").notNull().unique(),
  keyId: text("key_id").notNull(),
  wrappedKey: text("wrapped_key").notNull(),
  createdAt: createdAt(),
});

const assistantReviewVerdicts = ["pass", "minor", "critical"] as const;
export type AssistantReviewVerdict = (typeof assistantReviewVerdicts)[number];

export const assistantReviews = pgTable(
  "assistant_reviews",
  {
    id: uuid().primaryKey().defaultRandom(),
    questionId: uuid("question_id")
      .notNull()
      .unique()
      .references(() => assistantQuestions.id, { onDelete: "cascade" }),
    verdict: text({ enum: assistantReviewVerdicts }).notNull(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check("assistant_reviews_verdict", sql`${t.verdict} in ('pass', 'minor', 'critical')`)],
);

export const clearedQuestion = {
  question: null,
  answer: null,
  refusalKind: null,
  focusReportId: null,
  clearedAt: sql`now()`,
};

type DeletionCounts = {
  profiles: number;
  reports: number;
  files: number;
  questions?: number;
  consents?: number;
};

/** Retain only the hashed user ID for two years after deletion. */
export const deletionLog = pgTable(
  "deletion_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    userIdHash: text("user_id_hash").notNull(),
    scope: text({ enum: ["account"] }).notNull(),
    counts: jsonb().$type<DeletionCounts>().notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("deletion_log_user_id_hash_idx").on(t.userIdHash)],
);

export const storageDeletions = pgTable("storage_deletions", {
  storagePath: text("storage_path").primaryKey(),
  verifyAfter: timestamp("verify_after", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}).enableRLS();
