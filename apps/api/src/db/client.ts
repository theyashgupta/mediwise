import { drizzle } from "drizzle-orm/postgres-js";
import { connect as postgres } from "./connect.js";
import { env } from "../config/env.js";
import * as schema from "./schema.js";

/** Prepared statements are off because the Supabase transaction pooler does not support them. */
export const db = drizzle(postgres(env.DATABASE_URL, { prepare: false }), { schema });
