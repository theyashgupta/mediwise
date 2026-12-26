import type { AssistantCite } from "@mediwise/shared";
import { beforeEach, expect, test, vi } from "vitest";

import { AppError } from "../../common/errors.js";
import { log } from "../../middleware/logger.js";
import { dailyCapCopy, questionsPerDay, unavailableCopy } from "./assistant.copy.js";
import type { StoredSnapshot } from "./assistant.repo.js";

const ids = vi.hoisted(() => ({
  report: "e1000000-0000-4000-8000-000000000001",
  otherReport: "e1000000-0000-4000-8000-000000000002",
  study: "51000000-0000-4000-8000-000000000001",
  finding: "f1000000-0000-4000-8000-000000000001",
  scanLink: "f1000000-0000-4000-8000-000000000002",
  followUp: "f2000000-0000-4000-8000-000000000001",
  episode: "ep000000-0000-4000-8000-000000000001",
}));

const store = vi.hoisted(() => {
  const owned = {
    reports: [
      {
        id: ids.report,
        title: "Blood panel",
        labName: "Sunrise Diagnostics",
        date: "2026-08-04",
        patterns: [{ key: "b12_deficiency" }],
      },
    ],
    studies: [
      {
        id: ids.study,
        reportId: ids.report,
        kind: "ultrasound",
        bodyRegion: "Abdomen",
        performedAt: "2026-08-06",
        labName: "Lakeview Imaging Centre",
      },
    ],
    findings: [
      {
        id: ids.finding,
        reportId: ids.report,
        kind: "change",
        title: "HbA1c is in the watch range",
      },
      { id: ids.scanLink, reportId: ids.report, kind: "link", title: "Kidney stone on the scan" },
    ],
    followUps: [{ id: ids.followUp, reportId: ids.report, title: "Retest HbA1c" }],
    episodes: [{ id: ids.episode, name: "Thyroid workup", startedOn: "2026-08-01" }],
  };
  const empty = { reports: [], studies: [], findings: [], followUps: [], episodes: [] };
  return {
    create: vi.fn<(request: { messages: { content: { text: string }[] }[] }) => Promise<unknown>>(),
    day: [] as Record<string, unknown>[],
    facts: [] as Record<string, unknown>[],
    reviews: [] as { questionId: string; verdict: string }[],
    isOverBudget: vi.fn(),
    assertQuestionLeft: vi.fn(),
    repo: {
      countQuestionsToday: vi.fn(),
      findSnapshot: vi.fn<() => Promise<StoredSnapshot>>(),
      listQuestions: vi.fn(),
      insertQuestion: vi.fn(),
      insertClearedQuestion: vi.fn(),
      findCiteRows: vi.fn(async (userId: string) => (userId === "alice" ? owned : empty)),
      listReviewDay: async () => store.day,
      findMarkerFacts: vi.fn(async () => store.facts),
      upsertReview: async (questionId: string, verdict: string) => {
        store.reviews.push({ questionId, verdict });
      },
      countReviews: async () => [{ verdict: "pass", total: store.reviews.length }],
    },
  };
});

vi.mock("./assistant.repo.js", () => store.repo);
vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create: store.create } },
}));
vi.mock("../spend/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../spend/index.js")>()),
  isOverBudget: store.isOverBudget,
  stepCostCents: () => 0,
}));
vi.mock("../credits/index.js", () => ({ assertQuestionLeft: store.assertQuestionLeft }));

vi.mock("../profiles/profiles.repo.js", () => ({
  findProfileById: async () => ({ id: "profile" }),
}));

const { askQuestion, countReviews, loadReviewDay, storeReview, withAge } =
  await import("./assistant.service.js");

function question(id: string, userId: string, cites: AssistantCite[], extra = {}) {
  return {
    id,
    userId,
    question: "Which report?",
    answer: { sentences: [{ text: "Cited.", cites }] },
    refusalKind: null,
    flaggedAt: null,
    createdAt: new Date("2026-10-13T10:00:00Z"),
    verdict: null,
    ...extra,
  };
}

beforeEach(() => {
  store.day = [];
  store.facts = [];
  store.reviews = [];
  vi.clearAllMocks();
  store.repo.countQuestionsToday.mockResolvedValue(0);
  store.isOverBudget.mockResolvedValue(false);
  store.assertQuestionLeft.mockResolvedValue(undefined);
  store.repo.listQuestions.mockResolvedValue([]);
});

