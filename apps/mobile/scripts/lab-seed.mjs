import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

export function checkLocal(url) {
  const { hostname } = new URL(url);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname))
    throw new Error("Expected a loopback address.");
}

async function request(url, token, body, method = body ? "POST" : "GET") {
  checkLocal(url);
  const response = await fetch(url, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
    headers: {
      apikey: token,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!response.ok)
    throw new Error(`${method} ${new URL(url).pathname} failed (${response.status})`);
  return response.json();
}

export async function seed(api, web) {
  const email = `lab-${randomUUID()}@example.com`;
  const credentials = { email, password: "LabSample2026" };
  const auth = api.SUPABASE_URL + "/auth/v1";
  await request(auth + "/admin/users", api.SUPABASE_SERVICE_ROLE_KEY, {
    ...credentials,
    email_confirm: true,
  });
  const { access_token: token } = await request(
    auth + "/token?grant_type=password",
    web.VITE_SUPABASE_ANON_KEY,
    credentials,
  );
  const base = web.VITE_API_URL;
  await request(base + "/me/consents", token, { kinds: ["terms", "health_data"] });
  const [profile] = await request(base + "/profiles", token);
  await request(
    base + "/profiles/" + profile.id,
    token,
    { name: "Test Member", dateOfBirth: "1965-04-12", sex: "male", ancestry: "unknown" },
    "PATCH",
  );
  return { email, token, profileId: profile.id };
}

export async function reportId(base, { token, profileId }) {
  const { items } = await request(base + "/reports?profileId=" + profileId, token);
  const report = items.find(
    (item) => item.status === "done" && item.fileNames.includes("sample-2025.pdf"),
  );
  if (!report || !/^[a-f0-9-]{36}$/i.test(report.id))
    throw new Error("No completed sample report.");
  return report.id;
}

if (import.meta.main) {
  const { apiEnv, webEnv } = await import("../../e2e/local-env.ts");
  const [, , mode, path] = process.argv;
  if (mode === "seed") {
    const user = await seed(apiEnv, webEnv);
    writeFileSync(path, JSON.stringify(user), { mode: 0o600 });
    process.stdout.write(user.email);
  } else {
    process.stdout.write(
      await reportId(webEnv.VITE_API_URL, JSON.parse(readFileSync(path, "utf8"))),
    );
  }
}
