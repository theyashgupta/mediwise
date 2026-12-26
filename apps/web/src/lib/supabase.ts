import {
  AuthClient,
  AuthSessionMissingError,
  isAuthSessionMissingError,
  type Session,
} from "@supabase/auth-js";
import { env } from "@/config/env";

const url = env.supabaseUrl.trim();
const baseUrl = new URL(url.endsWith("/") ? url : url + "/");
const anonKey = env.supabaseAnonKey;
if (!anonKey) throw new Error("supabaseKey is required.");

class BrowserAuthClient extends AuthClient {
  private readonly verifierKey = this.storageKey + "-code-verifier";
  private readonly verifiers = new WeakMap<Error, string>();

  constructor(options: ConstructorParameters<typeof AuthClient>[0]) {
    const updateBearers = new Set<string>();
    super({
      ...options,
      fetch: async (input, init) => {
        const response = await fetch(input, init);
        if (
          response.ok &&
          init?.method === "PUT" &&
          new URL(String(input)).pathname.endsWith("/user")
        ) {
          const bearer = new Headers(init.headers).get("Authorization");
          if (bearer) updateBearers.add(bearer);
        }
        return response;
      },
    });

    const saveSession = this["_saveSession"].bind(this);
    this["_saveSession"] = async (session: Session) => {
      if (!updateBearers.has(`Bearer ${session.access_token}`)) return saveSession(session);

      let current: Session | null;
      try {
        const stored = await this.storage.getItem(this.storageKey);
        current = stored ? JSON.parse(stored) : null;
      } catch {
        current = null;
      }
      if (
        typeof current?.access_token !== "string" ||
        !current.access_token ||
        typeof current.refresh_token !== "string" ||
        !current.refresh_token ||
        !current.user?.id ||
        current.user.id !== session.user.id
      ) {
        const error = new AuthSessionMissingError();
        const verifier = await this.storage.getItem(this.verifierKey);
        if (verifier) this.verifiers.set(error, verifier);
        throw error;
      }
      for (const key of Object.keys(session)) {
        if (!Object.hasOwn(current, key)) Reflect.deleteProperty(session, key);
      }
      Object.assign(session, current, { user: session.user });
      return saveSession(session);
    };
  }

  override async updateUser(...args: Parameters<InstanceType<typeof AuthClient>["updateUser"]>) {
    const result = await super.updateUser(...args);
    const verifier = result.error && this.verifiers.get(result.error);
    if (verifier && !(await this.storage.getItem(this.verifierKey))) {
      await this.storage.setItem(this.verifierKey, verifier);
    }
    return result;
  }

  override async signOut(...args: Parameters<InstanceType<typeof AuthClient>["signOut"]>) {
    if (args[0]?.scope === "local") {
      const { error } = await this.getSession();
      if (
        error &&
        !(isAuthSessionMissingError(error) && (await this.storage.getItem(this.storageKey)))
      ) {
        return { error };
      }
    }
    return super.signOut(...args);
  }

  async signOutThisDevice() {
    const stored = await this.storage.getItem(this.storageKey);
    await this["_removeSession"]();
    if (stored) void this.revokeSession(stored).catch(() => undefined);
  }

  private async revokeSession(stored: string) {
    const session: Partial<Session> | null = JSON.parse(stored);
    const accessToken = session?.access_token;
    if (typeof accessToken !== "string" || !accessToken) return;
    const { error } = await this.admin.signOut(accessToken, "local");
    if (error?.status !== 401 && error?.status !== 403) return;

    const refreshToken = session?.refresh_token;
    if (typeof refreshToken !== "string" || !refreshToken) return;
    const { data } = await this["_refreshAccessToken"](refreshToken);
    if (data.session) await this.admin.signOut(data.session.access_token, "local");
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