test("Claude receives the current scan link title and the original body with the catalog note", async () => {
  store.repo.findSnapshot.mockResolvedValueOnce({
    person: { dateOfBirth: null, sex: "female", ancestry: "south_asian" },
    reports: [
      {
        id: ids.report,
        date: "2026-08-04",
        createdAt: new Date("2026-08-05T00:00:00Z"),
        labName: null,
        score: null,
        tier: null,
        coverage: null,
        verdict: null,
        patterns: [],
        episodeId: null,
      },
    ],
    findings: [
      {
        id: ids.scanLink,
        reportId: ids.report,
        kind: "link",
        severity: "watch",
        title: "Fatty liver on the scan",
        body: "Read the results.",
        citedKeys: [],
        citedStudyIds: [],
        rank: 0,
      },
    ],
    markers: [],
    studies: [],
    followUps: [],
    links: [],
    episodes: [],
  });
  store.create.mockRejectedValueOnce(new Error("offline"));
  store.repo.insertQuestion.mockResolvedValueOnce(question("q1", "alice", []));

  await askQuestion("alice", "profile", { question: "What does my report say?" });

  const context = store.create.mock.calls[0]?.[0].messages[0]?.content[0]?.text;
  expect(context).toContain(
    "Scan report mentions a fatty liver. Read the results. " +
      "The scan report mentions a fatty liver. Read the scan report to see what it says.",
  );
  expect(context).not.toContain("Fatty liver on the scan");
});

test("a citation to an old scan link displays the current title", async () => {
  store.day = [
    question("q1", "alice", [{ kind: "finding", reportId: ids.report, target: ids.scanLink }]),
  ];
  const [item] = await loadReviewDay("2026-10-13", () => true);
  expect(item?.sentences[0]?.cites[0]).toMatchObject({
    target: ids.scanLink,
    label: "Scan report mentions a kidney stone",
    deleted: false,
  });
});

test("every cite kind gets the label, lab and date its chip shows", async () => {
  store.day = [
    question("q1", "alice", [
      { kind: "value", reportId: ids.report, target: "hba1c" },
      { kind: "catalog", reportId: null, target: "not_a_marker" },
      { kind: "study", reportId: ids.report, target: ids.study },
      { kind: "study", reportId: ids.report, target: "missing" },
      { kind: "finding", reportId: ids.report, target: ids.finding },
      { kind: "finding", reportId: ids.report, target: "missing" },
      { kind: "follow_up", reportId: ids.report, target: ids.followUp },
      { kind: "pattern", reportId: ids.report, target: "b12_deficiency" },
      { kind: "pattern", reportId: ids.report, target: "unknown_pattern" },
      { kind: "episode", reportId: null, target: ids.episode },
      { kind: "episode", reportId: null, target: "missing" },
      { kind: "link", reportId: ids.report, target: ids.otherReport },
      { kind: "report", reportId: ids.report, target: null },
    ]),
  ];

  const [item] = await loadReviewDay("2026-10-13", () => true);

  const shown = { labName: "Sunrise Diagnostics", date: "2026-08-04", deleted: false };
  expect(item!.sentences[0]!.cites).toMatchObject([
    { label: "HbA1c", ...shown },
    { label: "not_a_marker", labName: null, date: null, deleted: false },
    { label: "ultrasound, Abdomen", labName: "Lakeview Imaging Centre", date: "2026-08-06" },
    { label: "Blood panel", ...shown },
    { label: "HbA1c is in the watch range", ...shown },
    { label: "Blood panel", ...shown },
    { label: "Retest HbA1c", ...shown },
    { label: "B12 deficiency pattern", ...shown },
    { label: "Blood panel", ...shown },
    { label: "Thyroid workup", date: "2026-08-01", deleted: false },
    { label: null, labName: null, date: null, deleted: true },
    { label: null, ...shown },
    { label: "Blood panel", ...shown },
  ]);
  expect(store.repo.findCiteRows).toHaveBeenCalledWith("alice", {
    reports: [ids.report],
    studies: [ids.study, "missing"],
    findings: [ids.finding, "missing"],
    followUps: [ids.followUp],
    episodes: [ids.episode, "missing"],
  });
});

test("the review day keeps only sampled questions and resolves each as its own owner", async () => {
  store.day = [
    question("kept", "alice", [{ kind: "value", reportId: ids.report, target: "hba1c" }], {
      verdict: "minor",
    }),
    question("stranger", "bob", [{ kind: "value", reportId: ids.report, target: "hba1c" }]),
    question("left-out", "alice", [], { refusalKind: "fallback", flaggedAt: new Date() }),
  ];
  const sampled = vi.fn(({ id }: { id: string }) => id !== "left-out");

  const day = await loadReviewDay("2026-10-13", sampled);

  expect(sampled).toHaveBeenCalledWith({ id: "left-out", refusalKind: "fallback", flagged: true });
  expect(day.map(({ id, verdict }) => ({ id, verdict }))).toEqual([
    { id: "kept", verdict: "minor" },
    { id: "stranger", verdict: null },
  ]);
  expect(day[1]!.sentences[0]!.cites[0]).toMatchObject({ label: null, deleted: true });
  expect(JSON.stringify(day)).not.toContain("alice");
  expect(store.repo.findMarkerFacts).toHaveBeenCalledWith("alice", [
    { reportId: ids.report, markerKey: "hba1c" },
  ]);
  expect(store.repo.findMarkerFacts).toHaveBeenCalledWith("bob", []);
});

