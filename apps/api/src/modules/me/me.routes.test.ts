import { policyVersion } from "@mediwise/shared";
import { Hono } from "hono";
import { createHash } from "node:crypto";
import { beforeEach, expect, test, vi } from "vitest";
import { handleError } from "../../common/problem.js";
import { env } from "../../config/env.js";
import type { AuthEnv } from "../../middleware/auth.js";
import type { exportByOwner } from "./me.repo.js";
import { meRoutes } from "./me.routes.js";

type Download = Awaited<ReturnType<typeof exportByOwner>>["data"];

const store = vi.hoisted(() => {
  const state = {
    queued: [] as string[],
    names: new Map<string, string>(),
    paths: new Map<string, string[]>(),
    removeCalls: [] as string[][],
    deletedUsers: [] as string[],
    deletionLog: [] as { userIdHash: string; files: number }[],
    credits: 3,
    freeCredits: 3,
    packs: 0,
    charged: 2,
  };
  return {
    state,
    profilesRepo: {
      insertSelfProfileIfMissing: async (owner: string, name: string) => {
        if (!state.names.has(owner)) state.names.set(owner, name);
      },
    },
    repo: {
      findSelfName: async (owner: string) => state.names.get(owner),
      updateSelfName: async (owner: string, name: string) => {
        state.names.set(owner, name);
        return name;
      },
      deleteAllByOwner: async (owner: string, log: { userIdHash: string }) => {
        const paths = state.paths.get(owner) ?? [];
        state.queued.push(...paths);
        state.deletionLog.push({ ...log, files: paths.length });
        state.names.delete(owner);
        state.paths.delete(owner);
      },
      exportByOwner: async (owner: string, withFiles = false) => ({
        data: {
          profiles: [{ name: state.names.get(owner) }],
          episodes: [],
          reports: [],
          markers: [],
          reportFiles: [],
          studies: [],
          studyMeasurements: [],
          findings: [],
          reportLinks: [],
          followUps: [],
          questions: [],
          consents: [],
          shares: [],
          shareOpens: [],
          credits: [],
          payments: [],
        } satisfies Record<keyof Download, unknown[]>,
        files: (withFiles ? (state.paths.get(owner) ?? []) : []).map((path, index) => ({
          reportId: "r1",
          path,
          name: index === 0 ? null : `page ${index}.jpg`,
        })),
      }),
    },
    storage: {
      remove: async (paths: string[]) => {
        state.removeCalls.push(paths);
      },
      createSignedDownloadUrls: async (files: { path: string; name: string }[]) =>
        files.map((file) => ({ ...file, url: `https://signed.example/${file.path}` })),
    },
    supabase: {
      auth: {
        admin: {
          deleteUser: async (id: string): Promise<{ error: Error | null }> => {
            state.deletedUsers.push(id);
            return { error: null };
          },
        },
      },
    },
  };
});

type ConsentRow = {
  userId: string;
  kind: string;
  policyVersion: string;
  acceptedAt: Date;
  withdrawnAt: Date | null;
  userAgentHash: string | null;
};
const consents = vi.hoisted(() => [] as ConsentRow[]);

vi.mock("../storage-deletions/storage-deletions.repo.js", () => ({
  listRemovablePaths: async (after?: string) =>
    store.state.queued.slice(after ? store.state.queued.indexOf(after) + 1 : 0).slice(0, 1000),
  finishDeletions: async () => {},
}));
vi.mock("./me.repo.js", () => store.repo);
vi.mock("../consents/consents.repo.js", () => ({
  listConsentsByUser: async (userId: string) =>
    consents
      .filter((row) => row.userId === userId)
      .map(({ kind, policyVersion, acceptedAt, withdrawnAt }) => ({
        kind,
        policyVersion,
        acceptedAt,
        withdrawnAt,
      })),
  insertConsents: async (
    userId: string,
    kinds: string[],
    policyVersion: string,
    userAgentHash: string | null,
  ) => {
    for (const kind of kinds) {
      consents.push({
        userId,
        kind,
        policyVersion,
        acceptedAt: new Date(),
        withdrawnAt: null,
        userAgentHash,
      });
    }
  },
}));
vi.mock("../credits/credits.repo.js", () => ({
  findBalance: async () => store.state.credits,
  findQuestionCounts: async () => ({
    reads: 1,
    packs: store.state.packs,
    charged: store.state.charged,
  }),
  findCreditUsage: async () => ({
    balance: store.state.credits,
    readsToday: 0,
    waiting: store.state.credits - store.state.freeCredits,
  }),
  debitQuestionPack: async (
    _userId: string,
    _note: string,
    canDebit: (usage: { balance: number; waiting: number }) => boolean,
  ) => {
    const usage = {
      balance: store.state.credits,
      waiting: store.state.credits - store.state.freeCredits,
    };
    if (!canDebit(usage)) return undefined;
    store.state.freeCredits -= 1;
    store.state.packs += 1;
    return --store.state.credits;
  },
}));
vi.mock("../profiles/profiles.repo.js", () => store.profilesRepo);
vi.mock("../../lib/storage.js", () => store.storage);
vi.mock("../../lib/supabase.js", () => ({ supabase: store.supabase }));

