import Anthropic from "@anthropic-ai/sdk";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { expect, onTestFinished, test, vi } from "vitest";
import { AppError } from "../common/errors.js";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import {
  consentRecords,
  creditsLedger,
  jobs,
  profiles,
  readUsage,
  reportFiles,
  reports,
  storageDeletions,
  studies,
  userKeys,
} from "../db/schema.js";
import { forgetUserKey } from "../db/user-keys.js";
import * as storage from "../lib/storage.js";
import { log } from "../middleware/logger.js";
import { retryFailedReport } from "../modules/admin/admin.service.js";
import { giveConsents } from "../modules/consents/index.js";
import { findBalance } from "../modules/credits/credits.repo.js";
import { assertCanRetryReport } from "../modules/credits/index.js";
import { reportUsage, usageTotals } from "../modules/extraction/index.js";
import { listFindings } from "../modules/findings/index.js";
import { deleteMe } from "../modules/me/me.service.js";
import { deleteProfile } from "../modules/profiles/profiles.repo.js";
import { failReport, processReport, retryReport } from "../modules/reports/index.js";
import * as reportsRepo from "../modules/reports/reports.repo.js";
import { deleteReport, deleteReportById } from "../modules/reports/reports.service.js";
import * as spend from "../modules/spend/index.js";
import { parkIfOverBudget } from "./budget.js";
import * as jobsRepo from "./jobs.repo.js";
import { startWorker } from "./worker.js";

const { getSpendSummary, recordUsage, resumeParkedJobs } = spend;
const create = vi.hoisted(() => vi.fn());

vi.mock("../lib/delete-sign-in.js", () => ({ deleteSignIn: async () => undefined }));
vi.mock("../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/anthropic.js")>()),
  anthropic: { messages: { create } },
}));

function classificationResponse() {
  return {
    content: [{ type: "tool_use", name: "classify_pages", input: { pages: ["raw_image"] } }],
    usage: {
      input_tokens: 7,
      cache_read_input_tokens: 3,
      cache_creation_input_tokens: 2,
      output_tokens: 5,
    },
  };
}

async function workerJob(attempts: number) {
  create.mockReset().mockResolvedValue(classificationResponse());
  const cap = env.CLAUDE_MONTHLY_CAP_CENTS;
  env.CLAUDE_MONTHLY_CAP_CENTS = (await spend.getSpendSummary()).costCents + 100;
  const userId = randomUUID();
  const profileId = randomUUID();
  const reportId = randomUUID();
  const id = randomUUID();
  const remove = vi.spyOn(storage, "remove").mockRejectedValue(new Error("Storage unavailable"));
  onTestFinished(async () => {
    env.CLAUDE_MONTHLY_CAP_CENTS = cap;
    remove.mockRestore();
    forgetUserKey(userId);
    await db.delete(jobs).where(eq(jobs.userId, userId));
    await db.delete(creditsLedger).where(eq(creditsLedger.userId, userId));
    await db.delete(profiles).where(eq(profiles.id, profileId));
    await db.delete(userKeys).where(eq(userKeys.userId, userId));
  });
  await db.insert(profiles).values({
    id: profileId,
    ownerUserId: userId,
    name: "Test",
    relation: "self",
    ancestry: "unknown",
  });
  await db.insert(reports).values({ id: reportId, profileId, sourceKind: "pdf" });
  await db.insert(creditsLedger).values({ userId, reason: "grant", delta: 1 });
  await db.insert(userKeys).values({ userId, keyId: "test", wrappedKey: "unavailable.test" });
  const usage = reportUsage();
  usage.extract.inputTokens = 12;
  await db.insert(jobs).values({
    id,
    userId,
    payload: { userId, reportId },
    kind: "process_report",
    attempts,
    ...(attempts >= 3 && {
      status: "running" as const,
      updatedAt: sql`now() - interval '11 minutes'`,
      error: "Read failed",
    }),
    usage,
    runAfter: new Date("1900-01-01T00:00:00Z"),
  });

  return { id, userId, profileId, reportId, usage };
}

async function filmJob(attempts: number) {
  const job = await workerJob(attempts);
  const { reportId, userId } = job;
  await db.delete(userKeys).where(eq(userKeys.userId, userId));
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
  return { ...job, image, download };
}

async function unclassifiedFilm(cents = 0) {
  const film = await filmJob(0);
  await db
    .update(reportFiles)
    .set({ pageClasses: null })
    .where(eq(reportFiles.reportId, film.reportId));
  await db.update(jobs).set({ usage: null }).where(eq(jobs.id, film.id));
  if (cents) {
    const usage = reportUsage();
    usage.extract.model = "claude-sonnet-5-5";
    usage.extract.outputTokens = cents * 1_000;
    await db.insert(jobs).values({
      userId: film.userId,
      kind: "lost_usage",
      payload: { userId: film.userId },
      status: "failed",
      usage,
    });
    env.CLAUDE_MONTHLY_CAP_CENTS += cents;
  }
  return film;
}

async function expectStoppedRead({ id, reportId, userId }: FilmJob, error: string) {
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job).toMatchObject({ status: "failed", attempts: 1 });
  expect(await reportsRepo.findReportById(userId, reportId)).toMatchObject({
    status: "failed",
    error,
  });
  expect(await findBalance(userId)).toBe(1);
  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, reportId))
    .orderBy(creditsLedger.delta);
  expect(entries).toEqual([
    { reason: "upload", delta: -1 },
    { reason: "refund", delta: 1 },
  ]);
}

const dailyLimitMessage = "You reached your limit for reading reports today. Try again tomorrow.";

function outputTokensFor(cents: number) {
  const price = spend.stepCostCents({ ...reportUsage().extract, outputTokens: 1_000_000 });
  return Math.ceil((cents * 1_000_000) / price);
}

function classifyLab(cents: number) {
  const outputTokens = outputTokensFor(cents);
  create.mockResolvedValueOnce({
    content: [{ type: "tool_use", name: "classify_pages", input: { pages: ["lab_panel"] } }],
    usage: { input_tokens: 0, output_tokens: outputTokens },
  });
  return outputTokens;
}

const refusedExtraction = {
  stop_reason: "refusal",
  content: [],
  usage: { input_tokens: 0, output_tokens: 500 },
};

test("classification cost counts while extraction is pending", async () => {
  const { id, userId } = await unclassifiedFilm();
  const outputTokens = classifyLab(10);
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  create.mockImplementationOnce(async () => {
    await blocked;
    return refusedExtraction;
  });
  const finished = startWorker().stop();
  try {
    await vi.waitFor(() => expect(create).toHaveBeenCalledTimes(2), { timeout: 5_000 });
    expect(await spend.userCostCentsLastDay(userId)).toBeCloseTo(10, 8);
    const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
    expect(job).toMatchObject({
      status: "running",
      outputTokens,
      usage: { classify: { outputTokens } },
    });
  } finally {
    release();
    await finished;
  }
});

test("a classification timeout saves its allowance while the job is still running", async () => {
  const { id } = await unclassifiedFilm();
  create.mockRejectedValueOnce(new Anthropic.APIConnectionTimeoutError());
  const saveJobUsage = jobsRepo.saveJobUsage;
  let saved: jobsRepo.Job | undefined;
  const save = vi.spyOn(jobsRepo, "saveJobUsage").mockImplementationOnce(async (claim, totals) => {
    const count = await saveJobUsage(claim, totals);
    [saved] = await db.select().from(jobs).where(eq(jobs.id, id));
    return count;
  });
  onTestFinished(() => save.mockRestore());

  await startWorker().stop();

  expect(saved).toMatchObject({
    status: "running",
    inputTokens: 0,
    outputTokens: 0,
    usage: { classify: { unrecordedCalls: 1, unrecordedOutputTokens: 16_000 } },
  });
  expect(saved?.usage?.classify.unrecordedInputTokens).toBeGreaterThan(4_800);
});

test("a usage save failure logs the step and lets the read finish", async () => {
  const { id, reportId } = await unclassifiedFilm();
  const save = vi.spyOn(jobsRepo, "saveJobUsage").mockRejectedValueOnce(new Error("Write failed"));
  const errors = vi.spyOn(log, "error");
  onTestFinished(() => {
    save.mockRestore();
    errors.mockRestore();
  });
  await startWorker().stop();

  expect(errors).toHaveBeenCalledWith(
    `worker job=${id} kind=process_report attempt=1 step=save_usage error=Write failed`,
  );
  expect(await reportsRepo.findReportStatus(reportId)).toBe("done");
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job).toMatchObject({ status: "done", attempts: 1, inputTokens: 12, outputTokens: 5 });
});

