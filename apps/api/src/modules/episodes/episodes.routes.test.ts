import { Hono } from "hono";
import { beforeEach, describe, expect, onTestFinished, test, vi } from "vitest";
import { env } from "../../config/env.js";
import { log } from "../../middleware/logger.js";
import { handleError } from "../../common/problem.js";
import type { AuthEnv } from "../../middleware/auth.js";
import { yearReviewRoutes } from "../year-review/index.js";
import { episodesRoutes, profileEpisodesRoutes, reportEpisodeRoutes } from "./episodes.routes.js";

const ids = vi.hoisted(() => ({
  profile: "5f0c6a8e-6c1a-4a39-9c43-2c1f7c3e2a10",
  otherProfile: "6a1d7b9f-7d2b-4b4a-8d54-3d2a8d4f3b21",
  bobProfile: "7b2e8c0a-8e3c-4c5b-9e65-4e3b9e5a4c32",
  yearly: "e1000000-0000-4000-8000-000000000000",
  reports: [1, 2, 3, 4, 5].map((n) => `e1000000-0000-4000-8000-00000000000${n}`),
  sibling: "e1000000-0000-4000-8000-000000000009",
  bob: "e1000000-0000-4000-8000-000000000010",
  queued: "e1000000-0000-4000-8000-000000000011",
}));

const store = vi.hoisted(() => {
  type Report = {
    id: string;
    owner: string;
    profileId: string;
    status: string;
    date: string;
    episodeId: string | null;
    markerCount?: number;
  };
  type Episode = {
    id: string;
    profileId: string;
    name: string;
    startedOn: string;
    endedOn: string | null;
    note: string | null;
    summary: { hash: string; sentences: string[] | null } | null;
  };
  type Marker = { markerKey: string; value: number; unit: string; status: string };
  const reports: Report[] = [];
  const episodes: Episode[] = [];
  const markers = new Map<string, Marker[]>();
  const dismissed = new Map<string, string>();
  const owners: Record<string, string> = {};
  const create = vi.fn();
  const ownerOf = (profileId: string) => owners[profileId];
  return {
    reports,
    episodes,
    markers,
    dismissed,
    owners,
    create,
    jobs: [] as { outputTokens: number }[],
    profilesRepo: {
      findProfileById: async (owner: string, id: string) =>
        ownerOf(id) === owner ? { id, isSelf: true } : undefined,
    },
    findingsRepo: {
      findVisit: async (reportId: string) => {
        const report = reports.find(({ id }) => id === reportId)!;
        return {
          profileId: report.profileId,
          patterns: [],
          visit: {
            date: report.date,
            labName: "Made-up Diagnostics",
            markers: (markers.get(reportId) ?? []).map((row) => ({
              ...row,
              valueText: null,
              calibratedLow: 0.5,
              calibratedHigh: 2.5,
            })),
            studies: [],
          },
        };
      },
    },
    repo: {
      listEpisodes: async (profileId: string) =>
        episodes
          .filter((episode) => episode.profileId === profileId)
          .map(({ id, name, startedOn, endedOn, note }) => ({
            id,
            name,
            startedOn,
            endedOn,
            note,
            reportIds: reports.filter((r) => r.episodeId === id).map((r) => r.id),
          })),
      listFreeReports: async (profileId: string) =>
        reports
          .filter((r) => r.profileId === profileId && r.status === "done" && !r.episodeId)
          .map(({ id, date }) => ({ id, date })),
      findDismissedOn: async (profileId: string) => dismissed.get(profileId) ?? null,
      saveDismissedOn: async (profileId: string, date: string) => {
        dismissed.set(profileId, date);
      },
      listOwnedReports: async (owner: string, wanted: string[]) =>
        reports.filter((r) => wanted.includes(r.id) && r.owner === owner),
      insertEpisode: async (
        row: Pick<Episode, "profileId" | "name" | "note" | "startedOn">,
        reportIds: string[],
      ) => {
        const id = `f0000000-0000-4000-8000-00000000000${episodes.length + 1}`;
        episodes.push({ ...row, id, endedOn: null, summary: null });
        for (const report of reports.filter((r) => reportIds.includes(r.id))) {
          report.episodeId = id;
        }
        return { id };
      },
      findOwnedEpisode: async (owner: string, id: string) => {
        const episode = episodes.find((row) => row.id === id);
        return episode && ownerOf(episode.profileId) === owner ? { ...episode } : undefined;
      },
      updateEpisode: async (id: string, patch: Partial<Episode>) => {
        const episode = episodes.find((row) => row.id === id)!;
        for (const [key, value] of Object.entries(patch)) {
          if (value !== undefined) Object.assign(episode, { [key]: value });
        }
      },
      deleteEpisode: async (_owner: string, id: string) => {
        episodes.splice(
          episodes.findIndex((row) => row.id === id),
          1,
        );
        for (const report of reports.filter((r) => r.episodeId === id)) report.episodeId = null;
      },
      listEpisodeReports: async (episodeId: string) =>
        reports
          .filter((r) => r.episodeId === episodeId && r.status === "done")
          .toSorted((a, b) => a.date.localeCompare(b.date))
          .map(({ id, markerCount }) => ({ id, markerCount: markerCount ?? 0 })),
      setReportEpisode: async (
        _owner: string,
        reportId: string,
        episode: { id: string; date: string } | null,
        leftEpisode: (previousId: string | null | undefined) => previousId is string,
      ) => {
        const report = reports.find((r) => r.id === reportId)!;
        const left = episodes.find((row) => row.id === report.episodeId);
        report.episodeId = episode?.id ?? null;
        const oldest = (id: string) =>
          reports
            .filter((r) => r.episodeId === id)
            .map((r) => r.date)
            .sort()[0];
        if (leftEpisode(left?.id) && left) left.startedOn = oldest(left.id) ?? left.startedOn;
        const target = episodes.find((row) => row.id === episode?.id);
        if (target && episode && episode.date < target.startedOn) target.startedOn = episode.date;
      },
      saveSummary: async (id: string, summary: Episode["summary"]) => {
        episodes.find((row) => row.id === id)!.summary = summary;
      },
    },
  };
});

