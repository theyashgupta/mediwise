import { setImmediate } from "node:timers/promises";
import { policyVersion } from "@mediwise/shared";
import { Hono } from "hono";
import { beforeEach, expect, test, vi } from "vitest";
import { handleError } from "../../common/problem.js";
import { env } from "../../config/env.js";
import type { AuthEnv } from "../../middleware/auth.js";
import { runPaidCall } from "../spend/index.js";
import { reportsRoutes } from "./reports.routes.js";
import { backfillReportTitles, egfrEquation } from "./reports.service.js";

const store = vi.hoisted(() => {
  type Report = {
    id: string;
    owner: string;
    profileId: string;
    status: string;
    error?: string;
    createdAt: Date;
    note?: string | null;
    title?: string | null;
    titleEdited?: boolean;
    dateAmbiguous?: boolean;
  };
  type File = {
    id?: string;
    reportId: string;
    storagePath: string;
    size: number;
    name?: string;
    pageClasses?: string[] | null;
    skipReason?: string | null;
  };
  const reports: Report[] = [];
  const files: File[] = [];
  const objects = new Map<string, number>();
  const jobs: string[] = [];
  const markerRows: object[] = [];
  const followUpRows: object[] = [];
  const historyRows: object[] = [];
  const studyRows: object[] = [];
  const findingRows: object[] = [];
  const visits = new Map<string, object>();
  const links: object[] = [];
  const insights: { current?: object; usage?: object } = {};
  const credits = new Map<string, { balance: number; readsToday: number }>();
  const waiting = (owner: string) =>
    reports.filter((r) => r.owner === owner && ["draft", "queued", "paused"].includes(r.status))
      .length;
  const view = ({
    id,
    profileId,
    status,
    error,
    createdAt,
    note,
    title,
    titleEdited,
    dateAmbiguous,
  }: Report) => ({
    id,
    profileId,
    status,
    error,
    createdAt,
    note: note ?? null,
    title: title ?? null,
    titleEdited: titleEdited ?? false,
    dateAmbiguous: dateAmbiguous ?? false,
    markerCount: 0,
  });
  const find = (owner: string, id: string) =>
    reports.find((report) => report.id === id && report.owner === owner);
  const queued: string[] = [];
  const drop = (match: (report: Report) => boolean) => {
    const gone = reports.filter(match);
    gone.forEach((report) => reports.splice(reports.indexOf(report), 1));
    const ids = gone.map((report) => report.id);
    queued.push(
      ...files.filter((file) => ids.includes(file.reportId)).map((file) => file.storagePath),
    );
    return { deletedCount: ids.length };
  };
  return {
    queued,
    reports,
    files,
    objects,
    jobs,
    markerRows,
    followUpRows,
    historyRows,
    studyRows,
    findingRows,
    visits,
    links,
    insights,
    credits,
    findingsRepo: {
      listFindings: async () => [...findingRows],
      findVisits: async (ids: string[]) =>
        new Map(
          ids.flatMap((id) => {
            const visit = visits.get(id);
            return visit ? [[id, { profileId: aliceProfile, patterns: [], visit }] as const] : [];
          }),
        ),
      findVisit: async (id: string) => {
        const visit = visits.get(id);
        return visit && { profileId: aliceProfile, patterns: [], visit };
      },
    },
    linksRepo: {
      listLinks: async () => links,
      listReportsAfter: async () => [],
      listVisitDates: async () => [],
    },
    profilesRepo: {
      findProfileById: async (owner: string, id: string) =>
        owner === "alice" && id === aliceProfile ? { id, isSelf: true } : undefined,
    },
    storage: {
      createSignedUploadUrl: async (path: string) => ({ signedUrl: `https://storage/${path}` }),
      list: async (prefix: string) =>
        [...objects]
          .filter(([path]) => path.startsWith(`${prefix}/`))
          .map(([path, size]) => ({ name: path.slice(prefix.length + 1), metadata: { size } })),
      remove: async (paths: string[]) => paths.forEach((path) => objects.delete(path)),
    },
    repo: {
      findReportById: async (owner: string, id: string) => {
        const report = find(owner, id);
        return report && view(report);
      },
      listReportFiles: async (reportId: string) =>
        files.filter((file) => file.reportId === reportId),
      listReportsByProfile: async (owner: string, profileId: string, limit: number) =>
        reports
          .filter((r) => r.owner === owner && r.profileId === profileId && r.status !== "draft")
          .map((report) => ({ ...view(report), cursor: report.createdAt.toISOString() }))
          .slice(0, limit),
      insertDraftReport: async (
        owner: string,
        report: { id: string; profileId: string },
        reportFiles: { storagePath: string; size: number }[],
        check: (usage: { balance: number; readsToday: number; waiting: number }) => void,
      ) => {
        check({
          ...(credits.get(owner) ?? { balance: 0, readsToday: 0 }),
          waiting: waiting(owner),
        });
        reports.push({ ...report, owner, status: "draft", createdAt: new Date() });
        files.push(...reportFiles.map((file) => ({ ...file, reportId: report.id })));
      },
      queueDraftReport: async (owner: string, id: string) => {
        const report = find(owner, id);
        if (report?.status !== "draft") return;
        report.status = "queued";
        jobs.push(id);
      },
      deleteReport: async (owner: string, id: string) =>
        drop((r) => r.owner === owner && r.id === id && r.status !== "processing"),
      deleteDraftsCreatedBefore: async (owner: string, before: Date) =>
        drop((r) => r.owner === owner && r.status === "draft" && r.createdAt < before),
      listReportMarkers: async () => [...markerRows],
      listFollowUps: async () => followUpRows,
      findReportInsights: async () => insights.current,
      saveTranslation: async (_id: string, translations: object, usage: object) => {
        insights.current = { ...insights.current, translations };
        insights.usage = usage;
      },
      listStudies: async () => studyRows,
      findReportProfile: async (owner: string, id: string) =>
        find(owner, id) && { id: aliceProfile, sex: "male", ancestry: "south_asian" },
      listMarkerHistory: async () => historyRows,
      listTranslationJobTokens: async () => [],
      findReadJobTokens: async () => ({ usage: null, inputTokens: 10_000, outputTokens: 1_000 }),
      updateReportNote: async (owner: string, id: string, note: string | null) => {
        const report = find(owner, id);
        if (!report) return undefined;
        report.note = note;
        return { note };
      },
      updateReportTitle: async (owner: string, id: string, title: string, titleEdited: boolean) => {
        const report = find(owner, id);
        if (!report) return undefined;
        Object.assign(report, { title, titleEdited });
        return { title, titleEdited };
      },
      findTitleFacts: async (id: string) => {
        const report = reports.find((stored) => stored.id === id);
        return (
          report && {
            collectedAt: "2025-02-01",
            createdAt: report.createdAt,
            markerKeys: [
              ...Array.from({ length: 44 }, (_, i) => `marker_${i}`),
              "marker_0",
              null,
              "systolic_bp",
            ],
            studies: [
              { kind: "ultrasound" as const, performedAt: "2025-02-01" },
              { kind: "ultrasound" as const, performedAt: "2025-02-11" },
            ],
          }
        );
      },
      listRuleTitledReportIds: async () =>
        reports.filter((report) => !report.titleEdited).map((report) => report.id),
      saveRuleTitle: async (id: string, title: string) => {
        const report = reports.find((stored) => stored.id === id);
        if (report && !report.titleEdited) report.title = title;
      },
      requeueFailedReport: async (
        owner: string,
        id: string,
        check: (uploads: number, waiting: number) => void,
      ) => {
        const report = find(owner, id);
        if (report?.status !== "failed") return;
        check(credits.get(owner)?.readsToday ?? 0, waiting(owner));
        report.status = "queued";
        jobs.push(id);
      },
    },
  };
});
const aliceProfile = vi.hoisted(() => "5f0c6a8e-6c1a-4a39-9c43-2c1f7c3e2a10");

