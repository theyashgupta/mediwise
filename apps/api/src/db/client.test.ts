import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test("the API requires TLS for a remote database", async () => {
  vi.stubEnv("DATABASE_URL", "postgres://test:test@db.example.com:5432/test");
  const { db } = await import("./client.js");
  expect(db.$client.options.ssl).toBe("require");
});

test("the API leaves TLS off by default for a local database", async () => {
  vi.stubEnv("DATABASE_URL", "postgres://test:test@localhost:5432/test");
  const { db } = await import("./client.js");
  expect(db.$client.options.ssl).toBeFalsy();
});
