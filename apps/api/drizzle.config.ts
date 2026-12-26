import { defineConfig } from "drizzle-kit";
import { existsSync } from "node:fs";
import { drizzleCredentials } from "./src/db/connect.js";

if (existsSync(".env")) process.loadEnvFile();

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./src/db/migrations",
  dbCredentials: drizzleCredentials(process.env.DATABASE_URL ?? "", process.env.PGSSLMODE),
});