vi.mock("./reports.repo.js", () => store.repo);
vi.mock("../profiles/profiles.repo.js", () => store.profilesRepo);
vi.mock("../spend/spend.repo.js", () => ({
  insertLostUsage: edge.insertLostUsage,
  listJobsThisMonth: async () => [],
  listQuestionsThisMonth: async () => [],
}));

vi.mock("../storage-deletions/storage-deletions.repo.js", () => ({
  listRemovablePaths: async (after?: string) => (after ? [] : store.queued.slice(0, 1000)),
  finishDeletions: async () => {},
}));
vi.mock("../../lib/storage.js", () => store.storage);
vi.mock("../findings/findings.repo.js", () => store.findingsRepo);
vi.mock("../links/links.repo.js", () => store.linksRepo);
const consentVersions = vi.hoisted(() => new Map<string, string>());
vi.mock("../consents/consents.repo.js", () => ({
  listConsentsByUser: async (userId: string) => {
    const policyVersion = consentVersions.get(userId);
    return policyVersion
      ? [{ kind: "health_data", policyVersion, acceptedAt: new Date(), withdrawnAt: null }]
      : [];
  },
}));
const edge = vi.hoisted(() => ({ create: vi.fn(), insertLostUsage: vi.fn() }));
vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create: edge.create } },
}));

const app = new Hono<AuthEnv>()
  .use(async (c, next) => {
    c.set("userId", c.req.header("x-user") ?? "alice");
    await next();
  })
  .route("/reports", reportsRoutes);
app.onError(handleError);

const mb = 1024 * 1024;
const pdf = { name: "report.pdf", mime: "application/pdf", size: 3 * mb };
const photo = { name: "page.jpg", mime: "image/jpeg", size: 2 * mb };