vi.mock("../profiles/profiles.repo.js", () => store.profilesRepo);
vi.mock("../findings/findings.repo.js", () => store.findingsRepo);
vi.mock("../spend/spend.repo.js", () => ({
  insertLostUsage: async (_: string, tokens: { outputTokens: number }) => {
    store.jobs.push(tokens);
  },
  listJobsThisMonth: async () => [...store.jobs],
  listQuestionsThisMonth: async () => [],
}));
vi.mock("../trends/trends.repo.js", () => ({
  listDoneReports: async (owner: string, profileId: string) =>
    store.reports
      .filter((r) => r.owner === owner && r.profileId === profileId && r.status === "done")
      .map(({ id, date }) => ({ id, collectedAt: date, score: null, labNames: [] })),
  listMarkerRows: async () => [],
}));
vi.mock("../links/links.repo.js", () => ({ listProfileLinks: async () => [] }));
vi.mock("../year-review/year-review.repo.js", () => ({
  findIntro: async () => null,
  saveIntro: async () => {},
}));
vi.mock("./episodes.repo.js", () => store.repo);
vi.mock("../../lib/anthropic.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../lib/anthropic.js")>()),
  anthropic: { messages: { create: store.create } },
}));

const app = new Hono<AuthEnv>()
  .use(async (c, next) => {
    c.set("userId", c.req.header("x-user") ?? "alice");
    await next();
  })
  .route("/profiles", profileEpisodesRoutes)
  .route("/profiles", yearReviewRoutes)
  .route("/episodes", episodesRoutes)
  .route("/reports", reportEpisodeRoutes)
  .onError(handleError);

type Body = {
  id: string;
  episodeId: string | null;
  episodes: object[];
  proposal: { to: string } | null;
  timeline: { date: string; markerCount: number }[];
  repeated: object[];
  summary: string[];
};