const app = new Hono<AuthEnv>()
  .use(async (c, next) => {
    c.set("userId", c.req.header("x-user") ?? "alice");
    c.set("email", `${c.var.userId}@example.com`);
    c.set("name", c.req.header("x-name"));
    await next();
  })
  .route("/me", meRoutes);
app.onError(handleError);

function call(method: string, path: string, body?: object, user = "alice", name?: string) {
  return app.request(path, {
    method,
    headers: {
      "x-user": user,
      "Content-Type": "application/json",
      ...(name && { "x-name": name }),
    },
    body: body && JSON.stringify(body),
  });
}

beforeEach(() => {
  store.state.names.clear();
  store.state.paths.clear();
  store.state.queued.length = 0;
  store.state.removeCalls.length = 0;
  store.state.deletedUsers.length = 0;
  store.state.deletionLog.length = 0;
  Object.assign(store.state, { credits: 3, freeCredits: 3, packs: 0, charged: 2 });
  env.ASSISTANT_ENABLED = true;
  env.ASSISTANT_REVIEW = false;
  env.PAYMENTS_ENABLED = false;
  consents.length = 0;
});

test("GET /me returns the email, the self profile name, defaulting to the email name, the credit balance and the questions left", async () => {
  expect(await (await call("GET", "/me")).json()).toEqual({
    userId: "alice",
    email: "alice@example.com",
    name: "alice",
    credits: 3,
    questionsLeft: 3,
    assistant: { enabled: true, outOfQuestions: null, reviewRequired: false, consented: false },
  });
});

async function getMeBody() {
  return (await (await call("GET", "/me")).json()) as {
    questionsLeft: number;
    assistant: {
      enabled: boolean;
      outOfQuestions: string | null;
      reviewRequired: boolean;
      consented: boolean;
    };
  };
}

test("GET /me at 0 questions with a free credit names use_credit as the next step", async () => {
  store.state.charged = 5;
  const body = await getMeBody();
  expect(body.questionsLeft).toBe(0);
  expect(body.assistant).toMatchObject({ enabled: true, outOfQuestions: "use_credit" });
});

test("GET /me at 0 questions with the only credit held by a waiting report names add_report while payments are off", async () => {
  Object.assign(store.state, { charged: 5, credits: 1, freeCredits: 0 });
  expect((await getMeBody()).assistant.outOfQuestions).toBe("add_report");
});

test("GET /me at 0 questions with no free credit names buy while payments are on", async () => {
  Object.assign(store.state, { charged: 5, credits: 0, freeCredits: 0 });
  env.PAYMENTS_ENABLED = true;
  expect((await getMeBody()).assistant.outOfQuestions).toBe("buy");
});

test("GET /me while the assistant is off says so and names no next step", async () => {
  store.state.charged = 5;
  env.ASSISTANT_ENABLED = false;
  expect((await getMeBody()).assistant).toEqual({
    enabled: false,
    outOfQuestions: null,
    reviewRequired: false,
    consented: false,
  });
});

test("POST /me/question-packs spends 1 credit for 20 questions", async () => {
  const res = await call("POST", "/me/question-packs");
  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({ credits: 2, questionsLeft: 23 });
});

test("POST /me/question-packs with no free credit answers 402 with the no-free-credit copy while payments are off", async () => {
  store.state.freeCredits = 0;
  const res = await call("POST", "/me/question-packs");
  expect(res.status).toBe(402);
  expect(await res.json()).toMatchObject({ title: "You have no free credits." });
  expect(store.state.packs).toBe(0);
});