function call(method: string, path: string, user = "alice", body?: object) {
  return app.request(path, {
    method,
    headers: { "x-user": user, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
}

async function create(files: object[]) {
  const res = await call("POST", "/reports", "alice", { profileId: aliceProfile, files });
  return { res, body: (await res.json()) as { id: string; uploadUrls: string[] } };
}

function uploadAll(urls: string[], sizes: number[]) {
  urls.forEach((url, i) => store.objects.set(url.replace("https://storage/", ""), sizes[i] ?? 0));
}

async function list() {
  const res = await call("GET", `/reports?profileId=${aliceProfile}`);
  return ((await res.json()) as { items: { id: string; status: string }[] }).items;
}

beforeEach(() => {
  edge.create.mockReset();
  edge.insertLostUsage.mockClear();
  store.reports.length = 0;
  store.files.length = 0;
  store.jobs.length = 0;
  store.findingRows.length = 0;
  store.visits.clear();
  store.links.length = 0;
  store.markerRows.length = 0;
  store.followUpRows.length = 0;
  store.historyRows.length = 0;
  store.studyRows.length = 0;
  store.insights.current = undefined;
  store.objects.clear();
  store.queued.length = 0;
  store.credits.clear();
  store.credits.set("alice", { balance: 50, readsToday: 0 });
  consentVersions.clear();
  consentVersions.set("alice", policyVersion);
  env.CLAUDE_HARD_STOP = false;
});

test("a PDF and a set of photos become two queued reports with their files in storage", async () => {
  const one = await create([pdf]);
  const two = await create([photo, photo]);
  expect(one.res.status).toBe(201);
  expect(one.body.uploadUrls).toEqual([`https://storage/alice/${one.body.id}/0.pdf`]);
  expect(two.body.uploadUrls).toHaveLength(2);
  expect(await list()).toEqual([]);

  uploadAll(one.body.uploadUrls, [pdf.size]);
  uploadAll(two.body.uploadUrls, [photo.size, photo.size]);
  for (const { id } of [one.body, two.body]) {
    const res = await call("POST", `/reports/${id}/uploaded`);
    expect(await res.json()).toMatchObject({ id, status: "queued" });
  }

  expect((await list()).map((report) => report.status)).toEqual(["queued", "queued"]);
  expect(store.jobs).toEqual([one.body.id, two.body.id]);
  expect(store.objects.size).toBe(3);
});

test("PDFs and photos in one upload become one report with one upload URL per file", async () => {
  const { res, body } = await create([pdf, pdf, photo]);
  expect(res.status).toBe(201);
  expect(body.uploadUrls).toEqual([
    `https://storage/alice/${body.id}/0.pdf`,
    `https://storage/alice/${body.id}/1.pdf`,
    `https://storage/alice/${body.id}/2.jpg`,
  ]);
  expect(store.files.map((file) => file.name)).toEqual(["report.pdf", "report.pdf", "page.jpg"]);
});

test("21 files and a 30 MB file are refused with a 400", async () => {
  expect((await create(Array(21).fill(photo))).res.status).toBe(400);
  expect((await create([{ ...pdf, size: 30 * mb }])).res.status).toBe(400);
  expect(store.reports).toEqual([]);
});

test("a report lists its other documents, its skipped duplicates and a removed identity page", async () => {
  const { body } = await create([pdf]);
  store.files.length = 0;
  const file = (name: string, pageClasses: string[] | null, skipReason: string | null = null) =>
    store.files.push({
      reportId: body.id,
      storagePath: "",
      size: 1,
      name,
      pageClasses,
      skipReason,
    });
  file("lab-a.pdf", ["lab_panel", "lab_panel", "imaging_report"]);
  file("medical-reports.pdf", null, "duplicate");
  file("usg.pdf", ["imaging_report"]);
  file("mer-id.pdf", ["examination_form", "identity_document"]);
  file("aadhaar.jpg", ["identity_document"], "identity");
  file("discharge.pdf", ["other"]);
  file("chest-xray.jpg", ["raw_image"]);

  const res = await call("GET", `/reports/${body.id}`);

  expect(((await res.json()) as { files: unknown }).files).toEqual({
    otherDocuments: [{ name: "discharge.pdf", documentClass: "other" }],
    images: ["chest-xray.jpg"],
    duplicates: ["medical-reports.pdf"],
    identityRemoved: true,
  });
});

test("a report for another user's profile returns 404", async () => {
  const res = await call("POST", "/reports", "bob", { profileId: aliceProfile, files: [pdf] });
  expect(res.status).toBe(404);
});

test("another user cannot read, confirm or delete a report", async () => {
  const { body } = await create([pdf]);
  expect((await call("GET", `/reports/${body.id}`, "bob")).status).toBe(404);
  expect((await call("POST", `/reports/${body.id}/uploaded`, "bob")).status).toBe(404);
  expect((await call("DELETE", `/reports/${body.id}`, "bob")).status).toBe(404);
});

test("confirming before every file arrives, or with a different size, returns 409", async () => {
  const { body } = await create([photo, photo]);
  uploadAll(body.uploadUrls.slice(0, 1), [photo.size]);
  const missing = await call("POST", `/reports/${body.id}/uploaded`);
  expect(missing.status).toBe(409);
  expect(await missing.json()).toMatchObject({ title: "Some files did not finish uploading" });
  uploadAll(body.uploadUrls, [photo.size, 9 * mb]);
  const wrongSize = await call("POST", `/reports/${body.id}/uploaded`);
  expect(wrongSize.status).toBe(409);
  expect(await wrongSize.json()).toMatchObject({ title: "Some files did not finish uploading" });
  expect(store.jobs).toEqual([]);
});

test("confirming twice adds one job", async () => {
  const { body } = await create([pdf]);
  uploadAll(body.uploadUrls, [pdf.size]);
  await call("POST", `/reports/${body.id}/uploaded`);
  expect((await call("POST", `/reports/${body.id}/uploaded`)).status).toBe(200);
  expect(store.jobs).toHaveLength(1);
});

test("deleting a report removes its files, and a processing report returns 409", async () => {
  const { body } = await create([pdf]);
  uploadAll(body.uploadUrls, [pdf.size]);
  expect((await call("DELETE", `/reports/${body.id}`)).status).toBe(204);
  expect(store.objects.size).toBe(0);
  expect((await call("GET", `/reports/${body.id}`)).status).toBe(404);

  const busy = await create([pdf]);
  const report = store.reports.find((r) => r.id === busy.body.id);
  if (report) report.status = "processing";
  expect((await call("DELETE", `/reports/${busy.body.id}`)).status).toBe(409);
});

async function createDraftMinutesAgo(minutes: number) {
  const { body } = await create([pdf]);
  uploadAll(body.uploadUrls, [pdf.size]);
  const report = store.reports.find((r) => r.id === body.id);
  if (!report) throw new Error("Expected a draft");
  report.createdAt = new Date(Date.now() - minutes * 60 * 1000);
  return report.id;
}

test("listing reports leaves all stores unchanged and a stale draft readable", async () => {
  const id = await createDraftMinutesAgo(61);
  const { reports, files, jobs, credits, objects, queued } = store;
  const before = structuredClone({ reports, files, jobs, credits, objects, queued });

  expect(await list()).toEqual([]);
  expect({ reports, files, jobs, credits, objects, queued }).toEqual(before);
  expect((await call("GET", `/reports/${id}`)).status).toBe(200);
});

test("a user with one credit can replace a stale draft and its files are deleted", async () => {
  store.credits.set("alice", { balance: 1, readsToday: 0 });
  const id = await createDraftMinutesAgo(61);
  const { res, body } = await create([pdf]);

  expect(res.status).toBe(201);
  expect(store.reports.map((report) => report.id)).toEqual([body.id]);
  expect((await call("GET", `/reports/${id}`)).status).toBe(404);
  expect(store.objects.size).toBe(0);
});

test("creating a report keeps a 59-minute-old draft and its file", async () => {
  const id = await createDraftMinutesAgo(59);
  expect((await create([pdf])).res.status).toBe(201);
  expect((await call("GET", `/reports/${id}`)).status).toBe(200);
  expect(store.objects.size).toBe(1);
});

function stored(row: object) {
  return {
    markerKey: null,
    rawName: "",
    value: null,
    valueText: null,
    unit: null,
    printedValue: null,
    printedUnit: null,
    labRangeLow: null,
    labRangeHigh: null,
    status: null,
    calibratedLow: null,
    calibratedHigh: null,
    derived: false,
    ...row,
  };
}

test("an unfinished report returns its status and profile with empty sections", async () => {
  const { body } = await create([pdf]);
  const res = await call("GET", `/reports/${body.id}`);
  expect(await res.json()).toMatchObject({
    status: "draft",
    profileId: aliceProfile,
    moveFirst: [],
    categories: [],
    followUps: [],
    patterns: [],
    doctorQuestions: [],
    narrative: null,
    header: { capped: false },
  });
});

test("a saved note comes back with the report, and an empty note clears it", async () => {
  const { body } = await create([pdf]);
  const note = "  Tired for two weeks. Started walking daily.  ";

  const saved = await call("PUT", `/reports/${body.id}/note`, "alice", { note });
  expect(saved.status).toBe(200);
  expect(await saved.json()).toEqual({ note: note.trim() });
  expect(await (await call("GET", `/reports/${body.id}`)).json()).toMatchObject({
    note: note.trim(),
  });

  await call("PUT", `/reports/${body.id}/note`, "alice", { note: " " });
  expect(await (await call("GET", `/reports/${body.id}`)).json()).toMatchObject({ note: null });
});

test("a renamed report keeps the user's title, and an empty title gives back the rule title", async () => {
  const { body } = await create([pdf]);
  const renamed = await call("PUT", `/reports/${body.id}/title`, "alice", {
    title: "  Feb checkup and scans  ",
  });
  expect(renamed.status).toBe(200);
  expect(await renamed.json()).toEqual({ title: "Feb checkup and scans", titleEdited: true });
  expect(await (await call("GET", `/reports/${body.id}`)).json()).toMatchObject({
    header: { title: "Feb checkup and scans", titleEdited: true },
  });

  const restored = await call("PUT", `/reports/${body.id}/title`, "alice", { title: "" });
  expect(await restored.json()).toEqual({
    title: "1 to 11 Feb 2025 · blood panel (46 markers), ultrasound x2",
    titleEdited: false,
  });
});

test("a title of 61 characters returns 400, and another user's report returns 404", async () => {
  const { body } = await create([pdf]);
  const long = await call("PUT", `/reports/${body.id}/title`, "alice", { title: "a".repeat(61) });
  expect(long.status).toBe(400);
  expect(JSON.stringify(await long.json())).toContain("Write 60 characters or fewer");
  expect((await call("PUT", `/reports/${body.id}/title`, "bob", { title: "Hi" })).status).toBe(404);
});

test("the backfill sets the rule title of every report the user did not rename", async () => {
  const first = (await create([pdf])).body;
  const second = (await create([pdf])).body;
  await call("PUT", `/reports/${second.id}/title`, "alice", { title: "My own title" });

  expect(await backfillReportTitles()).toBe(1);
  const title = async (id: string) =>
    ((await (await call("GET", `/reports/${id}`)).json()) as { header: { title: string } }).header
      .title;
  expect(await title(first.id)).toBe("1 to 11 Feb 2025 · blood panel (46 markers), ultrasound x2");
  expect(await title(second.id)).toBe("My own title");
});

test("a note of 1,001 characters returns 400, and another user's report returns 404", async () => {
  const { body } = await create([pdf]);

  expect(
    (await call("PUT", `/reports/${body.id}/note`, "alice", { note: "a".repeat(1000) })).status,
  ).toBe(200);
  const long = await call("PUT", `/reports/${body.id}/note`, "alice", { note: "a".repeat(1001) });
  expect(long.status).toBe(400);
  expect(JSON.stringify(await long.json())).toContain("Write 1,000 characters or fewer");
  expect((await call("PUT", `/reports/${body.id}/note`, "bob", { note: "Hi" })).status).toBe(404);
});

test("only ADMIN_USER_ID sees the Claude cost of a report, in cents", async () => {
  const { body } = await create([pdf]);
  env.ADMIN_USER_ID = "admin-user";
  expect(await (await call("GET", `/reports/${body.id}`)).json()).not.toHaveProperty("costCents");

  env.ADMIN_USER_ID = "alice";
  expect(await (await call("GET", `/reports/${body.id}`)).json()).toMatchObject({ costCents: 3 });
  env.ADMIN_USER_ID = undefined;
});

test("a done report returns its stored patterns, findings, doctor questions and narrative", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "done";
  const narrative = {
    sections: [{ heading: "The headline", sentences: [{ text: "One.", markerKeys: [] }] }],
  };
  store.insights.current = {
    patterns: [{ key: "gout_risk", matched: [{ markerKey: "uric_acid" }] }],
    doctorQuestions: ["My uric acid is high. What is my risk of gout?"],
    narrative,
  };
  const finding = {
    kind: "change",
    severity: "watch",
    title: "Uric acid worsening: 6.1 mg/dL in Jan 2024, 7.9 mg/dL in Feb 2025",
    body: "Uric acid rose by 1.8 mg/dL.",
    citedKeys: ["uric_acid"],
    citedStudyIds: [],
  };
  store.findingRows.push(finding);

  const detail = await (await call("GET", `/reports/${body.id}`)).json();

  expect(detail).toMatchObject({
    patterns: [{ key: "gout_risk", matched: [{ markerKey: "uric_acid" }] }],
    findings: [{ ...finding, sequence: null }],
    doctorQuestions: ["My uric acid is high. What is my risk of gout?"],
    narrative,
  });
});

test("an alert that a linked later ultrasound settles leaves the findings, the questions and the headline", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "done";
  const line = "A 4.2 x 3.1 cm complex mass in the right adnexa.";
  const ultrasound = { kind: "ultrasound", bodyRegion: "Pelvis", result: null, measurements: [] };
  store.visits.set(body.id, {
    date: "2025-02-10",
    labName: null,
    markers: [],
    studies: [{ ...ultrasound, id: "study-a", impression: line }],
  });
  store.visits.set("report-b", {
    date: "2025-03-24",
    labName: null,
    markers: [],
    studies: [{ ...ultrasound, id: "study-b", impression: "No adnexal mass is seen." }],
  });
  store.links.push({
    id: "link-1",
    earlierReportId: body.id,
    laterReportId: "report-b",
    kind: "repeat",
    createdBy: "detector",
    state: "proposed",
    other: { id: "report-b", labName: "Riverside Diagnostics", date: "2025-03-24" },
  });
  const alert = {
    kind: "study_alert",
    severity: "risk",
    title: `Your ultrasound report says: "${line}"`,
    body: "Your ultrasound report prints this line.",
    citedKeys: [],
    citedStudyIds: ["study-a"],
  };
  store.findingRows.push(alert);
  store.insights.current = {
    patterns: [],
    doctorQuestions: [`My ultrasound report says: "${line}" What does this line mean for me?`],
    narrative: {
      sections: [
        {
          heading: "The headline",
          sentences: [
            { text: "Ask your doctor about a line in your ultrasound report.", markerKeys: [] },
            { text: "Most markers are optimal.", markerKeys: [] },
          ],
        },
      ],
    },
  };

  type Detail = {
    findings: object[];
    settled: object[];
    doctorQuestions: string[];
    narrative: { sections: { sentences: object[] }[] };
    links: object[];
  };
  const detail = (await (await call("GET", `/reports/${body.id}`)).json()) as Detail;

  expect(detail.findings).toEqual([]);
  expect(detail.settled).toEqual([
    {
      kind: "study_alert",
      title: alert.title,
      state: "settled",
      earlier: { reportId: body.id, date: "2025-02-10", labName: null, text: line },
      later: {
        reportId: "report-b",
        date: "2025-03-24",
        labName: null,
        text: "No adnexal mass is seen.",
      },
    },
  ]);
  expect(detail.doctorQuestions).toEqual([]);
  expect(detail.narrative.sections[0]?.sentences).toEqual([
    { text: "Most markers are optimal.", markerKeys: [] },
  ]);
  expect(detail.links).toEqual([
    {
      id: "link-1",
      kind: "repeat",
      state: "proposed",
      createdBy: "detector",
      role: "earlier",
      other: { id: "report-b", labName: "Riverside Diagnostics", date: "2025-03-24" },
    },
  ]);

  store.links.length = 0;
  const open = (await (await call("GET", `/reports/${body.id}`)).json()) as Detail;
  expect(open.findings).toEqual([{ ...alert, sequence: null }]);
  expect(open.settled).toEqual([]);
});

test("a done report without stored insights returns empty patterns and no narrative", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "done";
  store.insights.current = { patterns: null, doctorQuestions: null, narrative: null };

  const detail = await (await call("GET", `/reports/${body.id}`)).json();

  expect(detail).toMatchObject({ patterns: [], doctorQuestions: [], narrative: null });
});

