import { policyVersion, reportStatuses } from "@mediwise/shared";
import { beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { env } from "../../config/env.js";
import { jobQueued } from "../../lib/job-wake.js";
import * as storage from "../../lib/storage.js";
import { assertCanRetryReport } from "../credits/index.js";
import * as repo from "./reports.repo.js";
import {
  createReport,
  deleteReport,
  getReportDetail,
  isUnfinished,
  markReportUploaded,
  retryReport,
  translateReport,
} from "./reports.service.js";

const edge = vi.hoisted(() => {
  type Translations = { hi: { status: string; text: Record<string, string> } };
  const translations = new Map<string, Translations>();
  const queued = new Set<string>();
  const drop = async () => {
    queued.add("file");
    return { deletedCount: 1 };
  };
  return {
    queued,
    drop,
    remove: vi.fn(),
    create: vi.fn(),
    translations,
    saveTranslation: vi.fn(async (id: string, value: Translations) => {
      translations.set(id, value);
    }),
    insertLostUsage: vi.fn(),
    jobs: [] as { outputTokens: number }[],
    findReportById: vi.fn(async () => ({ status: "draft" })),
    listReportFiles: vi.fn(async () => [{ storagePath: "owner/id/0.pdf", size: 1 }]),
  };
});

const oldFinding = Object.freeze({
  kind: "link",
  severity: "watch",
  title: "Fatty liver on the scan",
  body: "Read the results.",
  citedKeys: ["alt"],
  citedStudyIds: ["study-1"],
});
const oldQuestion = "My scan shows a fatty liver. Which tests should I repeat, and when?";
const title = "Scan report mentions a fatty liver";
const body =
  "Read the results. The scan report mentions a fatty liver. Read the scan report to see what it says.";
const question =
  "My scan report mentions a fatty liver. What does it say, and do I need more tests?";
const hindi = {
  [title]: "स्कैन रिपोर्ट में फैटी लिवर का ज़िक्र है।",
  [body]: "नतीजे पढ़ें। स्कैन रिपोर्ट में फैटी लिवर का ज़िक्र है। रिपोर्ट पढ़ें।",
  [question]: "मेरी स्कैन रिपोर्ट में फैटी लिवर का ज़िक्र है। क्या मुझे और टेस्ट कराने हैं?",
};

vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create: edge.create } },
}));

vi.mock("../findings/findings.repo.js", () => ({
  listFindings: async () => [oldFinding],
  findVisits: async () => new Map(),
  findVisit: async (id: string) =>
    id === "translated"
      ? undefined
      : {
          profileId: "profile",
          visit: { date: "2025-01-01", labName: null, markers: [], studies: [] },
        },
}));

vi.mock("../links/links.repo.js", () => ({
  listLinks: async () => [],
  listReportsAfter: async () => [],
  listVisitDates: async () => [],
}));

vi.mock("./reports.repo.js", () => ({
  findReportById: edge.findReportById,
  listReportFiles: edge.listReportFiles,
  listStudies: async () => [],
  listReportMarkers: async () => [],
  listFollowUps: async () => [],
  findReportInsights: async (id: string) => ({
    doctorQuestions: [oldQuestion],
    translations: edge.translations.get(id),
  }),
  saveTranslation: edge.saveTranslation,
  queueDraftReport: vi.fn(),
  requeueFailedReport: vi.fn(),
  deleteReport: edge.drop,
  deleteDraftsCreatedBefore: edge.drop,
  insertDraftReport: async () => {},
}));

vi.mock("../profiles/profiles.repo.js", () => ({
  findProfileById: async () => ({ id: "profile" }),
}));

vi.mock("../consents/consents.repo.js", () => ({
  listConsentsByUser: async () => [{ kind: "health_data", policyVersion, withdrawnAt: null }],
}));

vi.mock("../spend/spend.repo.js", () => ({
  insertLostUsage: edge.insertLostUsage,
  listJobsThisMonth: async () => [...edge.jobs],
  listQuestionsThisMonth: async () => [],
}));

vi.mock("../storage-deletions/storage-deletions.repo.js", () => ({
  listRemovablePaths: async (after?: string) => (after ? [] : [...edge.queued]),
  finishDeletions: async () => {},
}));

vi.mock("../../lib/storage.js", () => ({
  remove: edge.remove,
  list: async () => [{ name: "0.pdf", metadata: { size: 1 } }],
  createSignedUploadUrl: async () => ({ signedUrl: "https://storage/upload" }),
}));

beforeEach(() => {
  vi.mocked(repo.requeueFailedReport).mockClear();
  vi.mocked(repo.queueDraftReport).mockClear();
  edge.translations.clear();
  edge.translations.set("translated", { hi: { status: "done", text: hindi } });
});

function watchQueue() {
  const wake = vi.fn();
  const commit = vi.fn();
  jobQueued.on("queued", wake);
  onTestFinished(() => {
    jobQueued.off("queued", wake);
  });
  return { wake, commit };
}