test("a stale attempt counts classification and extraction once each", async () => {
  const { id, userId } = await unclassifiedFilm();
  const outputTokens = classifyLab(10);
  create.mockImplementationOnce(async () => {
    await db
      .update(jobs)
      .set({ updatedAt: sql`now() - interval '11 minutes'` })
      .where(eq(jobs.id, id));
    await jobsRepo.claimJob();
    return refusedExtraction;
  });
  await startWorker().stop();

  const rows = await db.select().from(jobs).where(eq(jobs.userId, userId));
  expect(rows.find((row) => row.id === id)).toMatchObject({ attempts: 2, status: "running" });
  expect(rows.reduce((sum, row) => sum + (row.outputTokens ?? 0), 0)).toBe(
    outputTokens + refusedExtraction.usage.output_tokens,
  );
  const extract = { ...reportUsage().extract, outputTokens: refusedExtraction.usage.output_tokens };
  const cost = 10 + spend.stepCostCents(extract);
  expect(await spend.userCostCentsLastDay(userId)).toBeCloseTo(cost, 8);
});

test("classification at 60% of the daily limit still allows extraction", async () => {
  await unclassifiedFilm();
  classifyLab(spend.userDailyCostCapCents * 0.6);
  create.mockResolvedValueOnce(refusedExtraction);
  await startWorker().stop();

  expect(create).toHaveBeenCalledTimes(2);
  expect(create.mock.calls[1]![0]).toMatchObject({ tools: [{ name: "record_extraction" }] });
});

test("lost usage at the daily limit stops the first attempt before Claude and refunds it", async () => {
  const film = await unclassifiedFilm(spend.userDailyCostCapCents);
  await startWorker().stop();

  expect(create).not.toHaveBeenCalled();
  await expectStoppedRead(
    film,
    "You reached your limit for reading reports today. Try again tomorrow.",
  );
});

test.each(["no", "near-limit"])("a user with %s prior spend finishes the read", async (prior) => {
  const cents = prior === "no" ? 0 : spend.userDailyCostCapCents - 0.5;
  const film = await unclassifiedFilm(cents);
  await startWorker().stop();

  expect(create).toHaveBeenCalledTimes(1);
  const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
  expect(job).toMatchObject({ status: "done", attempts: 1 });
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("done");
  await expectSingleDebit(film);
});

async function failedFilmAtLimit() {
  const film = await unclassifiedFilm(spend.userDailyCostCapCents);
  await giveConsents(film.userId, ["health_data"]);
  onTestFinished(async () => {
    await db.delete(consentRecords).where(eq(consentRecords.userId, film.userId));
  });
  await startWorker().stop();
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("failed");
  expect(create).not.toHaveBeenCalled();
  return film;
}

async function prioritizeQueuedReport(userId: string) {
  await db
    .update(jobs)
    .set({ runAfter: new Date("1900-01-01T00:00:00Z") })
    .where(
      and(eq(jobs.userId, userId), eq(jobs.kind, "process_report"), eq(jobs.status, "queued")),
    );
}

test("an operator retry marks the job already queued by the user", async () => {
  const { userId, reportId } = await failedFilmAtLimit();
  await reportsRepo.requeueFailedReport(userId, reportId, assertCanRetryReport);
  await reportsRepo.requeueFailedReport(userId, reportId, () => {}, true);

  const queued = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.userId, userId), eq(jobs.status, "queued")));
  expect(queued).toMatchObject([{ payload: { userId, reportId, operatorRetry: true } }]);
});

test.each([
  { reason: "daily limit", error: dailyLimitMessage, expected: dailyLimitMessage },
  {
    reason: "provider failure",
    error: "Provider rate limit exceeded",
    expected: "We could not read this report. Try again in a few minutes.",
  },
])("reclaim shows the safe report message for a $reason", async ({ error, expected }) => {
  const { id, userId, reportId } = await filmJob(3);
  await db.update(jobs).set({ error }).where(eq(jobs.id, id));
  await startWorker().stop();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job).toMatchObject({ attempts: 4, status: "failed" });
  expect(await reportsRepo.findReportById(userId, reportId)).toMatchObject({
    status: "failed",
    error: expected,
  });
});

test("reclaim hides a storage error that matches a problem message", async () => {
  const { id, userId, reportId, download } = await filmJob(1);
  download.mockRejectedValueOnce(new Error("Service Unavailable"));
  await startWorker().stop();
  const [retry] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(retry).toMatchObject({ status: "queued", attempts: 2 });

  await prioritizeQueuedReport(userId);
  expect(await jobsRepo.claimJob()).toMatchObject({ id, attempts: 3 });
  await db
    .update(jobs)
    .set({ updatedAt: sql`now() - interval '11 minutes'` })
    .where(eq(jobs.id, id));
  await startWorker().stop();

  expect(await reportsRepo.findReportById(userId, reportId)).toMatchObject({
    status: "failed",
    error: "We could not read this report. Try again in a few minutes.",
  });
  expect(retry?.error).toBe("Internal: Service Unavailable");
  const [reclaimed] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(reclaimed).toMatchObject({ status: "failed", attempts: 4 });
  expect(download).toHaveBeenCalledTimes(1);
});

test("an operator retry at the limit survives a budget pause and a worker retry", async () => {
  const { userId, reportId, profileId } = await failedFilmAtLimit();
  await retryFailedReport(reportId);
  await prioritizeQueuedReport(userId);
  const cap = env.CLAUDE_MONTHLY_CAP_CENTS;
  env.CLAUDE_MONTHLY_CAP_CENTS = 0;
  await startWorker().stop();
  expect(await reportsRepo.findReportStatus(reportId)).toBe("paused");
  env.CLAUDE_MONTHLY_CAP_CENTS = cap;
  const claim = vi.spyOn(jobsRepo, "claimJob").mockResolvedValueOnce(undefined);
  onTestFinished(() => claim.mockRestore());
  await startWorker().stop();
  await prioritizeQueuedReport(userId);
  create.mockRejectedValueOnce(new Error("Connection lost"));
  await startWorker().stop();
  const [retry] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.userId, userId), eq(jobs.status, "queued")));
  expect(retry).toMatchObject({ attempts: 1 });
  await prioritizeQueuedReport(userId);
  const { classify } = reportUsage();
  const price = spend.stepCostCents({ ...classify, outputTokens: 1_000_000 });
  classify.outputTokens = Math.ceil((spend.userDailyCostCapCents * 1_000_000) / price);
  create.mockResolvedValueOnce({
    content: [{ type: "tool_use", name: "classify_pages", input: { pages: ["raw_image"] } }],
    usage: { input_tokens: 0, output_tokens: classify.outputTokens },
  });
  const monthly = (await spend.getSpendSummary()).costCents;
  await startWorker().stop();

  expect(create).toHaveBeenCalledTimes(2);
  expect(await reportsRepo.findReportStatus(reportId)).toBe("done");
  const [done] = await db.select().from(jobs).where(eq(jobs.id, retry!.id));
  expect(done).toMatchObject({ status: "done", attempts: 2, userId });
  const cost = spend.stepCostCents(classify);
  expect((await spend.getSpendSummary()).costCents).toBeCloseTo(monthly + cost);
  await db
    .update(jobs)
    .set({ updatedAt: sql`now() - interval '25 hours'` })
    .where(and(eq(jobs.userId, userId), eq(jobs.kind, "lost_usage")));
  const held = retry!.usage!.classify;
  expect(held).toMatchObject({
    unrecordedCalls: 1,
    unrecordedInputTokens: expect.any(Number),
    unrecordedOutputTokens: 16_000,
  });
  const allowance = spend.stepCostCents(held);
  expect(await spend.userCostCentsLastDay(userId)).toBeCloseTo(cost + allowance, 8);
  env.CLAUDE_MONTHLY_CAP_CENTS += cost;

  const next = randomUUID();
  onTestFinished(async () => {
    await db.delete(reportFiles).where(eq(reportFiles.reportId, next));
    await db.delete(storageDeletions).where(eq(storageDeletions.storagePath, next));
  });
  await db.insert(creditsLedger).values({ userId, reason: "grant", delta: 1 });
  await db.insert(reports).values({ id: next, profileId, sourceKind: "photos", status: "draft" });
  await db.insert(reportFiles).values({
    reportId: next,
    storagePath: next,
    mime: "image/jpeg",
    size: 100,
    pageClasses: ["lab_panel"],
  });
  await reportsRepo.queueDraftReport(userId, next);
  await prioritizeQueuedReport(userId);
  await startWorker().stop();
  expect(create).toHaveBeenCalledTimes(2);
  expect(await reportsRepo.findReportById(userId, next)).toMatchObject({
    status: "failed",
    error: "You reached your limit for reading reports today. Try again tomorrow.",
  });
  expect(await findBalance(userId)).toBe(1);
});

