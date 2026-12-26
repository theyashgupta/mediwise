import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test("Drizzle Kit requires TLS for a remote database", async () => {
  vi.stubEnv("PGSSLMODE", "");
  vi.stubEnv("DATABASE_URL", "postgres://test:test@db.example.com:5432/test");
  const { default: config } = await import("./drizzle.config.ts");
  expect(config.dbCredentials.ssl).toBe("require");
});

test("Drizzle Kit uses host credentials for a local database", async () => {
  vi.stubEnv("PGSSLMODE", "");
  const url = "postgres://test:test@localhost:5432/test";
  vi.stubEnv("DATABASE_URL", url);
  const { default: config } = await import("./drizzle.config.ts");
  expect(config.dbCredentials).toStrictEqual({
    host: "localhost",
    port: 5432,
    user: "test",
    password: "test",
    database: "test",
    ssl: false,
  });
});

test("Drizzle Kit verifies the remote certificate when PGSSLMODE requires TLS", async () => {
  const url = "postgres://test:test@db.example.com:5432/test";
  vi.stubEnv("DATABASE_URL", url);
  vi.stubEnv("PGSSLMODE", "require");
  const { default: config } = await import("./drizzle.config.ts");
  expect(config.dbCredentials).not.toHaveProperty("url");
  expect(config.dbCredentials.ssl).toBe("verify-full");
});