test.each(["user", "operator"] as const)("%s retries wake after commit", async (source) => {
  const { wake, commit } = watchQueue();
  edge.findReportById
    .mockResolvedValueOnce({ status: "failed" })
    .mockResolvedValueOnce({ status: "queued" });
  vi.mocked(repo.requeueFailedReport).mockImplementationOnce(async () => {
    await Promise.resolve();
    commit();
  });
  await retryReport("owner", "id", "en", source);
  expect(wake).toHaveBeenCalledTimes(1);
  expect(commit).toHaveBeenCalledBefore(wake);
});

test("a failed report is requeued with the owner's daily retry check", async () => {
  edge.findReportById
    .mockResolvedValueOnce({ status: "failed" })
    .mockResolvedValueOnce({ status: "queued" });
  await retryReport("owner", "id");
  expect(repo.requeueFailedReport).toHaveBeenCalledWith("owner", "id", assertCanRetryReport);
});

test("report detail hedges the stored link and doctor question with a visit sequence", async () => {
  edge.findReportById.mockResolvedValueOnce({ status: "done" });
  edge.listReportFiles.mockResolvedValueOnce([]);
  expect(await getReportDetail("owner", "old")).toMatchObject({
    findings: [{ title, body }],
    doctorQuestions: [question],
  });
});

test("detail without a visit uses the hedged English keys for Hindi lookup", async () => {
  edge.findReportById.mockResolvedValueOnce({ status: "done" });
  edge.listReportFiles.mockResolvedValueOnce([]);
  expect(await getReportDetail("owner", "translated", "hi")).toMatchObject({
    findings: [{ title: hindi[title], body: hindi[body] }],
    doctorQuestions: [hindi[question]],
  });
});

function mockHindiDraft() {
  edge.findReportById.mockResolvedValueOnce({ status: "done" });
  edge.create.mockResolvedValueOnce({
    content: [
      {
        type: "tool_use",
        id: "toolu_1",
        name: "write_hindi",
        input: { items: Object.values(hindi).map((text, i) => ({ n: i + 1, text })) },
      },
    ],
    stop_reason: "tool_use",
    usage: { input_tokens: 400, output_tokens: 80 },
  });
}

test("five failed translations pause new calls for one user but keep stored Hindi", async ({
  onTestFinished,
}) => {
  const hour = 3_600_000;
  const start = Date.now() - 2 * hour;
  const clock = vi.spyOn(Date, "now").mockReturnValue(start);
  onTestFinished(() => {
    clock.mockRestore();
    edge.create.mockReset();
  });
  const translate = (user = "reader", id = "old") => {
    edge.findReportById.mockResolvedValueOnce({ status: "done" });
    return translateReport(user, id);
  };
  const failure = new Error("Offline");
  edge.create.mockReset().mockRejectedValue(failure);
  for (let i = 0; i < 5; i++) await expect(translate()).rejects.toBe(failure);
  await expect(translate()).rejects.toMatchObject({
    status: 503,
    message: "We cannot write the Hindi text at the moment. Try again later.",
  });
  await expect(translate("reader", "translated")).resolves.toEqual({ status: "done" });
  expect(edge.create).toHaveBeenCalledTimes(5);
  await expect(translate("other")).rejects.toBe(failure);
  expect(edge.create).toHaveBeenCalledTimes(6);
  clock.mockReturnValue(start + hour);
  await expect(translate()).rejects.toBe(failure);
  expect(edge.create).toHaveBeenCalledTimes(7);
});

test("translation stores Hindi under the hedged finding and question", async () => {
  mockHindiDraft();
  expect(await translateReport("owner", "old")).toEqual({ status: "done" });
  expect(edge.saveTranslation).toHaveBeenCalledWith(
    "old",
    { hi: { status: "done", text: hindi } },
    expect.objectContaining({ inputTokens: 400, outputTokens: 80 }),
  );
  expect(edge.insertLostUsage).toHaveBeenCalledWith(
    "owner",
    expect.objectContaining({ inputTokens: 400, outputTokens: 80 }),
    "old",
  );
});

test("two concurrent Hindi misses both count even when one save fails", async () => {
  edge.insertLostUsage.mockClear();
  mockHindiDraft();
  mockHindiDraft();
  const failure = new Error("Save failed");
  edge.saveTranslation.mockRejectedValueOnce(failure);

  const results = await Promise.allSettled([
    translateReport("owner", "old"),
    translateReport("owner", "old"),
  ]);

  expect(results).toContainEqual({ status: "rejected", reason: failure });
  expect(results).toContainEqual({ status: "fulfilled", value: { status: "done" } });
  expect(edge.insertLostUsage).toHaveBeenCalledTimes(2);
  for (const [, tokens] of edge.insertLostUsage.mock.calls) {
    expect(tokens).toMatchObject({ inputTokens: 400, outputTokens: 80 });
  }
});

test("two parallel translations of the same report both finish with one Claude call", async ({
  onTestFinished,
}) => {
  edge.create.mockClear();
  onTestFinished(() => {
    edge.create.mockReset();
  });
  mockHindiDraft();
  mockHindiDraft();

  const results = await Promise.all([
    translateReport("owner", "old"),
    translateReport("owner", "old"),
  ]);

  expect(edge.create).toHaveBeenCalledTimes(1);
  expect(results).toEqual([{ status: "done" }, { status: "done" }]);
  expect(edge.translations.get("old")).toEqual({ hi: { status: "done", text: hindi } });
});