test.each(["refusal", "max_tokens"])(
  "an operator retry ends on %s and a new user retry still obeys the daily limit",
  async (reason) => {
    const { userId, reportId } = await failedFilmAtLimit();
    await retryFailedReport(reportId);
    await prioritizeQueuedReport(userId);
    create.mockResolvedValueOnce({
      stop_reason: reason,
      content: [],
      usage: { input_tokens: 7, output_tokens: 5 },
    });
    await startWorker().stop();
    expect(await reportsRepo.findReportById(userId, reportId)).toMatchObject({
      status: "failed",
      error: "We could not read this report. Upload clearer photos or a smaller PDF.",
    });
    expect(await findBalance(userId)).toBe(1);
    await retryReport(userId, reportId);
    await prioritizeQueuedReport(userId);
    await startWorker().stop();
    expect(create).toHaveBeenCalledTimes(1);
    expect(await reportsRepo.findReportById(userId, reportId)).toMatchObject({
      status: "failed",
      error: "You reached your limit for reading reports today. Try again tomorrow.",
    });
    expect(await findBalance(userId)).toBe(1);
  },
);

const stoppedSteps = [
  { step: "classification", tool: "classify_pages" },
  { step: "extraction", tool: "record_extraction" },
  { step: "mapping", tool: "map_markers" },
  { step: "study page", tool: "record_studies" },
  { step: "narrative", tool: "write_narrative" },
  { step: "findings", tool: "write_findings" },
];

async function filmForStep(step: string) {
  const film = await filmJob(0);
  const study = step === "study page" || step === "findings";
  const pageClass = study ? "imaging_report" : "lab_panel";
  await db
    .update(reportFiles)
    .set({ pageClasses: step === "classification" ? null : [pageClass] })
    .where(eq(reportFiles.reportId, film.reportId));
  const inputs: Record<string, unknown> = {
    record_extraction: {
      age: 37,
      panels: [
        {
          name: null,
          rows: [
            ["Haemoglobin", 13.5, "g/dL", null, 1],
            ["Mystery Factor", 7, "U", null, 1],
          ],
        },
      ],
    },
    map_markers: { mappings: [{ index: 1, markerKey: null }] },
    record_studies: {
      ageYears: 37,
      studies: [
        {
          page: 1,
          kind: "ultrasound",
          bodyRegion: "Pelvis",
          performedAt: "2025-02-01",
          signedBy: null,
          findings: null,
          impression: "Heterogenous, solid, round to oval mass lesion in left adnexa.",
          familyHistory: null,
          measurements: [],
        },
      ],
    },
  };
  return { film, inputs };
}

test.each(
  ["refusal", "max_tokens"].flatMap((reason) => stoppedSteps.map((row) => ({ ...row, reason }))),
)("a stopped call at $step with $reason runs once", async ({ step, tool, reason }) => {
  const { film, inputs } = await filmForStep(step);
  const calls: string[] = [];
  create.mockImplementation(async ({ tools }: { tools: { name: string }[] }) => {
    const name = tools[0]!.name;
    calls.push(name);
    const usage = { input_tokens: 7, output_tokens: 5 };
    if (name === tool) return { stop_reason: reason, content: [], usage };
    return { content: [{ type: "tool_use", name, input: inputs[name] }], usage };
  });

  for (let attempt = 0; attempt < 3; attempt++) {
    await startWorker().stop();
    const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
    if (job?.status !== "queued") break;
    await db
      .update(jobs)
      .set({ runAfter: sql`now()` })
      .where(eq(jobs.id, film.id));
  }

  expect(calls.filter((name) => name === tool)).toHaveLength(1);
  const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
  if (step !== "narrative" && step !== "findings") {
    expect(job).toMatchObject({ status: "failed", attempts: 1 });
    expect(await reportsRepo.findReportById(film.userId, film.reportId)).toMatchObject({
      status: "failed",
      error: "We could not read this report. Upload clearer photos or a smaller PDF.",
    });
    expect(await findBalance(film.userId)).toBe(1);
    const entries = await db
      .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
      .from(creditsLedger)
      .where(eq(creditsLedger.reportId, film.reportId))
      .orderBy(creditsLedger.delta);
    expect(entries).toEqual([
      { reason: "upload", delta: -1 },
      { reason: "refund", delta: 1 },
    ]);
    return;
  }
  expect(job).toMatchObject({ status: "done", attempts: 1 });
  const [report] = await db.select().from(reports).where(eq(reports.id, film.reportId));
  expect(report?.status).toBe("done");
  await expectSingleDebit(film);
  if (step === "narrative") {
    expect(report).toMatchObject({ narrative: null, narrativeStatus: "failed" });
  } else {
    expect(await listFindings(film.reportId)).toContainEqual(
      expect.objectContaining({
        kind: "study_alert",
        body: "Your ultrasound report prints this line. Ask your doctor about this line of the report.",
      }),
    );
  }
});

test.each([
  { step: "narrative", calls: ["record_extraction", "map_markers"] },
  { step: "findings", calls: ["record_studies"] },
])("losing the claim before $step leaves the report unfinished", async ({ step, calls }) => {
  const { film, inputs } = await filmForStep(step);
  await db.update(jobs).set({ usage: null }).where(eq(jobs.id, film.id));
  const paid: string[] = [];
  let reclaimed: jobsRepo.Job | undefined;
  create.mockImplementation(async ({ tools }: { tools: { name: string }[] }) => {
    const name = tools[0]!.name;
    paid.push(name);
    if (name === calls.at(-1)) {
      await ageJob(film.id);
      reclaimed = await jobsRepo.claimJob();
    }
    return {
      content: [{ type: "tool_use", name, input: inputs[name] }],
      usage: { input_tokens: 7, output_tokens: 5 },
    };
  });
  const info = vi.spyOn(log, "info");
  onTestFinished(() => info.mockRestore());

  await startWorker().stop();

  expect(reclaimed).toMatchObject({ id: film.id, attempts: 2, status: "running" });
  expect(paid).toEqual(calls);
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("processing");
  const rows = await db.select().from(jobs).where(eq(jobs.userId, film.userId));
  expect(rows.find((row) => row.id === film.id)).toEqual(reclaimed);
  expect(reclaimed?.inputTokens ?? 0).toBe(7 * (calls.length - 1));
  expect(reclaimed?.outputTokens ?? 0).toBe(5 * (calls.length - 1));
  expect(rows.filter((row) => row.kind === "lost_usage")).toMatchObject([
    { inputTokens: 7, outputTokens: 5 },
  ]);
  expect(info).toHaveBeenCalledWith(
    `worker job=${film.id} kind=process_report attempt=1 status=stale`,
  );
  await expectSingleDebit(film);
});

test.each(["narrative", "findings"])(
  "a provider failure during %s cannot save a fallback after reclaim",
  async (step) => {
    const { film, inputs } = await filmForStep(step);
    let reclaimed: jobsRepo.Job | undefined;
    create.mockImplementation(async ({ tools }: { tools: { name: string }[] }) => {
      const name = tools[0]!.name;
      if (name === `write_${step}`) {
        await ageJob(film.id);
        reclaimed = await jobsRepo.claimJob();
        throw new Error("Provider unavailable");
      }
      return {
        content: [{ type: "tool_use", name, input: inputs[name] }],
        usage: { input_tokens: 7, output_tokens: 5 },
      };
    });
    const info = vi.spyOn(log, "info");
    onTestFinished(() => info.mockRestore());

    await startWorker().stop();

    expect(reclaimed).toMatchObject({ id: film.id, attempts: 2, status: "running" });
    expect(await reportsRepo.findReportStatus(film.reportId)).toBe("processing");
    expect(await listFindings(film.reportId)).toEqual([]);
    expect(await db.$count(studies, eq(studies.reportId, film.reportId))).toBe(0);
    expect(info).toHaveBeenCalledWith(
      `worker job=${film.id} kind=process_report attempt=1 status=stale`,
    );
    await expectSingleDebit(film);
  },
);

