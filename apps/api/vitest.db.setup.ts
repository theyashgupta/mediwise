import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import postgres from "postgres";
import type { TestProject } from "vitest/node";

const sharedName = "mediwise_test";

/**
 * Picks the database name: `TEST_DATABASE_NAME`, else one for each lab folder.
 *
 * @remarks
 * Every run drops its database first, so two runs with one name break each other. `LAB_PORT` marks the lab Mac, but two folders there can get the same port.
 */
function databaseName() {
  const { TEST_DATABASE_NAME, LAB_PORT } = process.env;
  if (TEST_DATABASE_NAME) return TEST_DATABASE_NAME;
  if (!LAB_PORT) return sharedName;
  const folder = createHash("sha256")
    .update(import.meta.dirname)
    .digest("hex")
    .slice(0, 8);
  return `${sharedName}_${folder}`;
}

const testDatabase = databaseName();

const status = JSON.parse(
  execFileSync("supabase", ["status", "--workdir", "../e2e", "--output", "json"], {
    cwd: import.meta.dirname,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }),
) as Record<"API_URL" | "DB_URL" | "ANON_KEY" | "SERVICE_ROLE_KEY", string>;
const adminUrl = status.DB_URL;

const url = new URL(adminUrl);
url.pathname = `/${testDatabase}`;
export const testDatabaseUrl = url.toString();

const connect = (target: string) => postgres(target, { max: 1, onnotice: () => {} });

async function dropDatabase(admin: postgres.Sql) {
  await admin`drop database if exists ${admin(testDatabase)} with (force)`;
}

async function teardown() {
  if (testDatabase === sharedName) return;
  const admin = connect(adminUrl);
  await dropDatabase(admin);
  await admin.end();
}

/**
 * Recreates the test database on the e2e local Supabase and applies every migration.
 *
 * @remarks
 * A separate database, not the `postgres` one the e2e suite uses, so a db run never touches e2e data and each run starts empty.
 */
export async function setup(project: TestProject) {
  const admin = connect(adminUrl);
  await dropDatabase(admin);
  await admin`create database ${admin(testDatabase)}`;
  await admin.end();
  const client = connect(testDatabaseUrl);
  try {
    await migrate(drizzle(client), {
      migrationsFolder: new URL("src/db/migrations", import.meta.url).pathname,
    });
  } catch (error) {
    await teardown();
    throw error;
  }
  await client.end();
  project.provide("supabase", {
    url: status.API_URL,
    dbUrl: status.DB_URL,
    anonKey: status.ANON_KEY,
    serviceRoleKey: status.SERVICE_ROLE_KEY,
  });
  return teardown;
}