test("a done report lists its studies impression first, keeps a film with its X-ray, and shows BMI with the vitals", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "done";
  store.files.length = 0;
  store.files.push(
    {
      id: "file-lab",
      reportId: body.id,
      storagePath: "",
      size: 1,
      name: "lab-a.pdf",
      pageClasses: ["lab_panel", "imaging_report"],
    },
    {
      id: "file-film",
      reportId: body.id,
      storagePath: "",
      size: 1,
      name: "chest-xray.jpg",
      pageClasses: ["raw_image"],
    },
  );
  store.studyRows.push({
    id: "study-1",
    kind: "ultrasound",
    bodyRegion: "Abdomen and pelvis",
    findingsText: "Liver: increased echogenicity",
    impressionText: "Grade I fatty liver.",
    familyHistory: null,
    performedAt: "2025-02-01",
    signedBy: "Dr. A",
    pageIndex: 0,
    fileName: "usg.pdf",
    filmFileId: "file-film",
    filmName: "chest-xray.jpg",
    measurements: [
      {
        studyId: "study-1",
        key: "spleen_length",
        value: 9,
        valueText: null,
        unit: "cm",
        printedRange: null,
        status: null,
      },
      {
        studyId: "study-1",
        key: "liver_length",
        value: 13,
        valueText: null,
        unit: "cm",
        printedRange: null,
        status: "optimal",
      },
      {
        studyId: "study-1",
        key: "made_up",
        value: 1,
        valueText: null,
        unit: null,
        printedRange: null,
        status: null,
      },
    ],
  } as never);
  store.markerRows.push(
    stored({
      markerKey: "bmi",
      rawName: "Body mass index",
      value: 26.5,
      unit: "kg/m²",
      status: "watch",
      calibratedLow: 18.5,
      calibratedHigh: 22.9,
      derived: true,
    }),
  );

  const detail = (await (await call("GET", `/reports/${body.id}`)).json()) as {
    studies: unknown[];
    files: { images: string[] };
    moveFirst: unknown[];
    derived: unknown[];
    categories: { key: string; markers: { markerKey: string }[] }[];
  };

  expect(detail.studies).toEqual([
    expect.objectContaining({
      kind: "ultrasound",
      impression: "Grade I fatty liver.",
      findings: "Liver: increased echogenicity",
      fileName: "usg.pdf",
      page: 1,
      filmName: "chest-xray.jpg",
      measurements: [
        expect.objectContaining({
          key: "liver_length",
          name: "Liver length",
          value: 13,
          status: "optimal",
        }),
        expect.objectContaining({ key: "spleen_length", status: "unknown" }),
      ],
    }),
  ]);
  expect(detail.files.images).toEqual([]);
  expect(detail.categories).toEqual([
    expect.objectContaining({
      key: "vitals",
      markers: [expect.objectContaining({ markerKey: "bmi" })],
    }),
  ]);
  expect(detail.derived).toEqual([]);
  expect(detail.moveFirst).toEqual([]);
});

