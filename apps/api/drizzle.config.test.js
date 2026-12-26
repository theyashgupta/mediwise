import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test("Drizzle Kit requires TLS for a remote database", async () => {
  vi.stubEnv("DATABASE_URL", "postgres://test:test@db.example.com:5432/test");
  const { default: config } = await import("./drizzle.config.ts");
  expect(config.dbCredentials.ssl).toBe("require");
});

test("Drizzle Kit keeps the URL for a local database", async () => {
  const url = "postgres://test:test@localhost:5432/test";
  vi.stubEnv("DATABASE_URL", url);
  const { default: config } = await import("./drizzle.config.ts");
  expect(config.dbCredentials).toStrictEqual({ url });
});