test("a renewal error is logged and classification finishes without a retry", async () => {
  const film = await unclassifiedFilm();
  const error = vi.spyOn(log, "error");
  const warn = vi.spyOn(log, "warn");
  const renew = vi.spyOn(jobsRepo, "renewClaim").mockRejectedValueOnce(new Error("Renewal outage"));
  onTestFinished(() => {
    renew.mockRestore();
    error.mockRestore();
    warn.mockRestore();
  });

  await startWorker().stop();

  expect(create).toHaveBeenCalledTimes(1);
  expect([...error.mock.calls, ...warn.mock.calls].flat().join(" ")).toMatch(/renew/i);
  const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
  expect(job).toMatchObject({ status: "done", attempts: 1, inputTokens: 12, outputTokens: 5 });
  await expectSingleDebit(film);
});

test.each(["narrative", "findings"])(
  "a renewal error before %s still lets the provider answer",
  async (step) => {
    const { film, inputs } = await filmForStep(step);
    const renew = vi.spyOn(jobsRepo, "renewClaim");
    onTestFinished(() => renew.mockRestore());
    const paid: string[] = [];
    create.mockImplementation(async ({ tools }: { tools: { name: string }[] }) => {
      const name = tools[0]!.name;
      paid.push(name);
      const usage = { input_tokens: 7, output_tokens: 5 };
      if (name === `write_${step}`) return { stop_reason: "refusal", content: [], usage };
      if (name === "map_markers" || name === "record_studies") {
        renew.mockRejectedValueOnce(new Error("Renewal outage"));
      }
      return { content: [{ type: "tool_use", name, input: inputs[name] }], usage };
    });

    await startWorker().stop();

    expect(paid).toContain(`write_${step}`);
    const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
    expect(job).toMatchObject({ status: "done", attempts: 1 });
    await expectSingleDebit(film);
  },
);

async function stalledExtraction() {
  const { film, inputs } = await filmForStep("mapping");
  const response = {
    content: [{ type: "tool_use", name: "record_extraction", input: inputs.record_extraction }],
    usage: { input_tokens: 7, output_tokens: 5 },
  };
  const finish = await stallCall((call) => create.mockImplementationOnce(call), response);
  return { ...film, finish: () => finish(response) };
}

test("completion during extraction stops mapping and closes the job with its usage", async () => {
  const film = await stalledExtraction();
  await db.update(reports).set({ status: "done", score: 84 }).where(eq(reports.id, film.reportId));

  await film.finish();

  expect(create).toHaveBeenCalledTimes(1);
  const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
  expect(job).toMatchObject({
    status: "done",
    attempts: 1,
    error: null,
    inputTokens: 19,
    outputTokens: 5,
    usage: { extract: { inputTokens: 19, outputTokens: 5 } },
  });
  const [report] = await db.select().from(reports).where(eq(reports.id, film.reportId));
  expect(report).toMatchObject({ status: "done", score: 84 });
  await expectSingleDebit(film);
});

test("profile deletion during extraction stops mapping and refunds exactly once", async () => {
  const film = await stalledExtraction();
  await deleteProfile(film.userId, film.profileId);

  await film.finish();

  expect(create).toHaveBeenCalledTimes(1);
  expect(await findBalance(film.userId)).toBe(1);
  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, film.reportId))
    .orderBy(creditsLedger.delta);
  expect(entries).toEqual([
    { reason: "upload", delta: -1 },
    { reason: "refund", delta: 1 },
  ]);
});

test.each(["deletion", "requeue"])(
  "report %s during extraction makes the worker stale before mapping",
  async (event) => {
    const film = await stalledExtraction();
    const info = vi.spyOn(log, "info");
    onTestFinished(() => info.mockRestore());
    if (event === "deletion") {
      await db.update(reports).set({ status: "done" }).where(eq(reports.id, film.reportId));
      expect(await deleteReportById(film.userId, film.reportId)).toEqual({ deletedCount: 1 });
    } else {
      await failReport(film.reportId, new Error("Read failed"), { id: film.id, attempts: 1 });
      await reportsRepo.requeueFailedReport(film.userId, film.reportId, assertCanRetryReport);
      expect(await reportsRepo.findReportStatus(film.reportId)).toBe("queued");
    }

    await film.finish();

    expect(create).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith(
      `worker job=${film.id} kind=process_report attempt=1 status=stale`,
    );
  },
);

test("a stale worker at the daily cap cannot save fallback findings", async () => {
  const { film, inputs } = await filmForStep("findings");
  let reclaimed: jobsRepo.Job | undefined;
  let dailyCost = 0;
  create.mockImplementationOnce(async () => {
    await ageJob(film.id);
    reclaimed = await jobsRepo.claimJob();
    const usage = reportUsage();
    usage.extract.model = "claude-sonnet-5-5";
    usage.extract.outputTokens = spend.userDailyCostCapCents * 1_000;
    await recordUsage(film.userId, usage);
    dailyCost = await spend.userCostCentsLastDay(film.userId);
    return {
      content: [{ type: "tool_use", name: "record_studies", input: inputs.record_studies }],
      usage: { input_tokens: 7, output_tokens: 5 },
    };
  });

  await startWorker().stop();

  expect(reclaimed).toMatchObject({ id: film.id, attempts: 2, status: "running" });
  expect(dailyCost).toBeGreaterThanOrEqual(spend.userDailyCostCapCents);
  expect(create).toHaveBeenCalledTimes(1);
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("processing");
  expect(await db.$count(studies, eq(studies.reportId, film.reportId))).toBe(0);
  expect(await listFindings(film.reportId)).toEqual([]);
});

async function ageJob(id: string) {
  await db
    .update(jobs)
    .set({ updatedAt: sql`now() - interval '11 minutes'` })
    .where(eq(jobs.id, id));
}

test("a worker stops calling Claude when its job is reclaimed mid-call", async () => {
  const { id, reportId, image, download } = await unclassifiedFilm();
  const storagePath = randomUUID();
  const second = await sharp(image).negate().jpeg().toBuffer();
  download.mockImplementation(async (path) => (path === storagePath ? second : image));
  onTestFinished(async () => {
    await db.delete(reportFiles).where(eq(reportFiles.storagePath, storagePath));
    await db.delete(storageDeletions).where(eq(storageDeletions.storagePath, storagePath));
  });
  await db.insert(reportFiles).values({
    reportId,
    storagePath,
    mime: "image/jpeg",
    size: second.length,
    pageIndex: 1,
  });

  let reclaimed: jobsRepo.Job | undefined;
  create.mockImplementationOnce(async () => {
    await ageJob(id);
    reclaimed = await jobsRepo.claimJob();
    return classificationResponse();
  });
  await startWorker().stop();

  expect(reclaimed).toMatchObject({ id, attempts: 2 });
  expect(create).toHaveBeenCalledTimes(1);
});

test("a Claude network error queues a retry and keeps the debit", async () => {
  const film = await unclassifiedFilm();
  create.mockRejectedValueOnce(new Error("Connection lost"));
  await startWorker().stop();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
  expect(job).toMatchObject({ status: "queued", attempts: 1 });
  await expectSingleDebit(film);
});

test("an operator can reclassify a completed report at the daily limit", async () => {
  const { id, reportId, userId } = await unclassifiedFilm(spend.userDailyCostCapCents);
  await db.update(jobs).set({ status: "done" }).where(eq(jobs.id, id));
  await db.update(reports).set({ status: "done" }).where(eq(reports.id, reportId));
  await db.insert(creditsLedger).values({ userId, reportId, reason: "upload", delta: -1 });

  await expect(processReport(reportId, reportUsage(), true)).resolves.toBe(true);
  expect(create).toHaveBeenCalledTimes(1);
  await expectSingleDebit({ reportId, userId });
});

test("an unreadable image fails on the first attempt and refunds the credit once", async () => {
  const { id, userId, reportId, download } = await filmJob(0);
  download.mockResolvedValueOnce(Buffer.from("invalid image"));
  const update = vi.spyOn(reportsRepo, "updateReportStatus");
  onTestFinished(() => update.mockRestore());

  await startWorker().stop();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  const report = await reportsRepo.findReportById(userId, reportId);
  expect(job).toMatchObject({ status: "failed", attempts: 1, inputTokens: 12 });
  expect(report?.status).toBe("failed");
  expect(report?.error).toBe("We could not open the photos. Upload JPEG or PNG photos.");
  expect(update.mock.calls.filter(([, status]) => status === "failed")).toHaveLength(1);
  expect(await findBalance(userId)).toBe(1);
  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, reportId))
    .orderBy(creditsLedger.delta);
  expect(entries).toEqual([
    { reason: "upload", delta: -1 },
    { reason: "refund", delta: 1 },
  ]);
});

