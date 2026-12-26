import { AuthClient } from "@supabase/auth-js";
import { env } from "@/config/env";

const url = env.supabaseUrl.trim();
const baseUrl = new URL(url.endsWith("/") ? url : url + "/");
const anonKey = env.supabaseAnonKey;
if (!anonKey) throw new Error("supabaseKey is required.");

class BrowserAuthClient extends AuthClient {
  async signOutThisDevice() {
    const stored = await this.storage.getItem(this.storageKey);
    await this["_removeSession"]();
    if (!stored) return;

    let accessToken: unknown;
    try {
      accessToken = JSON.parse(stored)?.access_token;
    } catch {
      return;
    }
    if (typeof accessToken === "string" && accessToken) {
      void this.admin.signOut(accessToken, "local").catch(() => undefined);
    }
  }
}

/**
 * The browser Supabase client.
 *
 * @remarks
 * PKCE sends a `?code=` back, and the client swaps it for a session on page load, so Google, email confirm and reset links need no exchange code of their own.
 */
export const supabase = {
  auth: new BrowserAuthClient({
    url: new URL("auth/v1", baseUrl).href,
    storageKey: `sb-${baseUrl.hostname.split(".")[0]}-auth-token`,
    headers: { Authorization: `Bearer ${anonKey}`, apikey: anonKey },
    flowType: "pkce",
  }),
};