test("the review day shows only the stored values that a value cite of the item names", async () => {
  store.day = [question("q1", "alice", [{ kind: "value", reportId: ids.report, target: "hba1c" }])];
  store.facts = [
    { reportId: ids.report, markerKey: "hba1c", value: 5.9 },
    { reportId: ids.report, markerKey: "ldl", value: 140 },
    { reportId: ids.otherReport, markerKey: "hba1c", value: 6.4 },
  ];

  const [item] = await loadReviewDay("2026-10-13", () => true);

  expect(item!.facts).toEqual([{ reportId: ids.report, markerKey: "hba1c", value: 5.9 }]);
});

test("a stored verdict is counted in the review tally", async () => {
  await storeReview("q1", "pass");

  expect(store.reviews).toEqual([{ questionId: "q1", verdict: "pass" }]);
  expect(await countReviews()).toEqual([{ verdict: "pass", total: 1 }]);
});

test("a pattern chip keeps its target only when its report holds that pattern, so it never links to a missing fold", async () => {
  store.day = [
    question("q1", "alice", [
      { kind: "pattern", reportId: ids.report, target: "b12_deficiency" },
      { kind: "pattern", reportId: ids.report, target: "prediabetes" },
    ]),
  ];

  const [item] = await loadReviewDay("2026-10-13", () => true);

  expect(item!.sentences[0]!.cites).toMatchObject([
    { target: "b12_deficiency", label: "B12 deficiency pattern" },
    { target: null, label: "Prediabetes range" },
  ]);
});

test.each([
  ["1984-03-02", "2026-03-01", 41],
  ["1984-03-02", "2026-03-02", 42],
  [null, "2026-03-02", null],
])(
  "a snapshot with date of birth %s on %s carries age %s and no date of birth",
  (dateOfBirth, today, ageYears) => {
    const stored = {
      person: { dateOfBirth, sex: "female", ancestry: "south_asian" },
      reports: [],
      markers: [],
      studies: [],
      findings: [],
      followUps: [],
      links: [],
      episodes: [],
    };

    const snapshot = withAge(stored, today);

    expect(snapshot.person).toEqual({ ageYears, sex: "female", ancestry: "south_asian" });
    expect(JSON.stringify(snapshot)).not.toContain("1984");
  },
);

test("A failed usage insert preserves the account deletion error and logs no question text.", async () => {
  const deleted = new AppError(401, "Unauthorized");
  store.repo.insertQuestion.mockRejectedValueOnce(deleted);
  store.repo.insertClearedQuestion.mockRejectedValueOnce(new Error("private question"));
  const error = vi.spyOn(log, "error").mockImplementation(() => {});
  try {
    await expect(askQuestion("alice", "profile", { question: "I have chest pain" })).rejects.toBe(
      deleted,
    );
    expect(store.repo.insertClearedQuestion).toHaveBeenCalledTimes(1);
    expect(error.mock.calls).toEqual([["assistant usage insert failed"]]);
  } finally {
    error.mockRestore();
  }
});

test.each([
  { today: questionsPerDay, status: 429, message: dailyCapCopy },
  { today: 0, status: 503, message: unavailableCopy },
])("a $status takes priority over a fast quota rejection", async (limit) => {
  const { today, status, message } = limit;
  store.repo.countQuestionsToday.mockImplementationOnce(async () => {
    await Promise.resolve();
    return today;
  });
  store.isOverBudget.mockResolvedValueOnce(true);
  store.assertQuestionLeft.mockRejectedValueOnce(
    new AppError(402, "You have no questions left. Buy credits to ask more questions."),
  );

  const result = askQuestion("limited", "profile", { question: "What was my HbA1c?" });
  await expect(result).rejects.toMatchObject({ status, message });
  expect(store.assertQuestionLeft).toHaveBeenCalledOnce();
  expect(store.repo.findSnapshot).not.toHaveBeenCalled();
  expect(store.repo.listQuestions).not.toHaveBeenCalled();
});

test("a gated question skips caps, quota, snapshot and history", async () => {
  store.repo.insertQuestion.mockResolvedValueOnce(
    question("gated", "alice", [], { refusalKind: "emergency", answer: { sentences: [] } }),
  );

  const item = await askQuestion("alice", "profile", { question: "I have chest pain" });

  expect(item.refusalKind).toBe("emergency");
  expect(store.repo.countQuestionsToday).not.toHaveBeenCalled();
  expect(store.isOverBudget).not.toHaveBeenCalled();
  expect(store.assertQuestionLeft).not.toHaveBeenCalled();
  expect(store.repo.findSnapshot).not.toHaveBeenCalled();
  expect(store.repo.listQuestions).not.toHaveBeenCalled();
});
