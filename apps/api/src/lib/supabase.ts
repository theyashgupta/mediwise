import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

/** The service role bypasses RLS, so keep this client on the server and scope every user request by user ID. */
export const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