test("a done report groups markers by catalog category with catalog copy, ranks move first and lists ratios, unmapped and unmeasured", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "done";
  store.markerRows.push(
    stored({ markerKey: "hemoglobin", rawName: "Hb", valueText: "see above" }),
    stored({
      markerKey: "hemoglobin",
      rawName: "Haemoglobin",
      value: 10,
      unit: "g/dL",
      status: "risk",
      calibratedLow: 13,
      calibratedHigh: 17,
    }),
    stored({
      markerKey: "tsh",
      value: 2,
      unit: "uIU/mL",
      status: "optimal",
      calibratedLow: 0.5,
      calibratedHigh: 2.5,
    }),
    stored({
      markerKey: "glucose_fasting",
      value: 105,
      unit: "mg/dL",
      status: "watch",
      calibratedLow: 70,
      calibratedHigh: 99,
    }),
    stored({
      markerKey: "tc_hdl_ratio",
      value: 3.5,
      unit: "ratio",
      status: "optimal",
      calibratedHigh: 4.5,
      derived: true,
    }),
    stored({ rawName: "HBsAg", valueText: "Non Reactive" }),
  );
  store.followUpRows.push(
    {
      kind: "retest",
      markerKey: "hemoglobin",
      title: "Retest",
      why: "Low",
      nextAction: "Book",
      rank: 1,
    },
    {
      kind: "measure",
      markerKey: "lipoprotein_a",
      title: "Measure",
      why: "Missing",
      nextAction: "Ask",
      rank: 2,
    },
  );

  const detail = await (await call("GET", `/reports/${body.id}`)).json();

  expect(detail).toMatchObject({
    header: {
      coverage: { measured: 3, core: 16 },
      capped: true,
      formula: expect.stringMatching(/weighted mean/),
    },
    moveFirst: [
      { markerKey: "hemoglobin", severity: "critical", deviation: -0.75 },
      { markerKey: "glucose_fasting", severity: "out_of_optimal" },
    ],
    categories: [
      { key: "metabolic", markers: [{ markerKey: "glucose_fasting" }] },
      { key: "thyroid", markers: [{ markerKey: "tsh", status: "optimal", deviation: 0 }] },
      {
        key: "blood_count",
        markers: [
          {
            markerKey: "hemoglobin",
            description: expect.stringMatching(/\w/),
            value: 10,
            labRange: null,
            calibratedRange: { low: 13, high: 17 },
          },
        ],
      },
    ],
    derived: [{ markerKey: "tc_hdl_ratio", name: "Total cholesterol to HDL ratio" }],
    unmapped: [{ rawName: "HBsAg", valueText: "Non Reactive" }],
    followUps: [{ kind: "retest", next: "Book" }, { kind: "measure" }],
    unmeasured: [{ markerKey: "lipoprotein_a" }],
  });
});