test("reclaim retries the failed status write without reading the image again", async () => {
  const { id, userId, reportId, download } = await filmJob(0);
  download.mockResolvedValueOnce(Buffer.from("invalid image"));
  const original = reportsRepo.updateReportStatus;
  let rejectWrite = true;
  const update = vi.spyOn(reportsRepo, "updateReportStatus").mockImplementation(async (...args) => {
    if (args[1] === "failed" && rejectWrite) {
      rejectWrite = false;
      throw new Error("Write failed");
    }
    return original(...args);
  });
  onTestFinished(() => update.mockRestore());

  await startWorker().stop();
  const [pending] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(pending).toMatchObject({ status: "running", attempts: 3 });

  await db
    .update(jobs)
    .set({ updatedAt: sql`now() - interval '11 minutes'` })
    .where(eq(jobs.id, id));
  await startWorker().stop();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  const [report] = await db.select().from(reports).where(eq(reports.id, reportId));
  expect(download).toHaveBeenCalledTimes(1);
  expect(job).toMatchObject({ status: "failed", attempts: 4 });
  expect(report?.status).toBe("failed");
  expect(await findBalance(userId)).toBe(1);
  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, reportId))
    .orderBy(creditsLedger.delta);
  expect(entries).toEqual([
    { reason: "upload", delta: -1 },
    { reason: "refund", delta: 1 },
  ]);
});

test.each([402, 409] as const)("AppError %i fails on the first attempt", async (status) => {
  const { id, userId, download } = await filmJob(0);
  const message =
    status === 402 ? "You have no report credits left." : "This file is already in your reports.";
  download.mockRejectedValueOnce(new AppError(status, message));

  await startWorker().stop();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job).toMatchObject({ status: "failed", attempts: 1 });
  expect(await findBalance(userId)).toBe(1);
});

test.each([
  new Error("Download failed"),
  new AppError(503, "Service Unavailable"),
  Object.assign(new Error("Provider rate limit"), { status: 429 }),
])("the first attempt queues a retry and keeps the debit for %s", async (error) => {
  const started = Date.now();
  const { id, userId, reportId, download } = await filmJob(0);
  download.mockRejectedValueOnce(error);

  await startWorker().stop();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  const [report] = await db.select().from(reports).where(eq(reports.id, reportId));
  expect(job).toMatchObject({ status: "queued", attempts: 1 });
  expect(job?.runAfter.getTime()).toBeGreaterThan(started);
  expect(await findBalance(userId)).toBe(0);
  expect(report?.status).toBe("processing");
});

test("a failed job update on attempt three preserves the completed read and job", async () => {
  const { id, userId, reportId, download } = await filmJob(2);
  const update = vi.spyOn(jobsRepo, "updateJob").mockRejectedValueOnce(new Error("Write failed"));
  onTestFinished(() => update.mockRestore());
  const warnings = vi.spyOn(log, "warn");
  onTestFinished(() => warnings.mockRestore());

  await startWorker().stop();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  const [report] = await db.select().from(reports).where(eq(reports.id, reportId));
  expect(download).toHaveBeenCalledTimes(1);
  expect(report?.status).toBe("done");
  expect(job).toMatchObject({ attempts: 3, status: "done", error: null, inputTokens: 12 });
  expect(warnings).toHaveBeenCalledWith(
    `worker job=${id} kind=process_report attempt=3 report=done error=Write failed`,
  );
  expect(await findBalance(userId)).toBe(0);
});

test.each([false, true])(
  "a stale third attempt ends without another read or refund when over budget is %s",
  async (overBudget) => {
    const { id, userId, reportId, download } = await filmJob(3);
    await db.update(reports).set({ status: "done" }).where(eq(reports.id, reportId));
    await db.insert(creditsLedger).values({ userId, reportId, reason: "upload", delta: -1 });
    if (overBudget) env.CLAUDE_MONTHLY_CAP_CENTS = 0;

    await startWorker().stop();

    const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
    const [report] = await db.select().from(reports).where(eq(reports.id, reportId));
    expect(job).toMatchObject({ attempts: 4, status: "done", error: null });
    expect(report?.status).toBe("done");
    expect(download).not.toHaveBeenCalled();
    expect(await findBalance(userId)).toBe(0);
    expect(await db.$count(creditsLedger, eq(creditsLedger.reportId, reportId))).toBe(1);
  },
);

test("the worker closes a finished report without replacing newer Hindi counts", async () => {
  const { id, reportId, usage } = await filmJob(3);
  await db.update(reports).set({ status: "done" }).where(eq(reports.id, reportId));
  const translate = { ...usage.narrative, outputTokens: 500 };
  await reportsRepo.saveTranslation(reportId, { hi: { status: "done", text: {} } }, translate);

  await startWorker().stop();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job).toMatchObject({ status: "done", error: null, usage });
  const [read] = await db.select().from(readUsage).where(eq(readUsage.id, id));
  expect(read?.usage).toEqual({ ...usage, translate });
});

test("a report completed during download keeps the other worker's result and debit", async () => {
  const { id, userId, reportId, image, download } = await filmJob(0);
  const read = () => db.select().from(reports).where(eq(reports.id, reportId));
  let completed: Awaited<ReturnType<typeof read>> | undefined;
  download.mockImplementationOnce(async () => {
    expect(await findBalance(userId)).toBe(0);
    await db
      .update(reports)
      .set({ status: "done", labName: "Sample Lab", score: 84 })
      .where(eq(reports.id, reportId));
    completed = await read();
    return image;
  });

  await startWorker().stop();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job?.status).toBe("done");
  expect(download).toHaveBeenCalledTimes(1);
  expect(await read()).toEqual(completed);
  expect(await findBalance(userId)).toBe(0);
});

type FilmJob = Awaited<ReturnType<typeof filmJob>>;

async function stallCall<T>(install: (call: () => Promise<T>) => void, fallback: T) {
  let release!: (value: T) => void;
  const data = new Promise<T>((resolve) => {
    release = resolve;
  });
  const started = new Promise<void>((resolve) => {
    install(() => {
      resolve();
      return data;
    });
  });
  const worker = startWorker().stop();
  const finish = async (value: T) => {
    release(value);
    await worker;
  };
  onTestFinished(() => finish(fallback));
  await Promise.race([
    started,
    worker.then(() => {
      throw new Error("Worker stopped before the expected call");
    }),
  ]);
  return finish;
}

function stallWorker({ download, image }: FilmJob) {
  return stallCall((call) => download.mockImplementationOnce(call), image);
}

async function stalledFilmJob() {
  const job = await filmJob(0);
  const finishFirst = await stallWorker(job);
  await ageJob(job.id);
  return { ...job, finishFirst };
}

async function stalledClassification() {
  const job = await unclassifiedFilm();
  job.usage.classify.inputTokens = 4;
  await db.update(jobs).set({ usage: job.usage }).where(eq(jobs.id, job.id));
  const response = classificationResponse();
  const finish = await stallCall((call) => create.mockImplementationOnce(call), response);
  await ageJob(job.id);
  return { ...job, finishFirst: () => finish(response) };
}

test("a worker that loses its claim during download never calls Claude", async () => {
  const film = await unclassifiedFilm();
  const finish = await stallWorker(film);
  await ageJob(film.id);
  const reclaimed = await jobsRepo.claimJob();
  expect(reclaimed).toMatchObject({ id: film.id, attempts: 2, status: "running" });

  await finish(film.image);

  expect(create).not.toHaveBeenCalled();
  expect(await db.select().from(jobs).where(eq(jobs.userId, film.userId))).toEqual([reclaimed]);
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("processing");
  await expectSingleDebit(film);
});

test("the worker renews its claim while Claude is responding", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const film = await stalledClassification();
  await vi.advanceTimersByTimeAsync(61_000);
  await vi.waitFor(async () => {
    const fresh = and(eq(jobs.id, film.id), sql`${jobs.updatedAt} > now() - interval '1 minute'`);
    expect(await db.$count(jobs, fresh)).toBe(1);
  });
  expect(await jobsRepo.claimJob()).toBeUndefined();

  await film.finishFirst();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
  expect(job).toMatchObject({ status: "done", attempts: 1 });
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("done");
  expect(create).toHaveBeenCalledTimes(1);
});

