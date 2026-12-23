import { afterEach, expect, test, vi } from "vitest";
import { seed, reportId, checkLocal } from "./lab-seed.mjs";

afterEach(() => vi.unstubAllGlobals());
const api = { SUPABASE_URL: "http://127.0.0.1:54321", SUPABASE_SERVICE_ROLE_KEY: "local" };
const web = { VITE_API_URL: "http://localhost:3101", VITE_SUPABASE_ANON_KEY: "anon" };

test("each device gets a confirmed user with consent and a complete profile", async () => {
  const bodies = [];
  vi.stubGlobal("fetch", async (url, options) => {
    bodies.push(JSON.parse(options.body ?? "null"));
    if (url.endsWith("/profiles")) return Response.json([{ id: "self" }]);
    return Response.json({ access_token: "session" });
  });
  const user = await seed(api, web);
  expect(user).toEqual({
    email: expect.stringMatching(/^lab-.*@example.com$/),
    token: "session",
    profileId: "self",
  });
  expect(bodies[0]).toMatchObject({ email: user.email, email_confirm: true });
  expect(bodies).toContainEqual({ kinds: ["terms", "health_data"] });
  expect(bodies.at(-1)).toMatchObject({ name: "Test Member", sex: "male" });
  expect((await seed(api, web)).email).not.toBe(user.email);
});
test("remote database and auth hosts are rejected before a request", () => {
  expect(() => checkLocal("postgres://localhost@db.example.com/db")).toThrow(/loopback/);
  expect(() => checkLocal("https://localhost.example.com")).toThrow(/loopback/);
});
test("the deep link uses only a completed sample from this profile", async () => {
  const id = "12345678-1234-4123-8123-123456789012";
  const items = [{ status: "queued" }, { status: "done", fileNames: ["other.pdf"] }];
  vi.stubGlobal("fetch", async () => Response.json({ items }));
  await expect(reportId(web.VITE_API_URL, {})).rejects.toThrow(/completed/);
  items.push({ id, status: "done", fileNames: ["sample-2025.pdf"] });
  expect(await reportId(web.VITE_API_URL, {})).toBe(id);
});
test("an auth error does not expose its response body", async () => {
  vi.stubGlobal("fetch", async () => new Response("private", { status: 403 }));
  await expect(seed(api, web)).rejects.toThrow("POST /auth/v1/admin/users failed (403)");
});