async function call(method: string, path: string, body?: unknown, user = "alice") {
  const res = await app.request(path, {
    method,
    headers: { "content-type": "application/json", "x-user": user },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (res.status === 204 ? {} : await res.json()) as Body };
}

function summary(sentences: { text: string; citedKeys: string[] }[], name = "write_summary") {
  return {
    content: [{ type: "tool_use", id: "toolu_1", name, input: { sentences } }],
    stop_reason: "tool_use",
    usage: { input_tokens: 1200, output_tokens: 90 },
  };
}

const goodSummary = [
  { text: "This episode has five reports over six weeks.", citedKeys: [] },
  { text: "TSH moved from risk status to optimal status.", citedKeys: ["tsh"] },
];
const dates = ["2025-02-03", "2025-02-10", "2025-02-24", "2025-03-03", "2025-03-17"];
const tsh = [4.6, 3.9, 3.1, 2.8, 2.4];
const note = "Made-up private reason the doctor gave";

function report(id: string, date: string, extra: Partial<(typeof store.reports)[number]> = {}) {
  return {
    id,
    owner: "alice",
    profileId: ids.profile,
    status: "done",
    date,
    episodeId: null,
    ...extra,
  };
}

async function createWorkup() {
  const { body } = await call("POST", `/profiles/${ids.profile}/episodes`, {
    name: "Thyroid workup",
    note,
    reportIds: ids.reports,
  });
  return body.id as string;
}

beforeEach(() => {
  store.jobs.length = 0;
  store.reports.splice(0);
  store.episodes.splice(0);
  store.markers.clear();
  store.dismissed.clear();
  Object.assign(store.owners, {
    [ids.profile]: "alice",
    [ids.otherProfile]: "alice",
    [ids.bobProfile]: "bob",
  });
  store.create.mockReset();
  store.create.mockResolvedValue(summary(goodSummary));
  store.reports.push(
    report(ids.yearly, "2024-09-10"),
    ...ids.reports.map((id, index) => report(id, dates[index]!)),
    report(ids.sibling, "2025-03-01", { profileId: ids.otherProfile }),
    report(ids.bob, "2025-03-01", { owner: "bob", profileId: ids.bobProfile }),
    report(ids.queued, "2025-03-20", { status: "queued" }),
  );
  ids.reports.forEach((id, index) =>
    store.markers.set(id, [
      {
        markerKey: "tsh",
        value: tsh[index]!,
        unit: "µIU/mL",
        status: index < 2 ? "risk" : "watch",
      },
    ]),
  );
});

describe("proposal", () => {
  test("five done reports in six weeks give a proposal without the yearly report", async () => {
    const { status, body } = await call("GET", `/profiles/${ids.profile}/episodes`);
    expect(status).toBe(200);
    expect(body).toEqual({
      episodes: [],
      proposal: { reportIds: ids.reports, from: "2025-02-03", to: "2025-03-17" },
    });
  });

  test("a named proposal becomes an open episode that starts on its oldest report, and the proposal goes", async () => {
    const id = await createWorkup();
    const { body } = await call("GET", `/profiles/${ids.profile}/episodes`);
    expect(body.proposal).toBeNull();
    expect(body.episodes).toEqual([
      {
        id,
        name: "Thyroid workup",
        startedOn: "2025-02-03",
        endedOn: null,
        note,
        reportIds: ids.reports,
      },
    ]);
  });

  test("a dismissed proposal stays hidden until a later report joins the run", async () => {
    const dismissed = await call("POST", `/profiles/${ids.profile}/episodes/dismiss`);
    expect(dismissed.body.proposal).toBeNull();
    store.reports.push(report("e1000000-0000-4000-8000-000000000012", "2025-03-30"));
    const { body } = await call("GET", `/profiles/${ids.profile}/episodes`);
    expect(body.proposal?.to).toBe("2025-03-30");
  });
});

describe("ownership", () => {
  test("another user's profile, episode or report answers 404", async () => {
    const id = await createWorkup();
    expect((await call("GET", `/profiles/${ids.profile}/episodes`, undefined, "bob")).status).toBe(
      404,
    );
    expect((await call("GET", `/episodes/${id}`, undefined, "bob")).status).toBe(404);
    expect((await call("PATCH", `/episodes/${id}`, { name: "Mine" }, "bob")).status).toBe(404);
    expect((await call("DELETE", `/episodes/${id}`, undefined, "bob")).status).toBe(404);
    expect((await call("PUT", `/reports/${ids.bob}/episode`, { episodeId: id })).status).toBe(404);
    const steal = await call("POST", `/profiles/${ids.profile}/episodes`, {
      name: "Workup",
      reportIds: [ids.bob],
    });
    expect(steal.status).toBe(404);
  });

  test("a report of another person or an unread report cannot join an episode", async () => {
    const id = await createWorkup();
    const join = (reportId: string) =>
      call("PUT", `/reports/${reportId}/episode`, { episodeId: id });
    expect((await join(ids.sibling)).status).toBe(422);
    expect((await join(ids.queued)).status).toBe(422);
    expect(store.reports.find((r) => r.id === ids.sibling)?.episodeId).toBeNull();
  });
});

async function queueBehindIntro(id: string) {
  vi.useFakeTimers();
  const sentences = [{ text: "This review covers six reports.", citedKeys: [] }];
  const intro = summary(sentences, "write_intro");
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  store.create.mockReturnValueOnce(pending.then(() => intro));
  const review = call("POST", `/profiles/${ids.profile}/year-review/intro`);
  onTestFinished(async () => {
    vi.useRealTimers();
    release();
    await review;
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(store.create).toHaveBeenCalledTimes(1);
  const page = call("GET", `/episodes/${id}`);
  await vi.advanceTimersByTimeAsync(0);
  return { release, review, page };
}

describe("episode page", () => {
  test("two rejected summaries log both problems in order and return the engine summary", async ({
    onTestFinished,
  }) => {
    const warn = vi.spyOn(log, "warn").mockImplementation(() => {});
    onTestFinished(() => {
      warn.mockRestore();
    });
    store.create
      .mockResolvedValueOnce(summary([{ text: "Retest TSH in six weeks.", citedKeys: ["tsh"] }]))
      .mockResolvedValueOnce(summary([{ text: "TSH fell; it improved.", citedKeys: ["tsh"] }]));
    const id = await createWorkup();
    const { body } = await call("GET", `/episodes/${id}`);

    expect(store.create).toHaveBeenCalledTimes(2);
    const retry = store.create.mock.calls[1]![0].messages[0].content[1].text as string;
    expect(retry).toBe(
      "Write the summary for this episode with the write_summary tool.\n\n" +
        "We rejected your previous write_summary call:\n" +
        '- "Retest TSH in six weeks." It suggests a test.\n' +
        "Call it again and fix every problem.",
    );
    expect(body.summary).toEqual([
      "This episode has 5 reports over 42 days.",
      "1 marker has more than one value.",
      "1 of them is improving.",
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("Episode summary rejected twice", [
      { message: "It suggests a test.", index: 0 },
      { rule: "semicolon", message: "It has a semicolon.", index: 0 },
    ]);
  });

  test("the page shows the timeline, the repeated markers with a direction, and the summary", async () => {
    const id = await createWorkup();
    const { status, body } = await call("GET", `/episodes/${id}`);
    expect(status).toBe(200);
    expect(body.timeline.map((row) => row.date)).toEqual(dates);
    expect(body.repeated).toMatchObject([
      { markerKey: "tsh", direction: "improving", points: tsh.map((value) => ({ value })) },
    ]);
    expect(body.summary).toEqual(goodSummary.map(({ text }) => text));
  });

  test("the timeline gives each report the marker count of its title, not its number of marker rows", async () => {
    store.reports.find((r) => r.id === ids.reports[0])!.markerCount = 3;
    const id = await createWorkup();
    const { body } = await call("GET", `/episodes/${id}`);
    expect(body.timeline.map((row) => row.markerCount)).toEqual([3, 0, 0, 0, 0]);
  });

  test("the note and the episode name never reach the prompt", async () => {
    const id = await createWorkup();
    await call("GET", `/episodes/${id}`);
    const prompt = JSON.stringify(store.create.mock.calls);
    expect(store.create).toHaveBeenCalledTimes(1);
    expect(prompt).toContain("tsh | Thyroid stimulating hormone");
    expect(prompt).not.toContain(note);
    expect(prompt).not.toContain("Thyroid workup");
  });

  test("a summary saved during the wait is returned at timeout without another call", async () => {
    const id = await createWorkup();
    await call("GET", `/episodes/${id}`);
    const episode = store.episodes[0]!;
    const saved = episode.summary;
    expect(saved).not.toBeNull();
    episode.summary = null;
    store.create.mockClear();

    const { release, review, page } = await queueBehindIntro(id);
    episode.summary = saved;
    await vi.advanceTimersByTimeAsync(10_001);
    const { status, body } = await page;
    expect(status).toBe(200);
    expect(body.summary).toEqual(goodSummary.map(({ text }) => text));

    release();
    await review;
    await vi.advanceTimersByTimeAsync(0);
    expect(store.create).toHaveBeenCalledTimes(1);
  });

  test("a timeout returns an uncached engine summary of the current reports", async () => {
    const id = await createWorkup();
    const { release, review, page } = await queueBehindIntro(id);
    const removed = await call("PUT", `/reports/${ids.reports[2]}/episode`, { episodeId: null });
    expect(removed.status).toBe(200);
    store.episodes[0]!.summary = { hash: "old", sentences: ["Old."] };
    await vi.advanceTimersByTimeAsync(10_001);
    const { status, body } = await page;
    expect(status).toBe(200);
    expect(body.timeline.map((row) => row.date)).toEqual(dates.filter((_, index) => index !== 2));
    expect(body.summary).toEqual([
      "This episode has 4 reports over 42 days.",
      "1 marker has more than one value.",
      "1 of them is improving.",
    ]);

    release();
    await review;
    await vi.advanceTimersByTimeAsync(0);
    expect(store.create).toHaveBeenCalledTimes(1);
    const text = "This episode has four reports.";
    store.create.mockResolvedValueOnce(summary([{ text, citedKeys: [] }]));
    const reopened = await call("GET", `/episodes/${id}`);
    expect(reopened.body.summary).toEqual([text]);
    expect(store.create).toHaveBeenCalledTimes(2);
  });

  test("a report removed during the wait leaves the prompt and the episode page", async () => {
    const id = await createWorkup();
    const { release, page } = await queueBehindIntro(id);
    const removed = await call("PUT", `/reports/${ids.reports[0]}/episode`, { episodeId: null });
    expect(removed.status).toBe(200);
    const text = "This episode has four reports.";
    store.create.mockResolvedValueOnce(summary([{ text, citedKeys: [] }]));
    release();

    const { status, body } = await page;
    expect(status).toBe(200);
    expect(store.create).toHaveBeenCalledTimes(2);
    const facts = store.create.mock.calls[1]![0].messages[0].content[0].text as string;
    expect(facts).toContain("3.9");
    expect(facts).not.toContain("4.6");
    expect(body.summary).toEqual([text]);
    expect(body.timeline.map((row) => row.date)).toEqual(dates.slice(1));
    expect(body.repeated).toMatchObject([
      { markerKey: "tsh", points: tsh.slice(1).map((value) => ({ value })) },
    ]);
    await call("GET", `/episodes/${id}`);
    expect(store.create).toHaveBeenCalledTimes(2);
  });

  test("an episode emptied during the wait needs no Claude call", async () => {
    const id = await createWorkup();
    const { release, page } = await queueBehindIntro(id);
    for (const reportId of ids.reports) {
      await call("PUT", `/reports/${reportId}/episode`, { episodeId: null });
    }
    release();
    const { body } = await page;
    expect(body.timeline).toEqual([]);
    expect(body.summary).toEqual(["This episode has no reports yet."]);
    expect(store.create).toHaveBeenCalledTimes(1);
  });

  test("an episode deleted during the wait returns 404", async () => {
    const id = await createWorkup();
    const { release, page } = await queueBehindIntro(id);
    await call("DELETE", `/episodes/${id}`);
    release();
    expect((await page).status).toBe(404);
    expect(store.create).toHaveBeenCalledTimes(1);
  });

  test("a year review and an episode share one paid call near the monthly cap", async () => {
    const id = await createWorkup();
    store.jobs.push({ outputTokens: env.CLAUDE_MONTHLY_CAP_CENTS * 1000 - 1 });
    const { release, review, page } = await queueBehindIntro(id);
    release();

    expect((await review).status).toBe(200);
    const { status, body } = await page;
    expect(status).toBe(200);
    expect(body.summary[0]).toBe("This episode has 5 reports over 42 days.");
    expect(store.create).toHaveBeenCalledTimes(1);
  });

  test("parallel opens of one episode get the same summary with one Claude call", async () => {
    const id = await createWorkup();
    const responses = await Promise.all([
      call("GET", `/episodes/${id}`),
      call("GET", `/episodes/${id}`),
    ]);

    expect(store.create).toHaveBeenCalledTimes(1);
    for (const { status, body } of responses) {
      expect(status).toBe(200);
      expect(body.summary).toEqual(goodSummary.map(({ text }) => text));
    }
  });

  test("parallel episode opens for one account call Claude once near the monthly cap", async () => {
    const id = await createWorkup();
    const reports = store.reports.filter((row) => row.episodeId === id);
    for (const prefix of ["8", "9"]) {
      const episodeId = `${prefix}2000000-0000-4000-8000-000000000001`;
      store.episodes.push({ ...store.episodes[0]!, id: episodeId });
      for (const row of reports) {
        const reportId = prefix + row.id.slice(1);
        store.reports.push({ ...row, id: reportId, episodeId });
        store.markers.set(reportId, store.markers.get(row.id)!);
      }
    }
    store.jobs.push({ outputTokens: env.CLAUDE_MONTHLY_CAP_CENTS * 1000 - 1 });

    const responses = await Promise.all(
      store.episodes.map((episode) => call("GET", `/episodes/${episode.id}`)),
    );

    expect(store.create).toHaveBeenCalledTimes(1);
    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200]);
    const fallback = "This episode has 5 reports over 42 days.";
    expect(responses.filter(({ body }) => body.summary[0] === fallback)).toHaveLength(2);
  });

  test("a second open with the same facts uses the cached summary and makes no call", async () => {
    const id = await createWorkup();
    await call("GET", `/episodes/${id}`);
    await call("PATCH", `/episodes/${id}`, { note: "Another made-up reason" });
    const { body } = await call("GET", `/episodes/${id}`);
    expect(store.create).toHaveBeenCalledTimes(1);
    expect(body.summary).toEqual(goodSummary.map(({ text }) => text));
  });

  test("a summary that suggests a test twice falls back to the engine text", async () => {
    store.create.mockResolvedValue(
      summary([{ text: "Retest TSH in six weeks.", citedKeys: ["tsh"] }]),
    );
    const id = await createWorkup();
    const { body } = await call("GET", `/episodes/${id}`);
    expect(store.create).toHaveBeenCalledTimes(2);
    expect(body.summary).toEqual([
      "This episode has 5 reports over 42 days.",
      "1 marker has more than one value.",
      "1 of them is improving.",
    ]);
  });
});

describe("changes", () => {
  test("an episode ends, opens again, and rejects an end date before its start", async () => {
    const id = await createWorkup();
    expect((await call("PATCH", `/episodes/${id}`, { endedOn: "2025-03-17" })).status).toBe(200);
    expect(store.episodes[0]?.endedOn).toBe("2025-03-17");
    expect((await call("PATCH", `/episodes/${id}`, { endedOn: "2025-01-01" })).status).toBe(422);
    await call("PATCH", `/episodes/${id}`, { endedOn: null });
    expect(store.episodes[0]?.endedOn).toBeNull();
  });

  test("a note over 200 characters is rejected", async () => {
    const res = await call("POST", `/profiles/${ids.profile}/episodes`, {
      name: "Workup",
      note: "a".repeat(201),
      reportIds: ids.reports,
    });
    expect(res.status).toBe(400);
  });

  test("a report leaves its episode and joins it again, and an older report moves the start back until it leaves", async () => {
    const id = await createWorkup();
    const path = `/reports/${ids.reports[0]}/episode`;
    expect((await call("PUT", path, { episodeId: null })).body).toEqual({ episodeId: null });
    expect(store.reports.find((r) => r.id === ids.reports[0])?.episodeId).toBeNull();
    await call("PUT", path, { episodeId: id });
    await call("PUT", `/reports/${ids.yearly}/episode`, { episodeId: id });
    expect(store.episodes[0]?.startedOn).toBe("2024-09-10");
    await call("PUT", `/reports/${ids.yearly}/episode`, { episodeId: null });
    expect(store.episodes[0]?.startedOn).toBe("2025-02-03");
  });

  test("assigning a report to its current episode preserves an earlier start date", async () => {
    const id = await createWorkup();
    store.episodes[0]!.startedOn = "2025-01-01";
    const result = await call("PUT", `/reports/${ids.reports[0]}/episode`, { episodeId: id });
    expect(result.body).toEqual({ episodeId: id });
    expect(store.episodes[0]?.startedOn).toBe("2025-01-01");
  });

  test("a deleted episode frees its reports", async () => {
    const id = await createWorkup();
    expect((await call("DELETE", `/episodes/${id}`)).status).toBe(204);
    expect(store.reports.every((r) => r.episodeId === null)).toBe(true);
    expect((await call("GET", `/episodes/${id}`)).status).toBe(404);
  });
});