async function expectCompletedRead({ id, reportId, userId }: FilmJob) {
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job).toMatchObject({ status: "done", attempts: 2 });
  expect(await reportsRepo.findReportStatus(reportId)).toBe("done");
  await expectSingleDebit({ reportId, userId });
}

async function expectSingleDebit({ reportId, userId }: Pick<FilmJob, "reportId" | "userId">) {
  expect(await findBalance(userId)).toBe(0);
  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, reportId));
  expect(entries).toEqual([{ reason: "upload", delta: -1 }]);
}

test.each(["bad image", "good image"])(
  "a stale read with a %s keeps the debit after deletion of the completed report",
  async (result) => {
    const film = await stalledFilmJob();
    await startWorker().stop();
    await expectCompletedRead(film);
    await deleteReportById(film.userId, film.reportId);
    expect(await reportsRepo.findReportStatus(film.reportId)).toBeUndefined();

    await film.finishFirst(result === "good image" ? film.image : Buffer.from("invalid image"));
    await expectSingleDebit(film);
  },
);

test.each(["report", "profile"])(
  "a live failure keeps the debit when the stale read finished before %s deletion",
  async (target) => {
    const film = await stalledFilmJob();
    const finishSecond = await stallWorker(film);
    await film.finishFirst(film.image);
    expect(await reportsRepo.findReportStatus(film.reportId)).toBe("done");
    const [running] = await db.select().from(jobs).where(eq(jobs.id, film.id));
    expect(running).toMatchObject({ status: "running", attempts: 2 });

    if (target === "report") await deleteReportById(film.userId, film.reportId);
    else await deleteProfile(film.userId, film.profileId);
    expect(await reportsRepo.findReportStatus(film.reportId)).toBeUndefined();
    const [closed] = await db.select().from(jobs).where(eq(jobs.id, film.id));
    expect(closed).toEqual({ ...running, status: "done" });

    await finishSecond(Buffer.from("invalid image"));
    await expectSingleDebit(film);
  },
);

test("a stale failure keeps the debit after profile deletion", async () => {
  const film = await stalledFilmJob();
  await startWorker().stop();
  await expectCompletedRead(film);
  await deleteProfile(film.userId, film.profileId);
  expect(await reportsRepo.findReportStatus(film.reportId)).toBeUndefined();

  const errors = vi.spyOn(log, "error");
  onTestFinished(() => errors.mockRestore());
  await film.finishFirst(Buffer.from("invalid image"));
  expect(errors).toHaveBeenCalledWith(
    expect.stringContaining("attempt=1 status=stale error=We could not open the photos."),
  );
  await expectSingleDebit(film);
});

test("deleting a profile during a running read refunds the credit exactly once", async () => {
  const film = await filmJob(0);
  const finish = await stallWorker(film);
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("processing");
  await deleteProfile(film.userId, film.profileId);
  await finish(film.image);

  expect(await findBalance(film.userId)).toBe(1);
  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, film.reportId))
    .orderBy(creditsLedger.delta);
  expect(entries).toEqual([
    { reason: "upload", delta: -1 },
    { reason: "refund", delta: 1 },
  ]);
});

async function expectLostUsage(userId: string) {
  const rows = await db.select().from(jobs).where(eq(jobs.userId, userId));
  const lost = rows.filter((row) => row.kind === "lost_usage");
  const usage = reportUsage();
  Object.assign(usage.classify, {
    inputTokens: 7,
    cachedInputTokens: 3,
    cacheWriteTokens: 2,
    outputTokens: 5,
  });
  expect(lost).toHaveLength(1);
  expect(lost[0]).toMatchObject({ status: "failed", inputTokens: 12, outputTokens: 5 });
  expect(lost[0]?.usage).toEqual(usage);
  expect(lost[0]?.payload).toEqual({ userId });
  return rows;
}

test.each(["before", "after"])(
  "tokens count once when the stale attempt finishes %s the live attempt",
  async (order) => {
    const film = await stalledClassification();
    const finishSecond = await stallWorker(film);
    const current = async () => {
      const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
      return job;
    };
    if (order === "after") await finishSecond(film.image);
    const live = await current();
    expect(live).toMatchObject({ status: order === "after" ? "done" : "running", attempts: 2 });
    await film.finishFirst();
    expect(await current()).toEqual(live);
    if (order === "before") await finishSecond(film.image);

    const rows = await expectLostUsage(film.userId);
    expect(rows).toHaveLength(2);
    expect(rows.reduce((sum, row) => sum + (row.inputTokens ?? 0), 0)).toBe(16 + 2 * 12);
    expect(rows.reduce((sum, row) => sum + (row.outputTokens ?? 0), 0)).toBe(10);
    expect(await current()).toMatchObject({
      status: "done",
      attempts: 2,
      runAfter: live?.runAfter,
      usage: { classify: { inputTokens: 11 }, extract: { inputTokens: 12 } },
    });
  },
);

test("a stale attempt of a failed job cannot refund a deleted successful retry", async () => {
  const film = await stalledFilmJob();
  film.download.mockResolvedValueOnce(Buffer.from("invalid image"));
  await startWorker().stop();
  const [failed] = await db.select().from(jobs).where(eq(jobs.id, film.id));
  expect(failed).toMatchObject({ status: "failed", attempts: 2 });
  expect(await findBalance(film.userId)).toBe(1);

  await reportsRepo.requeueFailedReport(film.userId, film.reportId, assertCanRetryReport);
  await db
    .update(jobs)
    .set({ runAfter: new Date("1900-01-01T00:00:00Z") })
    .where(and(eq(jobs.userId, film.userId), eq(jobs.status, "queued")));
  await startWorker().stop();
  const rows = await db.select().from(jobs).where(eq(jobs.userId, film.userId));
  expect(rows.find((row) => row.id !== film.id)).toMatchObject({ status: "done", attempts: 1 });
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("done");
  expect(await deleteReportById(film.userId, film.reportId)).toEqual({ deletedCount: 1 });
  await film.finishFirst(Buffer.from("invalid image"));

  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, film.reportId))
    .orderBy(creditsLedger.createdAt);
  expect(entries).toEqual([
    { reason: "upload", delta: -1 },
    { reason: "refund", delta: 1 },
    { reason: "upload", delta: -1 },
  ]);
  expect(await findBalance(film.userId)).toBe(0);
});

test("a refunded attempt cannot complete a replacement read without a debit", async () => {
  const film = await stalledFilmJob();
  film.download.mockResolvedValueOnce(Buffer.from("invalid image"));
  await startWorker().stop();
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("failed");
  expect(await findBalance(film.userId)).toBe(1);

  await reportsRepo.requeueFailedReport(film.userId, film.reportId, () => {});
  await film.finishFirst(film.image);
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("queued");
  await db
    .update(jobs)
    .set({ runAfter: new Date(0) })
    .where(eq(jobs.userId, film.userId));
  await startWorker().stop();

  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("done");
  expect(await findBalance(film.userId)).toBe(0);
  const entries = await db
    .select({ delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, film.reportId));
  expect(entries.map((row) => row.delta).toSorted((a, b) => a - b)).toEqual([-1, -1, 1]);
});

test("retry before the worker saves usage keeps the old tokens and adds only the new ones", async () => {
  const film = await stalledClassification();
  await failReport(film.reportId, new Error("Read failed"), { id: film.id, attempts: 1 });
  await reportsRepo.requeueFailedReport(film.userId, film.reportId, () => {});
  await film.finishFirst();

  const rows = await expectLostUsage(film.userId);
  expect(rows).toHaveLength(3);
  const retired = rows.find((row) => row.status === "failed" && row.kind === "process_report");
  expect(retired).toMatchObject({ usage: film.usage, error: null });
  expect(retired?.payload).toEqual({ userId: film.userId });
  expect(rows.filter((row) => row.status === "queued")).toHaveLength(1);
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("queued");
});