test("a report from abroad shows the printed unit beside the canonical one, HbA1c once, the eGFR equation and the date flag", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) Object.assign(report, { status: "done", dateAmbiguous: true });
  store.markerRows.push(
    stored({
      markerKey: "creatinine",
      rawName: "Creatinine",
      value: 1,
      unit: "mg/dL",
      printedValue: 88.4,
      printedUnit: "umol/L",
      status: "optimal",
    }),
    stored({
      markerKey: "hba1c",
      rawName: "HbA1c",
      value: 6.5,
      unit: "%",
      printedValue: 6.5,
      printedUnit: "%",
      status: "watch",
    }),
    stored({
      markerKey: "hba1c",
      rawName: "HbA1c",
      value: 48,
      unit: "mmol/mol",
      printedValue: 48,
      printedUnit: "mmol/mol",
    }),
    stored({
      markerKey: "egfr",
      rawName: "eGFR (CKD-EPI 2009)",
      value: 92,
      unit: "mL/min/1.73m²",
      printedValue: 92,
      printedUnit: "mL/min/1.73m2",
      status: "optimal",
    }),
  );

  const detail = (await (await call("GET", `/reports/${body.id}`)).json()) as {
    header: { dateAmbiguous: boolean };
    categories: { markers: { markerKey: string }[] }[];
  };
  const rows = detail.categories.flatMap((c) => c.markers);

  expect(detail.header.dateAmbiguous).toBe(true);
  expect(rows.filter((row) => row.markerKey === "hba1c")).toEqual([
    expect.objectContaining({ value: 6.5, unit: "%", printed: null }),
  ]);
  expect(rows).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        markerKey: "creatinine",
        value: 1,
        unit: "mg/dL",
        printed: { value: 88.4, unit: "umol/L" },
        equation: null,
      }),
      expect.objectContaining({ markerKey: "egfr", printed: null, equation: "CKD-EPI 2009" }),
    ]),
  );
});

test("a marker page returns its profile id, the row, its South Asian watch band and source, history, copy, follow-ups and neighbours", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "done";
  const ldl = { markerKey: "ldl_cholesterol", unit: "mg/dL", calibratedHigh: 99 };
  store.markerRows.push(
    stored({ markerKey: "glucose_fasting", value: 90, unit: "mg/dL", status: "optimal" }),
    stored({ ...ldl, value: 140, status: "risk" }),
    stored({ markerKey: "tsh", value: 2, unit: "uIU/mL", status: "optimal" }),
  );
  store.followUpRows.push(
    {
      kind: "retest",
      markerKey: "ldl_cholesterol",
      title: "Retest LDL",
      why: "",
      nextAction: "",
      rank: 1,
    },
    { kind: "retest", markerKey: "tsh", title: "Retest TSH", why: "", nextAction: "", rank: 2 },
  );
  const earlier = "6f9c1d2e-0b7a-4c55-8f3e-1a2b3c4d5e6f";
  const createdAt = new Date("2026-01-01T00:00:00Z");
  store.historyRows.push(
    {
      reportId: earlier,
      collectedAt: "2025-06-01",
      createdAt,
      value: 3.1,
      unit: "mmol/L",
      status: null,
    },
    {
      reportId: earlier,
      collectedAt: "2025-06-01",
      createdAt,
      value: 120,
      unit: "mg/dL",
      status: "watch",
    },
    {
      reportId: body.id,
      collectedAt: "2026-03-01",
      createdAt,
      value: 140,
      unit: "mg/dL",
      status: "risk",
    },
  );

  const res = await call("GET", `/reports/${body.id}/markers/ldl_cholesterol`);

  expect(await res.json()).toMatchObject({
    profile: { id: aliceProfile, ancestry: "south_asian", sex: "male" },
    marker: {
      markerKey: "ldl_cholesterol",
      value: 140,
      status: "risk",
      deviation: expect.any(Number),
    },
    watchRange: { low: null, high: 129 },
    calibratedSource: { id: "lai2023" },
    history: [
      { reportId: earlier, value: 120, status: "watch" },
      { reportId: body.id, value: 140, status: "risk" },
    ],
    knowledge: { whatItIs: expect.stringMatching(/LDL/) },
    southAsianNote: expect.stringMatching(/Lipid Association of India/),
    sources: expect.arrayContaining([expect.objectContaining({ id: "lai2023" })]),
    followUps: [{ title: "Retest LDL" }],
    previous: { markerKey: "glucose_fasting" },
    next: { markerKey: "tsh" },
  });
});

test("on a date with two reports, the marker page history keeps the point of the open report", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "done";
  store.markerRows.push(stored({ markerKey: "tsh", value: 2, unit: "uIU/mL", status: "optimal" }));
  const createdAt = new Date("2026-01-01T00:00:00Z");
  const sameDay = "6f9c1d2e-0b7a-4c55-8f3e-1a2b3c4d5e6f";
  store.historyRows.push(
    {
      reportId: body.id,
      collectedAt: "2026-03-01",
      createdAt,
      value: 2,
      unit: "uIU/mL",
      status: "optimal",
    },
    {
      reportId: sameDay,
      collectedAt: "2026-03-01",
      createdAt,
      value: 2.4,
      unit: "uIU/mL",
      status: "optimal",
    },
  );

  const res = await call("GET", `/reports/${body.id}/markers/tsh`);

  expect(await res.json()).toMatchObject({ history: [{ reportId: body.id, value: 2 }] });
});

test("a marker that is not in the report, or a report of another user, returns 404", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "done";
  store.markerRows.push(stored({ markerKey: "tsh", value: 2, unit: "uIU/mL", status: "optimal" }));
  expect((await call("GET", `/reports/${body.id}/markers/ldl_cholesterol`)).status).toBe(404);
  expect((await call("GET", `/reports/${body.id}/markers/tsh`, "bob")).status).toBe(404);
  expect((await call("GET", `/reports/${body.id}/markers/TSH`)).status).toBe(400);
});

test("a retry at the daily read limit returns 429 and leaves the report failed", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "failed";
  store.credits.set("alice", { balance: 1, readsToday: 10 });

  const res = await call("POST", `/reports/${body.id}/retry`);
  expect(res.status).toBe(429);
  expect(report?.status).toBe("failed");
  expect(store.jobs).toEqual([]);
});

test("retrying a failed report queues it again, and any other status returns 409", async () => {
  const { body } = await create([pdf]);
  expect((await call("POST", `/reports/${body.id}/retry`)).status).toBe(409);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "failed";
  expect((await call("POST", `/reports/${body.id}/retry`, "bob")).status).toBe(404);
  const res = await call("POST", `/reports/${body.id}/retry`);
  expect(await res.json()).toMatchObject({ id: body.id, status: "queued" });
  expect(store.jobs).toEqual([body.id]);
});

