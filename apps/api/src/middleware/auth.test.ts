import { Hono } from "hono";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterAll, beforeEach, expect, test, vi } from "vitest";
import { auth } from "./auth.js";

vi.hoisted(() => {
  process.env.NODE_ENV = "production";
});

afterAll(() => {
  process.env.NODE_ENV = "test";
});

const app = new Hono()
  .use(auth)
  .delete("/me", (c) => c.body(null, 204))
  .delete("/profiles/:id", (c) => c.body(null, 204))
  .get("/", (c) => c.json({ userId: c.var.userId, email: c.var.email, name: c.var.name }));

const issuer = "http://localhost:54321/auth/v1";

function sign(
  claims: { aud?: string; iss?: string; exp?: string; user_metadata?: object } = {},
  secret = process.env.SUPABASE_JWT_SECRET,
) {
  return new SignJWT({ email: "arjun@example.com", user_metadata: claims.user_metadata })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("user-1")
    .setAudience(claims.aud ?? "authenticated")
    .setIssuer(claims.iss ?? issuer)
    .setExpirationTime(claims.exp ?? "1h")
    .sign(new TextEncoder().encode(secret));
}

function call(token?: string) {
  return app.request("/", { headers: token ? { Authorization: `Bearer ${token}` } : {} });
}

test("a request without a token returns a 401 problem", async () => {
  const res = await call();
  expect(res.status).toBe(401);
  expect(res.headers.get("Content-Type")).toBe("application/problem+json");
  expect(await res.json()).toMatchObject({
    type: "about:blank",
    title: "Unauthorized",
    status: 401,
  });
});

test("a valid Supabase token sets the user id and email", async () => {
  const res = await call(await sign());
  expect(await res.json()).toEqual({ userId: "user-1", email: "arjun@example.com" });
});

test("a Google token sets the name from the Google profile", async () => {
  const res = await call(await sign({ user_metadata: { full_name: " Arjun Mehta ", name: "Y" } }));
  expect(await res.json()).toMatchObject({ name: "Arjun Mehta" });
  const nameOnly = await call(await sign({ user_metadata: { name: "Arjun" } }));
  expect(await nameOnly.json()).toMatchObject({ name: "Arjun" });
});

test("a token signed with another secret returns 401", async () => {
  expect((await call(await sign({}, "another-secret-that-is-long-enough"))).status).toBe(401);
});

test("an expired token returns 401", async () => {
  expect((await call(await sign({ exp: "-1m" }))).status).toBe(401);
});

test("a token for another audience or issuer returns 401", async () => {
  expect((await call(await sign({ aud: "anon" }))).status).toBe(401);
  expect((await call(await sign({ iss: "https://evil.example.com/auth/v1" }))).status).toBe(401);
});

test("a malformed token returns 401", async () => {
  expect((await call("not-a-jwt")).status).toBe(401);
});

test("an ES256 token verifies against the project's public JWKS", async () => {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "key-1", alg: "ES256" };
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ keys: [jwk] })),
  );
  const token = await new SignJWT({ email: "arjun@example.com" })
    .setProtectedHeader({ alg: "ES256", kid: "key-1" })
    .setSubject("user-2")
    .setAudience("authenticated")
    .setIssuer(issuer)
    .setExpirationTime("1h")
    .sign(privateKey);
  expect(await (await call(token)).json()).toEqual({
    userId: "user-2",
    email: "arjun@example.com",
  });
  vi.unstubAllGlobals();
});

const edge = vi.hoisted(() => ({
  isAccountDeleted: vi.fn<() => Promise<boolean>>(),
  deleteUser: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock("../db/deleted-accounts.js", () => ({ isAccountDeleted: edge.isAccountDeleted }));
vi.mock("../lib/supabase.js", () => ({
  supabase: { auth: { admin: { deleteUser: edge.deleteUser } } },
}));
vi.mock("./logger.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./logger.js")>()),
  log: { warn: edge.warn, error: edge.error, info: edge.info },
}));

beforeEach(() => {
  vi.resetAllMocks();
  edge.isAccountDeleted.mockResolvedValue(false);
  edge.deleteUser.mockResolvedValue({ error: null });
});

function logs() {
  return JSON.stringify([edge.warn.mock.calls, edge.error.mock.calls, edge.info.mock.calls]);
}

test("A failed sign-in deletion still rejects the token and logs only safe diagnostics.", async () => {
  const token = await sign();
  edge.isAccountDeleted.mockResolvedValue(true);
  edge.deleteUser.mockResolvedValue({
    error: { status: 503, code: "unexpected_failure", message: "private provider message" },
  });
  const response = await call(token);
  expect(response.status).toBe(401);
  expect(await response.json()).toMatchObject({
    detail: "Your session is not valid. Sign in again.",
  });
  expect(edge.deleteUser).toHaveBeenCalledWith("user-1");
  const output = logs();
  expect(output.includes("503") && output.includes("unexpected_failure")).toBe(true);
  for (const value of ["user-1", "arjun@example.com", token, "private provider message"]) {
    expect(output.includes(value)).toBe(false);
  }
});

test("An already absent sign-in is rejected without a cleanup warning.", async () => {
  edge.isAccountDeleted.mockResolvedValue(true);
  edge.deleteUser.mockResolvedValue({ error: { status: 404, code: "user_not_found" } });
  expect((await call(await sign())).status).toBe(401);
  expect(edge.deleteUser).toHaveBeenCalledWith("user-1");
  expect(logs() === "[[],[],[]]").toBe(true);
});

test("A failed deletion lookup never admits a request or deletes a live sign-in.", async () => {
  const token = await sign();
  const params = ["user-1", "arjun@example.com", token];
  const failure = Object.assign(new Error(`Lookup unavailable\nparams: ${params.join(",")}`), {
    params,
  });
  edge.isAccountDeleted.mockRejectedValue(failure);
  const response = await call(token);
  expect(response.status).toBe(503);
  expect(edge.error.mock.calls.length).toBe(1);
  expect(logs().includes("Lookup unavailable")).toBe(true);
  for (const value of params) expect(logs().includes(value)).toBe(false);
  expect(await response.json()).toMatchObject({
    detail: "We cannot check your session. Try again later.",
  });
  expect(edge.deleteUser).not.toHaveBeenCalled();
});

test("Only an authenticated account deletion can bypass the deletion record.", async () => {
  edge.isAccountDeleted.mockResolvedValue(true);
  const headers = { Authorization: `Bearer ${await sign()}` };
  expect((await app.request("/me", { method: "DELETE" })).status).toBe(401);
  expect((await app.request("/me", { method: "DELETE", headers })).status).toBe(204);
  expect(edge.deleteUser).not.toHaveBeenCalled();
  expect((await app.request("/profiles/1", { method: "DELETE", headers })).status).toBe(401);
});

test("Every request checks account deletion even when the token is unchanged.", async () => {
  const token = await sign();
  edge.isAccountDeleted.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect((await call(token)).status).toBe(200);
  expect((await call(token)).status).toBe(401);
});

test("A thrown cleanup error still rejects the session without logging the exception.", async () => {
  edge.isAccountDeleted.mockResolvedValue(true);
  edge.deleteUser.mockRejectedValueOnce(new Error("private provider message"));
  expect((await call(await sign())).status).toBe(401);
  expect(logs().includes("request_failed")).toBe(true);
  expect(logs().includes("private provider message")).toBe(false);
});
