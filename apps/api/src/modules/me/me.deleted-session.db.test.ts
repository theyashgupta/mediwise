import { paymentPacks } from "@mediwise/shared";
import { createClient } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, inject, onTestFinished, test, vi } from "vitest";

const local = inject("supabase");
vi.stubEnv("NODE_ENV", "development");
vi.stubEnv("SUPABASE_URL", local.url);
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", local.serviceRoleKey);
vi.stubEnv("CLAUDE_STUB", "true");
vi.stubEnv("PAYMENTS_ENABLED", "true");
vi.stubEnv("CASHFREE_STUB", "true");
vi.stubEnv("CASHFREE_APP_ID", "test-app");
vi.stubEnv("CASHFREE_SECRET_KEY", "test-secret");

const { app } = await vi.importActual<typeof import("../../app.js")>("../../app.js");
const { db } = await import("../../db/client.js");
const { forgetUserKey } = await import("../../db/user-keys.js");
const { profiles, reports, userKeys, consentRecords, deletionLog, paymentOrders } =
  await import("../../db/schema.js");
const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(local.url, local.serviceRoleKey, options).auth.admin;
const users = new Set<string>();

async function account() {
  const credentials = { email: `${randomUUID()}@example.com`, password: randomUUID() };
  const { data } = await admin.createUser({ ...credentials, email_confirm: true });
  if (!data.user) throw new Error("Local user creation failed");
  const userId = data.user.id;
  users.add(userId);
  async function signIn() {
    const client = createClient(local.url, local.anonKey, options);
    const result = await client.auth.signInWithPassword(credentials);
    if (!result.data.session) throw new Error("Local sign-in failed");
    return result.data.session.access_token;
  }
  return { userId, signIn };
}

function request(token: string, method: string, path: string, body?: object) {
  return app.request(path, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function loggedAccount() {
  const { userId, signIn } = await account();
  const token = await signIn();
  await db.insert(deletionLog).values({
    userIdHash: createHash("sha256").update(userId).digest("hex"),
    scope: "account",
    counts: { profiles: 0, reports: 0, files: 0 },
  });
  return { userId, token };
}

let owner: string;
let second: string;
const confirm = { confirm: "DELETE" };

beforeAll(async () => {
  const { userId, signIn } = await account();
  owner = userId;
  const first = await signIn();
  second = await signIn();
  expect(first !== second).toBe(true);
  expect((await request(first, "GET", "/me")).status).toBe(200);
  expect((await request(first, "DELETE", "/me", confirm)).status).toBe(204);
});

async function clearRows(id: string) {
  await db.delete(profiles).where(eq(profiles.ownerUserId, id));
  await db.delete(userKeys).where(eq(userKeys.userId, id));
  await db.delete(consentRecords).where(eq(consentRecords.userId, id));
  await db.delete(paymentOrders).where(eq(paymentOrders.userId, id));
  forgetUserKey(id);
}

afterAll(async () => {
  vi.unstubAllEnvs();
  for (const id of users) {
    await clearRows(id);
    await db
      .delete(deletionLog)
      .where(eq(deletionLog.userIdHash, createHash("sha256").update(id).digest("hex")));
    await admin.deleteUser(id);
  }
});

const id = randomUUID();
const query = `?profileId=${id}`;
const routes: [string, string, object?][] = [
  ["GET", "/me"],
  ["PATCH", "/me", { name: "Test" }],
  ["GET", "/profiles"],
  [
    "POST",
    "/profiles",
    {
      name: "Family",
      relation: "partner",
      sex: "other",
      ancestry: "unknown",
      dateOfBirth: "1990-01-01",
      permissionConfirmed: true,
    },
  ],
  ["POST", "/me/consents", { kinds: ["terms", "health_data"] }],
  ["POST", "/me/question-packs"],
  ["GET", `/profiles/${id}/episodes`],
  ["POST", `/profiles/${id}/episodes`, { name: "Test", reportIds: [randomUUID()] }],
  ["POST", `/profiles/${id}/questions`, { question: "What is glucose?" }],
  [
    "POST",
    "/reports",
    {
      profileId: id,
      files: [{ name: "sample.pdf", mime: "application/pdf", size: 1 }],
    },
  ],
  ["POST", `/reports/${id}/uploaded`],
  ["POST", `/reports/${id}/retry`],
  ["POST", `/reports/${id}/share`, { days: 1 }],
  ["POST", `/reports/${id}/links`, { reportId: randomUUID(), kind: "repeat" }],
  ["POST", `/admin/reports/${id}/retry`],
  ["POST", "/payments/orders", { packId: paymentPacks[0].id }],
  ["GET", "/me/export"],
  ["GET", `/reports${query}`],
  ["GET", `/dashboard${query}`],
  ["GET", `/trends${query}`],
];

test.each(routes)(
  "The deleted account's second session cannot use %s %s.",
  async (method, path, body) => {
    const owned = eq(profiles.ownerUserId, owner);
    onTestFinished(() => clearRows(owner));
    const response = await request(second, method, path, body);
    expect.soft(response.status).toBe(401);
    expect.soft(await db.$count(profiles, owned)).toBe(0);
    expect.soft(await db.$count(userKeys, eq(userKeys.userId, owner))).toBe(0);
    expect.soft(await db.$count(consentRecords, eq(consentRecords.userId, owner))).toBe(0);
    expect.soft(await db.$count(paymentOrders, eq(paymentOrders.userId, owner))).toBe(0);
    const rows = await db
      .select({ id: reports.id })
      .from(reports)
      .innerJoin(profiles, eq(profiles.id, reports.profileId))
      .where(owned);
    expect(rows.length).toBe(0);
  },
);

test("Another live account can still read its profile.", async () => {
  const live = await account();
  expect((await request(await live.signIn(), "GET", "/me")).status).toBe(200);
});

test("The second session can repeat the account deletion after the sign-in is gone.", async () => {
  expect((await request(second, "DELETE", "/me", confirm)).status).toBe(204);
});

test("A request after a partial deletion rejects the token and removes the surviving sign-in.", async () => {
  const { userId, token } = await loggedAccount();
  expect.soft((await request(token, "GET", "/me")).status).toBe(401);
  const result = await admin.getUserById(userId);
  expect(result.error?.status).toBe(404);
  expect(result.data.user === null).toBe(true);
});

test("A user can retry account deletion while the sign-in still exists.", async () => {
  const { token } = await loggedAccount();
  expect((await request(token, "DELETE", "/me", confirm)).status).toBe(204);
});
