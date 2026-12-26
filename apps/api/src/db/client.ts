import { drizzle } from "drizzle-orm/postgres-js";
import { connect as postgres } from "./connect.js";
import { env } from "../config/env.js";
import * as schema from "./schema.js";

/** Disable prepared statements and pipelining for the Supabase transaction pooler. */
export const db = drizzle(postgres(env.DATABASE_URL, { prepare: false, max_pipeline: 1 }), {
  schema,
});