test.each(["parked", "resumed"])(
  "deleting a %s paid retry keeps its spend and refunds one credit",
  async (phase) => {
    const { id, userId, reportId, download, usage } = await filmJob(0);
    usage.extract.inputTokens = 100_000;
    await db.update(jobs).set({ usage }).where(eq(jobs.id, id));
    download.mockRejectedValueOnce(new Error("Download failed"));
    await startWorker().stop();
    await expect(deleteReport(userId, reportId)).rejects.toMatchObject({ status: 409 });
    await db
      .update(jobs)
      .set({ runAfter: new Date(0) })
      .where(eq(jobs.id, id));
    env.CLAUDE_MONTHLY_CAP_CENTS = 0;
    await startWorker().stop();
    expect(await reportsRepo.findReportStatus(reportId)).toBe("paused");
    if (phase === "resumed") await resumeParkedJobs();
    const [before] = await db.select().from(jobs).where(eq(jobs.id, id));
    const paid = await getSpendSummary();

    await deleteReport(userId, reportId);

    expect((await getSpendSummary()).costCents).toBe(paid.costCents);
    expect(await findBalance(userId)).toBe(1);
    const rows = await db.select().from(jobs).where(eq(jobs.userId, userId));
    expect(rows).toMatchObject([
      { status: "failed", usage, inputTokens: 100_000, error: null, updatedAt: before?.updatedAt },
    ]);
    expect(rows[0]?.payload).toEqual({ userId });
  },
);

test("a done job with matching token totals must also match the unrecorded calls", async () => {
  const { id, usage } = await workerJob(3);
  const claim = { id, attempts: 3 };
  usage.extract.unrecordedCalls = 1;
  const done = { status: "done" as const, error: null, usage, ...usageTotals(usage) };

  expect(await jobsRepo.updateJob(claim, done, false)).toBe(true);
  expect(await jobsRepo.updateJob(claim, done, false)).toBe(true);
  usage.extract.unrecordedCalls = 2;
  expect(await jobsRepo.updateJob(claim, done, false)).toBe(false);
});

test("a done reply without usage does not need to repeat the stored usage", async () => {
  const { id } = await workerJob(3);
  const claim = { id, attempts: 3 };
  const done = { status: "done" as const, error: null };
  await db.update(jobs).set({ inputTokens: 0, outputTokens: 0 }).where(eq(jobs.id, id));

  expect(await jobsRepo.updateJob(claim, done, false)).toBe(true);
  expect(await jobsRepo.updateJob(claim, done, false)).toBe(true);
});

test("a lost done reply counts the read once and keeps a newer Hindi translation", async () => {
  const film = await stalledClassification();
  const translate = { ...film.usage.narrative, outputTokens: 10_000 };
  const original = jobsRepo.updateJob;
  const update = vi.spyOn(jobsRepo, "updateJob").mockImplementationOnce(async (...args) => {
    await original(...args);
    await reportsRepo.saveTranslation(
      film.reportId,
      { hi: { status: "done", text: {} } },
      translate,
    );
    await recordUsage(film.userId, { ...reportUsage(), translate }, film.reportId);
    throw new Error("Reply lost");
  });
  onTestFinished(() => update.mockRestore());

  await film.finishFirst();

  const rows = await db.select().from(jobs).where(eq(jobs.userId, film.userId));
  expect(rows).toHaveLength(2);
  const read = rows.find((row) => row.id === film.id);
  expect(read).toMatchObject({
    status: "done",
    attempts: 1,
    inputTokens: 28,
    outputTokens: 5,
    usage: { classify: { inputTokens: 11, outputTokens: 5 }, extract: { inputTokens: 12 } },
  });
  expect(read?.usage?.translate).toBeUndefined();
  const [saved] = await db.select().from(readUsage).where(eq(readUsage.id, film.id));
  expect(saved?.usage.translate).toEqual(translate);
  expect(rows.find((row) => row.kind === "lost_usage")).toMatchObject({
    status: "failed",
    payload: { userId: film.userId, translationOf: film.reportId },
    inputTokens: 0,
    outputTokens: 10_000,
    usage: { ...reportUsage(), translate },
  });
});

test("tokens count once when a profile is deleted mid-read and the done reply is lost", async () => {
  const film = await stalledClassification();
  const originalSave = reportsRepo.saveReportResult;
  const save = vi.spyOn(reportsRepo, "saveReportResult").mockImplementationOnce(async (...args) => {
    await deleteProfile(film.userId, film.profileId);
    return originalSave(...args);
  });
  onTestFinished(() => save.mockRestore());
  const original = jobsRepo.updateJob;
  const update = vi.spyOn(jobsRepo, "updateJob").mockImplementationOnce(async (...args) => {
    await original(...args);
    throw new Error("Reply lost");
  });
  onTestFinished(() => update.mockRestore());

  await film.finishFirst();

  const rows = await db.select().from(jobs).where(eq(jobs.userId, film.userId));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    id: film.id,
    kind: "process_report",
    status: "done",
    attempts: 1,
    inputTokens: 28,
    outputTokens: 5,
    usage: { classify: { inputTokens: 11, outputTokens: 5 }, extract: { inputTokens: 12 } },
  });
  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, film.reportId))
    .orderBy(creditsLedger.delta);
  expect(entries).toEqual([
    { reason: "upload", delta: -1 },
    { reason: "refund", delta: 1 },
  ]);
});

test("report deletion keeps earlier usage and the running attempt's new tokens", async () => {
  const film = await stalledClassification();
  await db
    .update(jobs)
    .set({ inputTokens: 16, outputTokens: 0, error: "Earlier read failed" })
    .where(eq(jobs.id, film.id));
  await db.update(reports).set({ status: "done" }).where(eq(reports.id, film.reportId));
  await deleteReportById(film.userId, film.reportId);

  await film.finishFirst();
  const rows = await expectLostUsage(film.userId);
  expect(rows).toHaveLength(2);
  expect(rows.find((row) => row.id === film.id)).toMatchObject({
    status: "done",
    error: null,
    inputTokens: 16,
    outputTokens: 0,
    usage: film.usage,
  });
  await expectSingleDebit(film);
});

test("account deletion keeps earlier usage and only the late attempt's new tokens anonymously", async () => {
  const film = await stalledClassification();
  const anonymous = () => db.select().from(jobs).where(isNull(jobs.userId));
  const prior = new Set((await anonymous()).map((row) => row.id));
  await deleteMe(film.userId);
  await film.finishFirst();

  const rows = (await anonymous()).filter((row) => !prior.has(row.id));
  onTestFinished(async () => {
    await db.delete(jobs).where(
      inArray(
        jobs.id,
        rows.map((row) => row.id),
      ),
    );
  });
  expect(rows).toHaveLength(2);
  for (const row of rows) {
    expect(row.payload).toEqual({});
    expect(row.status).toBe("failed");
  }
  const totals = rows.map((row) => usageTotals(row.usage!));
  expect(totals.reduce((sum, row) => sum + row.inputTokens, 0)).toBe(28);
  expect(totals.reduce((sum, row) => sum + row.outputTokens, 0)).toBe(5);
});

test("a delayed processing write cannot unpause a report parked by a newer claim", async () => {
  const { id, reportId } = await unclassifiedFilm();
  const original = reportsRepo.updateReportStatus;
  const update = vi.spyOn(reportsRepo, "updateReportStatus");
  onTestFinished(() => update.mockRestore());
  const finish = await stallCall<void>((wait) => {
    update.mockImplementationOnce(async (...args) => {
      await wait();
      return original(...args);
    });
  }, undefined);
  expect(update.mock.calls[0]?.slice(0, 2)).toEqual([reportId, "processing"]);
  await ageJob(id);
  const reclaimed = await jobsRepo.claimJob();
  expect(reclaimed).toMatchObject({ id, attempts: 2, status: "running" });
  env.CLAUDE_MONTHLY_CAP_CENTS = 0;
  expect(await parkIfOverBudget(reclaimed!)).toBe(true);
  expect(await reportsRepo.findReportStatus(reportId)).toBe("paused");

  await finish();

  expect(await reportsRepo.findReportStatus(reportId)).toBe("paused");
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job).toMatchObject({ status: "paused_budget", attempts: 1 });
  expect(create).not.toHaveBeenCalled();
});

test("parking after a stale success closes the job with one debit", async () => {
  const film = await stalledFilmJob();
  env.CLAUDE_MONTHLY_CAP_CENTS = 0;
  const reclaimed = await jobsRepo.claimJob();
  expect(reclaimed?.id).toBe(film.id);
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("processing");

  await film.finishFirst(film.image);
  await parkIfOverBudget(reclaimed!);

  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("done");
  const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
  expect(job?.status).toBe("done");
  await expectSingleDebit(film);
});

test("a stale success closes a budget-paused job so an operator can reread", async () => {
  const film = await stalledFilmJob();
  env.CLAUDE_MONTHLY_CAP_CENTS = 0;
  await startWorker().stop();
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("paused");
  const info = vi.spyOn(log, "info");
  onTestFinished(() => info.mockRestore());
  await film.finishFirst(film.image);

  expect(info).toHaveBeenCalledWith(
    `worker job=${film.id} kind=process_report attempt=1 status=stale`,
  );
  expect(await db.$count(jobs, eq(jobs.userId, film.userId))).toBe(1);
  const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
  expect(job).toMatchObject({ status: "done", attempts: 1 });
  await expect(processReport(film.reportId, reportUsage())).resolves.toBe(true);
});

