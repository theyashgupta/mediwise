import { policyVersion } from "@mediwise/shared";
import { afterEach, expect, test, vi } from "vitest";
import { log } from "../../middleware/logger.js";
import {
  alertsFor,
  errorClass,
  getCreditHistory,
  kindOf,
  ledgerFilter,
  listFailedReads,
  logAlerts,
  retryFailedReport,
} from "./admin.service.js";

const now = new Date("2026-10-14T05:00:00Z");
const at = (iso: string) => new Date(iso);
const ledgerRow = (reason: string, delta: number, createdAt: string, extra = {}) => ({
  id: `${reason}-${createdAt}`,
  createdAt: at(createdAt),
  userId: "user-a",
  reason,
  fromReport: reason === "upload",
  delta,
  amountPaise: null,
  profiles: 2,
  ...extra,
});

const listAbandonedReportIds = vi.hoisted(() =>
  vi.fn<() => Promise<string[]>>().mockResolvedValue([]),
);

vi.mock("./admin.repo.js", () => ({
  listAbandonedReportIds,
  findQueue: async () => ({ depth: 1, oldestAt: new Date("2026-10-14T04:00:00Z") }),
  listFailedReports: async () => [
    {
      id: "r1",
      createdAt: new Date("2026-10-13T00:00:00Z"),
      reportError: "This file is already in your reports.",
      jobError: null,
    },
  ],
  listLedgerEvents: async (_filter: unknown, reasons: string[]) =>
    reasons.includes("questions")
      ? [ledgerRow("questions", -1, "2026-10-12T00:00:00Z")]
      : [
          ledgerRow("purchase", 5, "2026-10-13T00:00:00Z", { amountPaise: 19900 }),
          ledgerRow("upload", -1, "2026-10-12T00:00:00Z"),
        ],
  listChargedQuestions: async () => [
    { id: "q1", createdAt: at("2026-10-13T06:00:00Z"), userId: "user-a", profiles: 2 },
  ],
  sumLedger: async () => [
    { reason: "grant", fromReport: false, events: 1, credits: 5, amountPaise: 0 },
    { reason: "purchase", fromReport: false, events: 2, credits: 25, amountPaise: 79800 },
    { reason: "upload", fromReport: true, events: 3, credits: -3, amountPaise: 0 },
    { reason: "refund", fromReport: true, events: 1, credits: 1, amountPaise: 0 },
    { reason: "refund", fromReport: false, events: 1, credits: -5, amountPaise: 0 },
    { reason: "questions", fromReport: false, events: 2, credits: -2, amountPaise: 0 },
  ],
  countChargedQuestions: async () => 7,
  findReportOwner: async (id: string) => (id === "r1" ? "user-a" : undefined),
}));

vi.mock("../consents/consents.repo.js", () => ({
  listConsentsByUser: async () => [{ kind: "health_data", policyVersion, withdrawnAt: null }],
}));

const requeueFailedReport = vi.hoisted(() =>
  vi.fn(async (_owner: string, _id: string, check: (uploads: number, waiting: number) => void) =>
    check(10, 0),
  ),
);
vi.mock("../reports/reports.repo.js", () => ({
  findReportById: async () => ({ status: "failed" }),
  requeueFailedReport,
}));

const listJobsThisMonth = vi.hoisted(() => vi.fn().mockResolvedValue([]));
vi.mock("../spend/spend.repo.js", () => ({
  listJobsThisMonth,
  listQuestionsThisMonth: async () => [],
  findPurchasesThisMonth: async () => ({ purchases: 0, revenuePaise: 0 }),
}));

afterEach(() => vi.restoreAllMocks());

const minute = 60_000;

test("the spend alert holds from 80 percent of the monthly cap", () => {
  expect(alertsFor(1599, 2000, null)).toEqual([]);
  expect(alertsFor(1600, 2000, null)).toEqual(["spend"]);
  expect(alertsFor(2500, 2000, null)).toEqual(["spend"]);
});

test("the queue alert holds when a queued job is older than 30 minutes", () => {
  expect(alertsFor(0, 2000, 30 * minute)).toEqual([]);
  expect(alertsFor(0, 2000, 30 * minute + 1)).toEqual(["queue"]);
  expect(alertsFor(1600, 2000, 31 * minute)).toEqual(["spend", "queue"]);
});

test("a failed read gets a fixed error class, never its raw error text", () => {
  expect(errorClass("This file is damaged or is not a PDF. Upload the report again.", null)).toBe(
    "unreadable_file",
  );
  expect(errorClass("We found no lab values in this file. Upload a lab report.", null)).toBe(
    "no_values",
  );
  expect(errorClass("This file is already in your reports.", null)).toBe("duplicate");
  expect(errorClass("You have no report credits left.", null)).toBe("no_credits");
  expect(
    errorClass("You reached your limit for reading reports today. Try again tomorrow.", null),
  ).toBe("daily_limit");
  expect(
    errorClass("We could not read this report. Upload clearer photos or a smaller PDF.", null),
  ).toBe("read_stopped");
  expect(
    errorClass("These files are larger than 40 MB together. Upload a smaller PDF.", null),
  ).toBe("too_large");
  const generic = "We could not read this report. Try again in a few minutes.";
  expect(errorClass(generic, "529 Overloaded")).toBe("upstream");
  expect(errorClass(generic, "The worker stopped while running this job")).toBe("worker_stopped");
  expect(errorClass(generic, "Cannot read properties of undefined")).toBe("unexpected");
  expect(errorClass(null, null)).toBe("unexpected");
});