test("POST /me/question-packs with no free credit answers 402 with the buy copy while payments are on", async () => {
  store.state.freeCredits = 0;
  env.PAYMENTS_ENABLED = true;
  expect(await (await call("POST", "/me/question-packs")).json()).toMatchObject({
    title: "You have no free credits. Buy credits to get more questions.",
  });
});

test("POST /me/question-packs answers 404 and spends nothing while the assistant is off", async () => {
  env.ASSISTANT_ENABLED = false;
  expect((await call("POST", "/me/question-packs")).status).toBe(404);
  expect(store.state.packs).toBe(0);
});

test("a first Google sign-in creates the self profile with the Google name", async () => {
  const res = await call("GET", "/me", undefined, "gina", "Gina Rao");
  expect(await res.json()).toMatchObject({ email: "gina@example.com", name: "Gina Rao" });
});

test("a Google sign-in keeps the name of an existing self profile", async () => {
  await call("PATCH", "/me", { name: "Alice" });
  const res = await call("GET", "/me", undefined, "alice", "Alice From Google");
  expect(await res.json()).toMatchObject({ name: "Alice" });
});

test("PATCH /me changes the name that GET /me returns", async () => {
  const res = await call("PATCH", "/me", { name: "  Alice Rao " });
  expect(await res.json()).toEqual({
    userId: "alice",
    email: "alice@example.com",
    name: "Alice Rao",
  });
  expect(await (await call("GET", "/me")).json()).toMatchObject({ name: "Alice Rao" });
});

test("PATCH /me rejects an empty name", async () => {
  expect((await call("PATCH", "/me", { name: " " })).status).toBe(400);
});

test("DELETE /me without the typed confirm returns 400 and deletes nothing", async () => {
  await call("GET", "/me");
  store.state.paths.set("alice", ["alice/r1/0.pdf"]);
  for (const body of [undefined, {}, { confirm: "delete" }]) {
    expect((await call("DELETE", "/me", body)).status).toBe(400);
  }
  expect(store.state.removeCalls).toEqual([]);
  expect(store.state.names.has("alice")).toBe(true);
  expect(store.state.deletionLog).toEqual([]);
});

test("DELETE /me removes rows, files in batches of 1000 and the sign-in", async () => {
  await call("GET", "/me");
  await call("GET", "/me", undefined, "bob");
  const paths = Array.from({ length: 2001 }, (_, i) => `alice/r/${i}.jpg`);
  store.state.paths.set("alice", paths);
  const res = await call("DELETE", "/me", { confirm: "DELETE" });
  expect(res.status).toBe(204);
  expect(store.state.removeCalls.map((batch) => batch.length)).toEqual([1000, 1000, 1]);
  expect(store.state.removeCalls.flat()).toEqual(paths);
  expect(store.state.names.has("alice")).toBe(false);
  expect(store.state.names.has("bob")).toBe(true);
  expect(store.state.deletedUsers).toEqual(["alice"]);
});

test("DELETE /me logs the deletion with a hash of the user id and the file count, never the id", async () => {
  await call("GET", "/me");
  store.state.paths.set("alice", ["alice/r1/0.pdf", "alice/r1/1.jpg"]);
  expect((await call("DELETE", "/me", { confirm: "DELETE" })).status).toBe(204);
  expect(store.state.deletionLog).toEqual([
    { userIdHash: createHash("sha256").update("alice").digest("hex"), files: 2 },
  ]);
  expect(JSON.stringify(store.state.deletionLog)).not.toContain("alice");
});

test("DELETE /me deletes rows and sign-in even when storage fails", async () => {
  await call("GET", "/me");
  store.state.paths.set("alice", ["alice/r1/0.pdf"]);
  const remove = vi.spyOn(store.storage, "remove").mockRejectedValueOnce(new Error("storage down"));
  expect((await call("DELETE", "/me", { confirm: "DELETE" })).status).toBe(204);
  expect(store.state.names.has("alice")).toBe(false);
  expect(store.state.deletedUsers).toEqual(["alice"]);
  expect(store.state.deletionLog).toHaveLength(1);
  remove.mockRestore();
});

test("DELETE /me answers a problem when Supabase keeps the sign-in", async () => {
  await call("GET", "/me");
  const deleteUser = vi
    .spyOn(store.supabase.auth.admin, "deleteUser")
    .mockResolvedValueOnce({ error: new Error("auth down") });
  const res = await call("DELETE", "/me", { confirm: "DELETE" });
  expect(res.status).toBe(502);
  expect(store.state.names.has("alice")).toBe(false);
  deleteUser.mockRestore();
});