test("a late failure cannot overwrite a job that another worker parked over budget", async () => {
  const film = await stalledFilmJob();
  env.CLAUDE_MONTHLY_CAP_CENTS = 0;
  await startWorker().stop();
  await film.finishFirst(Buffer.from("invalid image"));

  const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
  expect(job).toMatchObject({ status: "paused_budget", attempts: 1 });
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("paused");
  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, film.reportId));
  expect(entries).toEqual([{ reason: "upload", delta: -1 }]);
});

test("a superseded failure cannot refund a completed read during an operator reread", async () => {
  const film = await stalledFilmJob();
  await startWorker().stop();
  await expectCompletedRead(film);
  film.download.mockImplementationOnce(async () => {
    await film.finishFirst(Buffer.from("invalid image"));
    return film.image;
  });

  await expect(processReport(film.reportId, reportUsage())).resolves.toBe(true);
  await expectCompletedRead(film);
});

test("a failure delayed before the status write cannot refund a newer read", async () => {
  const film = await filmJob(0);
  film.download.mockResolvedValueOnce(Buffer.from("invalid image"));
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const original = reportsRepo.updateReportStatus;
  const update = vi.spyOn(reportsRepo, "updateReportStatus");
  const failing = new Promise<void>((resolve) => {
    update.mockImplementation(async (...args) => {
      if (args[1] === "failed") {
        resolve();
        await blocked;
      }
      return original(...args);
    });
  });
  const first = startWorker().stop();
  onTestFinished(async () => {
    release();
    await first;
  });
  try {
    await Promise.race([
      failing,
      first.then(() => {
        throw new Error("Worker stopped before the failed status write");
      }),
    ]);
  } finally {
    update.mockRestore();
  }
  await db
    .update(jobs)
    .set({ updatedAt: sql`now() - interval '11 minutes'` })
    .where(eq(jobs.id, film.id));
  await startWorker().stop();
  await expectCompletedRead(film);

  film.download.mockImplementationOnce(async () => {
    release();
    await first;
    return film.image;
  });
  await expect(processReport(film.reportId, reportUsage())).resolves.toBe(true);
  await expectCompletedRead(film);
});

test("a superseded success keeps the job running and blocks an operator reread", async () => {
  const film = await stalledFilmJob();
  const finishSecond = await stallWorker(film);
  await film.finishFirst(film.image);

  const [job] = await db.select().from(jobs).where(eq(jobs.id, film.id));
  expect(job).toMatchObject({ status: "running", attempts: 2 });
  expect(await reportsRepo.findReportStatus(film.reportId)).toBe("done");
  await expect(processReport(film.reportId, reportUsage())).rejects.toThrow(
    "A job for this report is unfinished.",
  );

  await finishSecond(Buffer.from("invalid image"));
  await expectCompletedRead(film);
});

test("a stale job cannot refund a completed report during an operator reread", async () => {
  const { userId, reportId, image, download } = await filmJob(3);
  await db.update(reports).set({ status: "done" }).where(eq(reports.id, reportId));
  await db.insert(creditsLedger).values({ userId, reportId, reason: "upload", delta: -1 });
  download.mockImplementationOnce(async () => {
    await startWorker().stop();
    return image;
  });

  const [reread] = await Promise.allSettled([processReport(reportId, reportUsage())]);

  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, reportId));
  expect(entries).toEqual([{ reason: "upload", delta: -1 }]);
  expect(await findBalance(userId)).toBe(0);
  expect(await reportsRepo.findReportStatus(reportId)).toBe("done");
  expect(reread).toMatchObject({ status: "rejected", reason: expect.any(Error) });
});

test.each([
  ["queued", false],
  ["running", false],
  ["paused_budget", false],
  ["failed", false],
  ["done", true],
  [null, true],
] as const)("an operator reread with job status %s is allowed: %s", async (status, allowed) => {
  const { id, userId, reportId, download } = await filmJob(0);
  await db.update(reports).set({ status: "done" }).where(eq(reports.id, reportId));
  await db.insert(creditsLedger).values({ userId, reportId, reason: "upload", delta: -1 });
  if (status) await db.update(jobs).set({ status }).where(eq(jobs.id, id));
  else await db.delete(jobs).where(eq(jobs.id, id));

  const reread = processReport(reportId, reportUsage());
  if (allowed) {
    await expect(reread).resolves.toBe(true);
    expect(download).toHaveBeenCalledTimes(1);
  } else {
    await expect(reread).rejects.toThrow(Error);
    expect(download).not.toHaveBeenCalled();
  }
  expect(await reportsRepo.findReportStatus(reportId)).toBe("done");
  expect(await findBalance(userId)).toBe(0);
  expect(await db.$count(creditsLedger, eq(creditsLedger.reportId, reportId))).toBe(1);
});

test("an older unfinished job blocks an operator reread even when the newest job is done", async () => {
  const { id, userId, reportId, download } = await filmJob(3);
  await db.update(reports).set({ status: "done" }).where(eq(reports.id, reportId));
  await db
    .update(jobs)
    .set({ createdAt: new Date(0) })
    .where(eq(jobs.id, id));
  const latestId = randomUUID();
  onTestFinished(async () => {
    await db.delete(jobs).where(eq(jobs.id, latestId));
  });
  await db.insert(jobs).values({
    id: latestId,
    userId,
    payload: { userId, reportId },
    kind: "process_report",
    status: "done",
  });

  await expect(processReport(reportId, reportUsage())).rejects.toThrow(Error);
  expect(download).not.toHaveBeenCalled();
  expect(await reportsRepo.findReportStatus(reportId)).toBe("done");
});

test("A job refunds the credit and stays running for reclaim when the failed status write throws.", async () => {
  const { id, userId, reportId, usage } = await workerJob(2);
  await startWorker().stop();

  const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(job).toMatchObject({
    attempts: 3,
    error: expect.stringContaining("master key"),
    inputTokens: 12,
    usage,
    status: "running",
  });
  expect(await findBalance(userId)).toBe(1);
  const entries = await db
    .select({ reason: creditsLedger.reason, delta: creditsLedger.delta })
    .from(creditsLedger)
    .where(eq(creditsLedger.reportId, reportId))
    .orderBy(creditsLedger.delta);
  expect(entries).toEqual([
    { reason: "upload", delta: -1 },
    { reason: "refund", delta: 1 },
  ]);

  await db.delete(userKeys).where(eq(userKeys.userId, userId));
  await db
    .update(jobs)
    .set({ updatedAt: sql`now() - interval '11 minutes'` })
    .where(eq(jobs.id, id));
  await startWorker().stop();

  const [reclaimed] = await db.select().from(jobs).where(eq(jobs.id, id));
  expect(reclaimed).toMatchObject({
    attempts: 4,
    error: job?.error,
    inputTokens: 12,
    usage,
    status: "failed",
  });
  expect(await findBalance(userId)).toBe(1);
});

test.each([9, 10])(
  "Attempt %i abandons the job once and prevents another reclaim.",
  async (attempt) => {
    const { id, userId, reportId, usage } = await workerJob(attempt - 1);
    await db.insert(creditsLedger).values({ userId, reportId, reason: "upload", delta: -1 });
    const errors = vi.spyOn(log, "error");
    onTestFinished(() => errors.mockRestore());

    await startWorker().stop();

    const [job] = await db.select().from(jobs).where(eq(jobs.id, id));
    expect(job).toMatchObject({
      status: "failed",
      attempts: attempt,
      error: "Read failed",
      inputTokens: 12,
      usage,
    });
    expect(await findBalance(userId)).toBe(1);
    const lines = errors.mock.calls.flat().filter((line) => String(line).includes(id));
    expect(lines).toEqual([expect.stringContaining("status=abandoned error=Read failed")]);
    if (attempt === 9) expect(lines[0]).toContain("master key");

    await db
      .update(jobs)
      .set({ updatedAt: sql`now() - interval '11 minutes'` })
      .where(eq(jobs.id, id));
    await startWorker().stop();

    const [later] = await db.select().from(jobs).where(eq(jobs.id, id));
    expect(later).toMatchObject({ status: "failed", attempts: attempt });
  },
);
