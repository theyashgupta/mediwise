import type { TestProject } from "vitest/node";
import { beforeEach, expect, test, vi } from "vitest";

const statements = vi.hoisted((): string[] => []);
const migrate = vi.hoisted(() => vi.fn());

vi.mock("node:child_process", () => ({
  execFileSync: () => JSON.stringify({ DB_URL: "postgres://u:p@127.0.0.1:1/postgres" }),
}));
vi.mock("postgres", () => ({
  default: () => {
    const sql = (first: string | TemplateStringsArray, ...values: string[]) =>
      typeof first === "string" ? first : void statements.push(String.raw(first, ...values));
    return Object.assign(sql, { end: async () => {} });
  },
}));
vi.mock("drizzle-orm/postgres-js", () => ({ drizzle: () => ({}) }));
vi.mock("drizzle-orm/postgres-js/migrator", () => ({ migrate }));

beforeEach(() => {
  statements.length = 0;
  migrate.mockReset();
  vi.resetModules();
  vi.stubEnv("TEST_DATABASE_NAME", "");
  vi.stubEnv("LAB_PORT", "");
});

const project = { provide: () => {} } as unknown as TestProject;
const drop = (name: string) => `drop database if exists ${name} with (force)`;

async function run() {
  const { setup, testDatabaseUrl } = await import("./vitest.db.setup.ts");
  const teardown = await setup(project);
  await teardown();
  return new URL(testDatabaseUrl).pathname.slice(1);
}

test("the default database stays after the run", async () => {
  expect(await run()).toBe("mediwise_test");
  expect(statements).toEqual([drop("mediwise_test"), "create database mediwise_test"]);
});

test.each([
  ["TEST_DATABASE_NAME", "mine", /^mine$/],
  ["LAB_PORT", "4810", /^mediwise_test_[0-9a-f]{8}$/],
])("a database named by %s is dropped after the run", async (variable, value, pattern) => {
  vi.stubEnv(variable, value);
  const name = await run();
  expect(name).toMatch(pattern);
  expect(statements).toEqual([drop(name), `create database ${name}`, drop(name)]);
});

test("the lab name comes from the folder, not from the port", async () => {
  vi.stubEnv("LAB_PORT", "4810");
  const first = await run();
  vi.resetModules();
  vi.stubEnv("LAB_PORT", "4820");
  expect(await run()).toBe(first);
});

test("TEST_DATABASE_NAME wins over LAB_PORT", async () => {
  vi.stubEnv("TEST_DATABASE_NAME", "mine");
  vi.stubEnv("LAB_PORT", "4810");
  expect(await run()).toBe("mine");
});

test("a failed migration drops a database that is not the default", async () => {
  vi.stubEnv("TEST_DATABASE_NAME", "mine");
  migrate.mockRejectedValue(new Error("bad migration"));
  await expect(run()).rejects.toThrow("bad migration");
  expect(statements.at(-1)).toBe(drop("mine"));
});