test("GET /me/export answers a JSON attachment with the user's data", async () => {
  await call("PATCH", "/me", { name: "Alice" });
  const res = await call("GET", "/me/export");
  expect(res.headers.get("Content-Disposition")).toBe(
    'attachment; filename="mediwise-export.json"',
  );
  const body = (await res.json()) as object;
  expect(body).toMatchObject({
    exportedAt: expect.any(String),
    profiles: [{ name: "Alice" }],
    reports: [],
    markers: [],
  });
  expect(Object.keys(body).sort()).toEqual([
    "consents",
    "credits",
    "episodes",
    "exportedAt",
    "findings",
    "followUps",
    "markers",
    "payments",
    "profiles",
    "questions",
    "reportFiles",
    "reportLinks",
    "reports",
    "shareOpens",
    "shares",
    "studies",
    "studyMeasurements",
  ]);
});

test("GET /me/export?files=1 adds a download URL with the name of every stored file", async () => {
  store.state.paths.set("alice", ["alice/r1/0.pdf", "alice/r1/1.jpg"]);
  const res = await call("GET", "/me/export?files=1");
  expect(res.status).toBe(200);
  const body = (await res.json()) as { files: unknown[]; profiles: unknown[] };
  expect(body.files).toEqual([
    { reportId: "r1", name: "0.pdf", url: "https://signed.example/alice/r1/0.pdf" },
    { reportId: "r1", name: "page 1.jpg", url: "https://signed.example/alice/r1/1.jpg" },
  ]);
  expect(body.profiles).toHaveLength(1);
});

test("GET /me/export with an unknown files value answers 400", async () => {
  expect((await call("GET", "/me/export?files=yes")).status).toBe(400);
});

test("during the review month GET /me asks for consent until POST /me/consents stores assistant_review", async () => {
  env.ASSISTANT_REVIEW = true;
  expect((await getMeBody()).assistant).toMatchObject({ reviewRequired: true, consented: false });

  expect((await call("POST", "/me/consents", { kinds: ["assistant_review"] })).status).toBe(201);
  expect((await getMeBody()).assistant).toMatchObject({ reviewRequired: true, consented: true });
});

test("the review month needs the assistant on", async () => {
  env.ASSISTANT_REVIEW = true;
  env.ASSISTANT_ENABLED = false;
  expect((await getMeBody()).assistant).toMatchObject({ reviewRequired: false, consented: false });
});

test("GET /me/consents names the terms and the health data consent as missing for a new user", async () => {
  const res = await call("GET", "/me/consents");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({
    policyVersion,
    consents: [],
    missing: ["terms", "health_data"],
  });
});

test("POST /me/consents stores each kind with the server policy version and the user agent hash", async () => {
  const res = await app.request("/me/consents", {
    method: "POST",
    headers: {
      "x-user": "alice",
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0 Test",
    },
    body: JSON.stringify({ kinds: ["terms", "health_data"] }),
  });

  expect(res.status).toBe(201);
  const body = (await res.json()) as { missing: string[]; consents: { policyVersion: string }[] };
  expect(body.missing).toEqual([]);
  expect(body.consents.map(({ policyVersion }) => policyVersion)).toEqual([
    policyVersion,
    policyVersion,
  ]);
  expect(consents.map(({ userAgentHash }) => userAgentHash)).toEqual([
    "907a76066e8277153f98ff4c6d15d90597ab5330471855cfe14dc60ba7067843",
    "907a76066e8277153f98ff4c6d15d90597ab5330471855cfe14dc60ba7067843",
  ]);
});

test("POST /me/consents ignores a policy version in the body", async () => {
  await call("POST", "/me/consents", { kinds: ["terms"], policyVersion: "1999-01-01" });
  expect(consents.map(({ policyVersion }) => policyVersion)).toEqual([policyVersion]);
});

test("POST /me/consents answers 400 and stores nothing for an empty list or an unknown kind", async () => {
  expect((await call("POST", "/me/consents", { kinds: [] })).status).toBe(400);
  expect((await call("POST", "/me/consents", { kinds: ["marketing"] })).status).toBe(400);
  expect((await call("POST", "/me/consents", {})).status).toBe(400);
  expect(consents).toEqual([]);
});