test("a user with no free credit gets 402, and drafts in flight hold their credit", async () => {
  store.credits.set("alice", { balance: 2, readsToday: 0 });
  expect((await create([pdf])).res.status).toBe(201);
  expect((await create([pdf])).res.status).toBe(201);
  const { res, body } = await create([pdf]);
  expect(res.status).toBe(402);
  expect(body).toMatchObject({ status: 402, title: "You have no report credits left." });
  expect(store.reports).toHaveLength(2);
});

test("the sixth read in one day returns 429", async () => {
  store.credits.set("alice", { balance: 50, readsToday: 4 });
  expect((await create([pdf])).res.status).toBe(201);
  expect((await create([pdf])).res.status).toBe(429);
});

test("a user with no health data consent gets a 403 that names it, and no draft is stored", async () => {
  consentVersions.delete("alice");
  const { res, body } = await create([pdf]);
  expect(res.status).toBe(403);
  expect(body).toMatchObject({ status: 403, missingConsent: "health_data" });
  expect(store.reports).toEqual([]);
});

test("a health data consent for an older policy version gets the same 403", async () => {
  consentVersions.set("alice", "2026-10-13");
  const { res, body } = await create([pdf]);
  expect(res.status).toBe(403);
  expect(body).toMatchObject({ missingConsent: "health_data" });
});

test("confirming an upload after the health data consent lapsed returns 403 and queues nothing", async () => {
  const { body } = await create([pdf]);
  uploadAll(body.uploadUrls, [pdf.size]);
  consentVersions.set("alice", "2026-10-13");
  const res = await call("POST", `/reports/${body.id}/uploaded`);
  expect(res.status).toBe(403);
  expect(await res.json()).toMatchObject({ missingConsent: "health_data" });
  expect(store.jobs).toEqual([]);
});

test("retrying a failed report without the health data consent returns 403 and queues nothing", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "failed";
  consentVersions.delete("alice");
  const res = await call("POST", `/reports/${body.id}/retry`);
  expect(res.status).toBe(403);
  expect(await res.json()).toMatchObject({ missingConsent: "health_data" });
  expect(store.jobs).toEqual([]);
});

test("with CLAUDE_HARD_STOP every new report returns 503", async () => {
  env.CLAUDE_HARD_STOP = true;
  expect((await create([pdf])).res.status).toBe(503);
  expect(store.reports).toEqual([]);
});

async function doneReport(translations?: object) {
  const { body } = await create([pdf]);
  const report = store.reports.find((r) => r.id === body.id);
  if (report) report.status = "done";
  store.markerRows.push(
    stored({
      markerKey: "tsh",
      rawName: "TSH",
      value: 12,
      unit: "µIU/mL",
      status: "risk",
      calibratedLow: 0.45,
      calibratedHigh: 4.12,
    }),
  );
  store.followUpRows.push({
    kind: "retest",
    markerKey: "tsh",
    title: "Retest Thyroid stimulating hormone in 8 to 12 weeks",
    why: "Your Thyroid stimulating hormone is well outside your calibrated range.",
    nextAction: "Book a retest in 8 to 12 weeks.",
    rank: 1,
  });
  store.findingRows.push({
    kind: "risk",
    severity: "risk",
    title: "TSH 12 has risk status",
    body: "TSH is 12 µIU/mL, above the optimal range.",
    citedKeys: ["tsh"],
    citedStudyIds: [],
  });
  store.insights.current = {
    patterns: [],
    doctorQuestions: ["My TSH is 12. What could explain it?"],
    narrative: {
      sections: [
        {
          heading: "The headline",
          sentences: [{ text: "TSH is the one to move first.", markerKeys: ["tsh"] }],
        },
      ],
    },
    translations,
  };
  return body.id;
}

const hindiText = {
  "TSH is the one to move first.": "सबसे पहले TSH पर काम करें।",
  "TSH 12 has risk status": "TSH 12 जोखिम स्थिति में है",
  "TSH is 12 µIU/mL, above the optimal range.": "TSH 12 µIU/mL है, सबसे अच्छी रेंज से ऊपर।",
  "My TSH is 12. What could explain it?": "मेरा TSH 12 है। इसकी क्या वजह हो सकती है?",
};

type Detail = {
  categories: { label: string; markers: { name: string; description: string }[] }[];
  followUps: { title: string }[];
  narrative: { sections: { sentences: { text: string; markerKeys: string[] }[] }[] };
  findings: { title: string; body: string }[];
  doctorQuestions: string[];
  translation?: string;
  knowledge: { whatItIs: string };
};

async function readJson(path: string, language?: string) {
  return (await (await read(path, language)).json()) as Detail;
}

function read(path: string, language?: string) {
  return app.request(path, {
    headers: { "x-user": "alice", ...(language ? { "Accept-Language": language } : {}) },
  });
}

test("the English report is the same byte for byte with no language, with English, and with a Hindi translation stored", async () => {
  const id = await doneReport();
  const plain = await (await read(`/reports/${id}`)).text();
  expect(await (await read(`/reports/${id}`, "en")).text()).toBe(plain);
  expect(await (await read(`/reports/${id}`, "en-IN,en;q=0.9")).text()).toBe(plain);
  store.insights.current = {
    ...store.insights.current,
    translations: { hi: { status: "done", text: hindiText } },
  };
  expect(await (await read(`/reports/${id}`)).text()).toBe(plain);
  expect(plain).not.toContain("translation");
  expect(plain).not.toMatch(/\p{Script=Devanagari}/u);
});

test("a Hindi report shows catalog copy, follow-ups and the stored translation in Hindi, with names as printed", async () => {
  const id = await doneReport({ hi: { status: "done", text: hindiText } });
  const detail = await readJson(`/reports/${id}`, "hi");
  const marker = detail.categories[0]?.markers[0];
  expect(detail.categories[0]?.label).toBe("थायरॉइड");
  expect(marker?.name).toBe("Thyroid stimulating hormone");
  expect(marker?.description).toMatch(/\p{Script=Devanagari}/u);
  expect(detail.followUps[0]?.title).toBe(
    "8 से 12 हफ़्ते में Thyroid stimulating hormone का दोबारा टेस्ट करें",
  );
  expect(detail.narrative.sections[0]?.sentences[0]).toEqual({
    text: "सबसे पहले TSH पर काम करें।",
    markerKeys: ["tsh"],
  });
  expect(detail.findings[0]).toMatchObject({
    title: "TSH 12 जोखिम स्थिति में है",
    body: "TSH 12 µIU/mL है, सबसे अच्छी रेंज से ऊपर।",
  });
  expect(detail.doctorQuestions).toEqual(["मेरा TSH 12 है। इसकी क्या वजह हो सकती है?"]);
  expect(detail.translation).toBe("done");

  const page = await readJson(`/reports/${id}/markers/tsh`, "hi");
  expect(page.knowledge.whatItIs).toContain("TSH");
  expect(page.knowledge.whatItIs).toMatch(/\p{Script=Devanagari}/u);
});