test("parallel Hindi translations for one account call Claude once near the monthly cap", async ({
  onTestFinished,
}) => {
  edge.create.mockClear();
  edge.jobs.push({ outputTokens: env.CLAUDE_MONTHLY_CAP_CENTS * 1000 - 1 });
  edge.insertLostUsage.mockImplementationOnce(async (_, tokens) => {
    edge.jobs.push(tokens);
  });
  onTestFinished(() => {
    edge.jobs.length = 0;
    edge.create.mockReset();
    edge.insertLostUsage.mockReset();
  });

  const results = await Promise.allSettled(
    ["first", "second", "third"].map((id) => {
      mockHindiDraft();
      return translateReport("owner", id);
    }),
  );

  expect(edge.create).toHaveBeenCalledTimes(1);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  for (const result of results) {
    if (result.status === "rejected") expect(result.reason).toMatchObject({ status: 503 });
  }
});

test("failed draft cleanup logs only the report id and error name and preserves the storage error", async () => {
  const storageError = new Error("Signing failed");
  const cleanupError = new TypeError("Draft deletion failed");
  const signing = vi.spyOn(storage, "createSignedUploadUrl").mockRejectedValueOnce(storageError);
  const deletion = vi.spyOn(repo, "deleteReport").mockRejectedValueOnce(cleanupError);
  const lines: string[] = [];
  const output = vi
    .spyOn(console, "error")
    .mockImplementation((...args) => lines.push(args.join(" ")));
  try {
    await expect(
      createReport("owner", {
        profileId: "profile",
        files: [{ name: "report.pdf", mime: "application/pdf", size: 1024 }],
      }),
    ).rejects.toBe(storageError);
    const path = signing.mock.calls[0]?.[0];
    if (!path) throw new Error("Missing upload path");
    const reportId = path.split("/")[1];
    expect(lines).toHaveLength(1);
    expect(lines[0]).not.toContain("owner");
    expect(lines[0]).not.toContain("report.pdf");
    expect(lines[0]).not.toContain(path);
    expect(lines[0]).not.toContain(cleanupError.message);
    expect(lines[0]).not.toContain(storageError.message);
    expect(lines[0]).toBe(`create_report report=${reportId} step=cleanup error=TypeError`);
  } finally {
    output.mockRestore();
    deletion.mockRestore();
    signing.mockRestore();
  }
});

test.each(["report", "stale draft"])(
  "%s deletion survives a storage outage and the next drain retries",
  async (kind) => {
    edge.queued.clear();
    const objects = new Set(["file"]);
    edge.remove
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementation(async (paths: string[]) => paths.forEach((p) => objects.delete(p)));
    if (kind === "report") await deleteReport("owner", "id");
    else {
      await createReport("owner", {
        profileId: "profile",
        files: [{ name: "report.pdf", mime: "application/pdf", size: 1024 }],
      });
    }
    expect(objects.size).toBe(1);
    expect(edge.queued.has("file")).toBe(true);
    const { drainStorageDeletions } = await import("../storage-deletions/index.js");
    await drainStorageDeletions();
    expect(objects.size).toBe(0);
  },
);

test("only queued, paused and failed reports qualify for a refund check on deletion", () => {
  expect(reportStatuses.filter(isUnfinished)).toEqual(["queued", "paused", "failed"]);
});

test("a complete upload that stays a draft after confirmation requires a new upload", async () => {
  await expect(markReportUploaded("owner", "id")).rejects.toMatchObject({
    status: 409,
    message: "This upload is too old. Upload the report again.",
  });
});

test.each(["queued", "done"])(
  "confirmation succeeds when another request already moved the draft to %s",
  async (status) => {
    edge.findReportById
      .mockResolvedValueOnce({ status: "draft" })
      .mockResolvedValueOnce({ status });
    expect(await markReportUploaded("owner", "id")).toMatchObject({ status });
  },
);

test("a confirmed upload wakes the worker after commit", async () => {
  const { wake, commit } = watchQueue();
  edge.findReportById
    .mockResolvedValueOnce({ status: "draft" })
    .mockResolvedValueOnce({ status: "queued" });
  vi.mocked(repo.queueDraftReport).mockImplementationOnce(async () => {
    await Promise.resolve();
    commit();
  });
  await markReportUploaded("owner", "id");
  expect(wake).toHaveBeenCalledTimes(1);
  expect(commit).toHaveBeenCalledBefore(wake);
});

test("an incomplete upload does not wake the worker", async () => {
  const { wake } = watchQueue();
  edge.listReportFiles.mockResolvedValueOnce([{ storagePath: "owner/id/0.pdf", size: 2 }]);
  await expect(markReportUploaded("owner", "id")).rejects.toMatchObject({
    status: 409,
    message: "Some files did not finish uploading",
  });
  expect(wake).not.toHaveBeenCalled();
});
