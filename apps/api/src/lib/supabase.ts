import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

/** The service role bypasses RLS, so keep this client on the server and scope every user request by user ID. */
export const supabase = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: {
    fetch(input, init) {
      const url = input instanceof Request ? input.url : String(input);
      if (!url.includes("/storage/v1/")) return fetch(input, init);
      const caller = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      const timeout = AbortSignal.timeout(120_000);
      const signal = caller ? AbortSignal.any([caller, timeout]) : timeout;
      return fetch(input, { ...init, signal });
    },
  },
});