test("a Hindi report with no translation keeps the Claude text in English and says it is missing", async () => {
  const id = await doneReport();
  const detail = await readJson(`/reports/${id}`, "hi");
  expect(detail.translation).toBe("missing");
  expect(detail.narrative.sections[0]?.sentences[0]?.text).toBe("TSH is the one to move first.");
  expect(detail.findings[0]?.title).toBe("TSH 12 has risk status");
});

const hindiResponse = {
  content: [
    {
      type: "tool_use",
      id: "toolu_1",
      name: "write_hindi",
      input: {
        items: Object.values(hindiText).map((text, i) => ({ n: i + 1, text })),
      },
    },
  ],
  stop_reason: "tool_use",
  usage: { input_tokens: 900, output_tokens: 400 },
};

test("a queued Hindi request returns 404 without calling Claude if the report was deleted", async () => {
  const id = await doneReport();
  const [, response] = await Promise.all([
    runPaidCall("alice", async () => {
      await setImmediate();
      store.reports.pop();
      store.insights.current = undefined;
    }),
    call("POST", `/reports/${id}/translation`),
  ]);

  expect(response.status).toBe(404);
  expect(edge.create).not.toHaveBeenCalled();
});

test("a queued Hindi request returns 409 without calling Claude if the report is no longer done", async () => {
  const id = await doneReport();
  const [, response] = await Promise.all([
    runPaidCall("alice", async () => {
      await setImmediate();
      store.reports[0]!.status = "processing";
    }),
    call("POST", `/reports/${id}/translation`),
  ]);

  expect(response.status).toBe(409);
  expect(edge.create).not.toHaveBeenCalled();
});

test("a queued Hindi request sends only the current names, narrative, findings and questions", async () => {
  const id = await doneReport();
  const insights = store.insights.current;
  const finding = store.findingRows[0]!;
  const marker = store.markerRows[0]!;
  store.insights.current = {
    doctorQuestions: ["When should I check Ferritin?"],
    narrative: { sections: [{ sentences: [{ text: "Ferritin is low." }] }] },
  };
  store.findingRows[0] = { ...finding, title: "Low Ferritin", body: "Check Ferritin again." };
  store.markerRows[0] = stored({ markerKey: "ferritin" });
  edge.create.mockResolvedValue(hindiResponse);

  const [, response] = await Promise.all([
    runPaidCall("alice", async () => {
      await setImmediate();
      store.insights.current = insights;
      store.findingRows[0] = finding;
      store.markerRows[0] = marker;
    }),
    call("POST", `/reports/${id}/translation`),
  ]);

  const [names, sentences] = edge.create.mock.calls[0]![0].messages[0].content;
  expect(names.text).toContain("TSH");
  expect(names.text).not.toContain("Ferritin");
  expect(sentences.text).not.toContain("Ferritin");
  for (const text of Object.keys(hindiText)) expect(sentences.text).toContain(text);
  expect(await response.json()).toEqual({ status: "done" });
  expect(edge.create).toHaveBeenCalledTimes(1);
  expect(store.insights.current).toMatchObject({ translations: { hi: { text: hindiText } } });
});

test("parallel Hindi requests for one report call Claude once", async () => {
  const id = await doneReport();
  edge.create.mockResolvedValue(hindiResponse);
  const responses = await Promise.all([
    call("POST", `/reports/${id}/translation`),
    call("POST", `/reports/${id}/translation`),
  ]);

  for (const response of responses) expect(await response.json()).toEqual({ status: "done" });
  expect(edge.create).toHaveBeenCalledTimes(1);
});

test("translating a report calls Claude once, stores the Hindi text and its tokens, and a second call reuses it", async () => {
  const id = await doneReport();
  edge.create.mockResolvedValueOnce(hindiResponse);

  const first = await call("POST", `/reports/${id}/translation`);
  expect(await first.json()).toEqual({ status: "done" });
  const second = await call("POST", `/reports/${id}/translation`);
  expect(await second.json()).toEqual({ status: "done" });
  expect(edge.create).toHaveBeenCalledTimes(1);
  expect(edge.insertLostUsage).toHaveBeenCalledOnce();
  expect(edge.insertLostUsage).toHaveBeenCalledWith(
    "alice",
    expect.objectContaining({ inputTokens: 900, outputTokens: 400 }),
    id,
  );
  expect(store.insights.usage).toMatchObject({ inputTokens: 900, outputTokens: 400 });

  const detail = await readJson(`/reports/${id}`, "hi");
  expect(detail.findings[0]?.title).toBe("TSH 12 जोखिम स्थिति में है");
});

test("translating an unfinished report returns 409", async () => {
  const { body } = await create([pdf]);
  expect((await call("POST", `/reports/${body.id}/translation`)).status).toBe(409);
});

test.each([
  ["eGFR (CKD-EPI 2021)", "CKD-EPI 2021"],
  ["eGFR CKD EPI 2009", "CKD-EPI 2009"],
  ["eGFR (CKD-EPI)", "CKD-EPI"],
  ["eGFR by MDRD", "MDRD"],
  ["Creatinine clearance (Cockcroft-Gault)", "Cockcroft-Gault"],
  ["eGFR", null],
])("the printed name %j names the eGFR equation %j", (rawName, equation) => {
  expect(egfrEquation(rawName)).toBe(equation);
});

test("report detail and list translate a stored failure only for Hindi reads", async () => {
  const { body } = await create([pdf]);
  const report = store.reports.find((row) => row.id === body.id);
  if (!report) throw new Error("Missing report");
  report.status = "failed";
  report.error = "We could not read this report. Try again in a few minutes.";
  const error = "हम यह रिपोर्ट पढ़ नहीं सके। कुछ मिनट बाद फिर से कोशिश करें।";
  const path = `/reports/${body.id}`;
  expect(await (await read(path, "hi")).json()).toMatchObject({ error });
  const page = await read(`/reports?profileId=${aliceProfile}`, "hi");
  expect(await page.json()).toMatchObject({ items: [{ error }] });
  const uploaded = await app.request(`${path}/uploaded`, {
    method: "POST",
    headers: { "Accept-Language": "hi" },
  });
  expect(await uploaded.json()).toMatchObject({ error });
  expect(await (await read(path)).json()).toMatchObject({ error: report.error });
});