test("a refund with a report returns a read credit, a refund without one takes back a purchase", () => {
  expect(kindOf({ reason: "refund", fromReport: true })).toBe("refund");
  expect(kindOf({ reason: "refund", fromReport: false })).toBe("purchase_refund");
  expect(kindOf({ reason: "upload", fromReport: true })).toBe("upload");
});

test("the date filter covers whole UTC days, the to day included", () => {
  expect(ledgerFilter({ from: "2026-10-01", to: "2026-10-14", userId: "u" })).toEqual({
    from: new Date("2026-10-01T00:00:00Z"),
    to: new Date("2026-10-15T00:00:00Z"),
    userId: "u",
  });
  expect(ledgerFilter({})).toEqual({ from: undefined, to: undefined, userId: undefined });
});

test("the credit history totals each kind and keeps report credits apart from question packs", async () => {
  const history = await getCreditHistory({});

  expect(history.reportCredits.totals).toEqual([
    { kind: "grant", events: 1, credits: 5, amountPaise: 0 },
    { kind: "purchase", events: 2, credits: 25, amountPaise: 79800 },
    { kind: "upload", events: 3, credits: -3, amountPaise: 0 },
    { kind: "refund", events: 1, credits: 1, amountPaise: 0 },
    { kind: "purchase_refund", events: 1, credits: -5, amountPaise: 0 },
  ]);
  expect(history.questionPacks.totals).toEqual([
    { kind: "questions", events: 2, credits: -2, amountPaise: 0 },
    { kind: "question", events: 7, credits: 0, amountPaise: 0 },
  ]);
  expect(history.reportCredits.events.map((e) => [e.kind, e.credits, e.amountPaise])).toEqual([
    ["purchase", 5, 19900],
    ["upload", -1, null],
  ]);
  expect(history.questionPacks.events.map((e) => [e.kind, e.credits, e.profiles])).toEqual([
    ["question", null, 2],
    ["questions", -1, 2],
  ]);
});

test("the failed reads carry an error class, never the raw error text", async () => {
  expect(await listFailedReads()).toEqual([
    { id: "r1", createdAt: "2026-10-13T00:00:00.000Z", errorClass: "duplicate" },
  ]);
});

test("the alert check writes one structured warning per alert, at most every 15 minutes", async () => {
  const warn = vi.spyOn(log, "warn").mockImplementation(() => undefined);
  await logAlerts(now);
  await logAlerts(new Date(now.getTime() + 14 * minute));

  expect(warn.mock.calls).toEqual([["alert kind=queue depth=1 oldest_minutes=60"]]);

  warn.mockClear();
  const ids = Array.from({ length: 11 }, (_, i) => `r${i + 1}`);
  listAbandonedReportIds.mockResolvedValueOnce(ids).mockResolvedValueOnce(ids);
  await logAlerts(new Date(now.getTime() + 15 * minute));
  await logAlerts(new Date(now.getTime() + 30 * minute));

  const line = "alert kind=abandoned reports=11 ids=r1,r2,r3,r4,r5,r6,r7,r8,r9,r10";
  expect(warn.mock.calls.filter(([message]) => message === line)).toEqual([[line], [line]]);
});

test("a failed abandoned report query logs a safe error and preserves spend and queue alerts", async () => {
  vi.resetModules();
  const { logAlerts } = await import("./admin.service.js");
  const { log } = await import("../../middleware/logger.js");
  const warn = vi.spyOn(log, "warn").mockImplementation(() => undefined);
  const error = vi.spyOn(log, "error").mockImplementation(() => undefined);
  listJobsThisMonth.mockResolvedValueOnce([{ outputTokens: 1_600_000 }]);
  listAbandonedReportIds.mockRejectedValueOnce(
    Object.assign(new Error("Query failed\nparams: private"), { params: [] }),
  );

  await logAlerts(now);

  expect(error).toHaveBeenCalledWith("alert kind=abandoned error=Query failed");
  expect(warn.mock.calls).toEqual([
    ["alert kind=spend month_cents=1600 cap_cents=2000 share=0.80"],
    ["alert kind=queue depth=1 oldest_minutes=60"],
  ]);
});

test("an operator can retry a failed report at the owner's daily limit", async () => {
  await retryFailedReport("r1");
  expect(requeueFailedReport).toHaveBeenCalledWith("user-a", "r1", expect.any(Function), true);
});

test("a retry of a report that does not exist is a 404", async () => {
  await expect(retryFailedReport("missing")).rejects.toMatchObject({ status: 404 });
});
