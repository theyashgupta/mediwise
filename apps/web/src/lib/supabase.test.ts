/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const host = "https://abcdefghij.supabase.co";
const key = "sb-abcdefghij-auth-token";
const verifierKey = key + "-code-verifier";
const credentials = { email: "asha@example.com", password: "example-password" };
const session = {
  access_token: "sample-access",
  refresh_token: "sample-refresh",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: {
    id: "sample-user",
    aud: "authenticated",
    role: "authenticated",
    email: credentials.email,
    app_metadata: { provider: "email" },
    user_metadata: { locale: "en" },
    identities: [],
    created_at: "2026-10-01T00:00:00Z",
  },
};

const requests: Request[] = [];
const clients: (typeof import("./supabase").supabase.auth)[] = [];

async function loadClient(url = host) {
  vi.resetModules();
  vi.stubEnv("VITE_SUPABASE_URL", url);
  const { supabase } = await import("./supabase");
  clients.push(supabase.auth);
  return supabase.auth;
}

function stored(name = key): unknown {
  return JSON.parse(localStorage.getItem(name) ?? "null");
}

beforeEach(() => {
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "sample-key");
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    requests.push(request);
    switch (new URL(request.url).pathname) {
      case "/auth/v1/token":
        return Response.json(session);
      case "/auth/v1/signup":
      case "/auth/v1/user":
        return Response.json(session.user);
      case "/auth/v1/recover":
      case "/auth/v1/logout":
        return Response.json({});
      default:
        return Response.json({}, { status: 400 });
    }
  });
});

afterEach(async () => {
  for (const client of clients.splice(0)) await client.dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
  history.replaceState(null, "", "/");
  localStorage.clear();
  requests.length = 0;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("loading the client rejects an empty anon key", async () => {
  vi.stubEnv("VITE_SUPABASE_ANON_KEY", "");
  await expect(loadClient()).rejects.toThrow(new Error("supabaseKey is required."));
});

test.each([
  [host, key],
  [host + "/", key],
  ["http://localhost:54321", "sb-localhost-auth-token"],
  ["http://127.0.0.1:54321", "sb-127-auth-token"],
  ["https://login.example.com", "sb-login-auth-token"],
])("password sign-in at %s stores the full session under %s", async (url, storageKey) => {
  const auth = await loadClient(url);
  expect((await auth.signInWithPassword(credentials)).error).toBeNull();
  expect(requests).toHaveLength(1);
  const [request] = requests;
  expect(request?.method).toBe("POST");
  expect(request?.url).toBe(new URL("/auth/v1/token?grant_type=password", url).href);
  expect(request?.headers.get("apikey")).toBe("sample-key");
  expect(request?.headers.get("Authorization")).toBe("Bearer sample-key");
  expect(await request?.json()).toMatchObject(credentials);
  expect(stored(storageKey)).toStrictEqual(session);
});

async function checkExchange(code: string, verifier: string) {
  const request = requests.at(-1);
  expect(request?.url).toBe(host + "/auth/v1/token?grant_type=pkce");
  expect(request?.method).toBe("POST");
  expect(await request?.json()).toMatchObject({ auth_code: code, code_verifier: verifier });
  expect(stored()).toStrictEqual(session);
  expect(stored(verifierKey)).toBeNull();
}

test("email confirmation exchanges the verifier saved at sign-up on page load", async () => {
  const auth = await loadClient();
  expect((await auth.signUp(credentials)).error).toBeNull();
  expect(requests[0]?.url).toBe(host + "/auth/v1/signup");
  expect(await requests[0]?.json()).toMatchObject({
    ...credentials,
    code_challenge_method: "s256",
  });
  const verifier = stored(verifierKey);
  expect(verifier).toEqual(expect.any(String));
  expect(stored()).toBeNull();
  history.replaceState(null, "", "/?code=confirm");
  const callback = await loadClient();
  await callback.getSession();
  await checkExchange("confirm", String(verifier));
});

test("a reset link restores a recovery session for the password update", async () => {
  const auth = await loadClient();
  expect((await auth.resetPasswordForEmail(credentials.email)).error).toBeNull();
  const verifier = String(stored(verifierKey));
  expect(verifier).toMatch(/^.+\/recovery$/);
  history.replaceState(null, "", "/reset-password?code=reset");
  const callback = await loadClient();
  const listener = vi.fn();
  callback.onAuthStateChange(listener);
  await callback.getSession();
  await checkExchange("reset", verifier.replace("/recovery", ""));
  expect(listener).toHaveBeenCalledWith("PASSWORD_RECOVERY", session);
  const password = "updated-password";
  expect((await callback.updateUser({ password })).error).toBeNull();
  const request = requests.at(-1);
  expect(request?.url).toBe(host + "/auth/v1/user");
  expect(request?.method).toBe("PUT");
  expect(request?.headers.get("Authorization")).toBe("Bearer sample-access");
  expect(await request?.json()).toMatchObject({ password });
});

test.each([location.origin, "me.theyashgupta.mediwise:", "me.theyashgupta.mediwise.test:"])(
  "Google sign-in uses S256 and exchanges the callback code for %s",
  async (origin) => {
    const auth = await loadClient();
    const path = "/auth/callback?next=%2Freports";
    const redirectTo = origin === location.origin ? origin + path : origin + "/" + path;
    const { data } = await auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo, skipBrowserRedirect: true },
    });
    const url = new URL(String(data.url));
    expect(url.origin + url.pathname).toBe(host + "/auth/v1/authorize");
    expect(url.searchParams.get("provider")).toBe("google");
    expect(url.searchParams.get("redirect_to")).toBe(redirectTo);
    expect(url.searchParams.get("code_challenge_method")).toBe("s256");
    const verifier = String(stored(verifierKey));
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
    expect(url.searchParams.get("code_challenge")).toBe(Buffer.from(digest).toString("base64url"));
    history.replaceState(null, "", path + "&code=google");
    const callback = await loadClient();
    await callback.getSession();
    await checkExchange("google", verifier);
  },
);

test("a manually stored session loads without a request", async () => {
  localStorage.setItem(key, JSON.stringify(session));
  const auth = await loadClient();
  expect((await auth.getSession()).data.session).toStrictEqual(session);
  expect(requests).toHaveLength(0);
});

test.each([80, -10])("a session with %i seconds left refreshes on load", async (seconds) => {
  const old = {
    ...session,
    access_token: "old-access",
    refresh_token: "old-refresh",
    expires_at: Math.floor(Date.now() / 1000) + seconds,
  };
  localStorage.setItem(key, JSON.stringify(old));
  const auth = await loadClient();
  await auth.initialize();
  expect(requests).toHaveLength(1);
  expect(requests[0]?.url).toBe(host + "/auth/v1/token?grant_type=refresh_token");
  expect(requests[0]?.headers.get("apikey")).toBe("sample-key");
  expect(await requests[0]?.json()).toMatchObject({ refresh_token: "old-refresh" });
  expect(stored()).toStrictEqual(session);
});

test("tabs share refresh and local sign-out on the session channel", async ({ onTestFinished }) => {
  const channel = new BroadcastChannel(key);
  onTestFinished(() => channel.close());
  const messages = vi.fn();
  channel.onmessage = (message) => messages(message.data);
  localStorage.setItem(key, JSON.stringify({ ...session, access_token: "old-access" }));
  const first = await loadClient();
  const second = await loadClient();
  await Promise.all([first.initialize(), second.initialize()]);
  const listener = vi.fn();
  second.onAuthStateChange(listener);
  await first.refreshSession();
  await vi.waitFor(() => expect(listener).toHaveBeenCalledWith("TOKEN_REFRESHED", session));
  await vi.waitFor(() =>
    expect(messages).toHaveBeenCalledWith({ event: "TOKEN_REFRESHED", session }),
  );
  localStorage.setItem(verifierKey, JSON.stringify("pending"));
  expect((await first.signOut({ scope: "local" })).error).toBeNull();
  expect(requests.at(-1)?.url).toBe(host + "/auth/v1/logout?scope=local");
  expect(stored()).toBeNull();
  expect(stored(verifierKey)).toBeNull();
  await vi.waitFor(() => expect(listener).toHaveBeenCalledWith("SIGNED_OUT", null));
});

async function prepareSignOut() {
  vi.useFakeTimers();
  const auth = await loadClient();
  await auth.initialize();
  const listener = vi.fn();
  auth.onAuthStateChange(listener);
  await vi.advanceTimersByTimeAsync(0);
  listener.mockClear();
  return { auth, listener };
}

function sessionKeys() {
  return Object.keys(localStorage).filter((name) => name.startsWith(key));
}

test.each([
  { seconds: 3600, reply: 204 },
  { seconds: 3600, reply: 401 },
  { seconds: 3600, reply: 403 },
  { seconds: 3600, reply: 500 },
  { seconds: 3600, reply: 503 },
  { seconds: 3600, reply: "throws" },
  { seconds: 3600, reply: "stalled" },
  { seconds: -10, reply: 200 },
  { seconds: -10, reply: 400 },
  { seconds: -10, reply: 401 },
  { seconds: -10, reply: 500 },
  { seconds: -10, reply: 503 },
  { seconds: -10, reply: "throws" },
  { seconds: 80, reply: "throws" },
  { seconds: -10, reply: "offline" },
  { seconds: null, reply: "missing session" },
  { seconds: null, reply: "invalid JSON" },
])(
  "device sign-out clears storage immediately ($seconds seconds left, $reply)",
  async ({ seconds, reply }) => {
    const { auth, listener } = await prepareSignOut();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(reply !== "offline");
    const keysAtRequest: string[][] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(new Request(input, init));
      keysAtRequest.push(sessionKeys());
      if (reply === "stalled") return new Promise<Response>(() => undefined);
      if (typeof reply === "string") throw new TypeError("Failed to fetch");
      if (reply === 401 || reply === 403) {
        return Response.json({ code: "bad_jwt", message: "Expired" }, { status: reply });
      }
      return new Response(null, { status: reply });
    });

    if (seconds !== null) {
      const current = { ...session, expires_at: Math.floor(Date.now() / 1000) + seconds };
      localStorage.setItem(key, JSON.stringify(current));
      expect(stored("sb-abcdefghij-auth-token")).toStrictEqual(current);
    } else if (reply === "invalid JSON") {
      localStorage.setItem(key, "{");
    }
    localStorage.setItem(verifierKey, JSON.stringify("pending"));
    localStorage.setItem(key + "-user", JSON.stringify({ user: session.user }));

    const finished = vi.fn();
    const pending = auth.signOutThisDevice().then(finished);
    await vi.advanceTimersByTimeAsync(0);
    expect(sessionKeys()).toEqual([]);
    expect(listener).toHaveBeenCalledExactlyOnceWith("SIGNED_OUT", null);
    expect(finished).toHaveBeenCalledOnce();
    await pending;

    if (seconds === null) {
      expect(requests).toHaveLength(0);
      return;
    }
    const refresh = reply === 401 || reply === 403;
    const urls = [host + "/auth/v1/logout?scope=local"];
    if (refresh) urls.push(host + "/auth/v1/token?grant_type=refresh_token");
    expect(keysAtRequest).toEqual(urls.map(() => []));
    expect(requests.map(({ method, url }) => [method, url])).toEqual(
      urls.map((url) => ["POST", url]),
    );
    if (refresh) expect(await requests[1]?.json()).toEqual({ refresh_token: "sample-refresh" });
    expect(requests[0]?.headers.get("Authorization")).toBe("Bearer sample-access");
  },
);

test.each([503, "throws"])(
  "plain local sign-out preserves the expired session on refresh failure (%s)",
  async (reply) => {
    const { auth, listener } = await prepareSignOut();
    const expired = { ...session, expires_at: Math.floor(Date.now() / 1000) - 10 };
    localStorage.setItem(key, JSON.stringify(expired));
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push(new Request(input, init));
      if (reply === "throws") throw new TypeError("Failed to fetch");
      return Response.json({ message: "Unavailable" }, { status: 503 });
    });

    const pending = auth.signOut({ scope: "local" });
    await vi.advanceTimersByTimeAsync(26_000);
    await pending;
    expect(requests[0]?.url).toBe(host + "/auth/v1/token?grant_type=refresh_token");
    expect(stored("sb-abcdefghij-auth-token")).toStrictEqual(expired);
    expect(listener).not.toHaveBeenCalledWith("SIGNED_OUT", null);
  },
);

test("plain local sign-out emits SIGNED_OUT once on a rejected refresh", async () => {
  const { auth, listener } = await prepareSignOut();
  const expired = { ...session, expires_at: Math.floor(Date.now() / 1000) - 10 };
  localStorage.setItem(key, JSON.stringify(expired));
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push(new Request(input, init));
    return Response.json({ message: "Invalid refresh token" }, { status: 400 });
  });

  const { error } = await auth.signOut({ scope: "local" });
  expect(requests.map(({ method, url }) => [method, url])).toEqual([
    ["POST", host + "/auth/v1/token?grant_type=refresh_token"],
  ]);
  expect(listener).toHaveBeenCalledExactlyOnceWith("SIGNED_OUT", null);
  expect(stored()).toBeNull();
  expect(error?.status).toBe(400);
});

test("local sign-out clears an expired session despite cached session_not_found", async () => {
  const { auth, listener } = await prepareSignOut();
  const expiring = { ...session, expires_at: Math.floor(Date.now() / 1000) + 30 };
  localStorage.setItem(key, JSON.stringify(expiring));
  vi.stubGlobal("fetch", async () =>
    Response.json(
      { code: "session_not_found", message: "Session not found" },
      { status: 400, headers: { "X-Supabase-Api-Version": "2024-01-01" } },
    ),
  );

  await auth.getSession();
  await vi.advanceTimersByTimeAsync(31_000);
  expect(stored()).toStrictEqual(expiring);
  await auth.signOut({ scope: "local" });
  expect(stored()).toBeNull();
  expect(listener).toHaveBeenCalledExactlyOnceWith("SIGNED_OUT", null);
});

test("signing out other sessions keeps this browser signed in", async () => {
  const auth = await loadClient();
  await auth.signInWithPassword(credentials);
  expect(stored()).toStrictEqual(session);
  expect((await auth.signOut({ scope: "others" })).error).toBeNull();
  expect(requests.at(-1)?.url).toBe(host + "/auth/v1/logout?scope=others");
  expect(stored()).toStrictEqual(session);
});

const updatedUser = { ...session.user, user_metadata: { locale: "hi" } };
const freshSession = { ...session, access_token: "fresh-access", refresh_token: "fresh-refresh" };
const otherSession = {
  ...session,
  access_token: "other-access",
  refresh_token: "other-refresh",
  user: { ...session.user, id: "other-user", email: "ravi@example.com" },
};

function pauseResponse() {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { pending, release };
}

async function startUpdate({ expired = false, initial = session } = {}) {
  const { auth, listener } = await prepareSignOut();
  const current = expired
    ? { ...initial, expires_at: Math.floor(Date.now() / 1000) - 10 }
    : initial;
  localStorage.setItem(key, JSON.stringify(current));
  const response = pauseResponse();
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    requests.push(request);
    const url = new URL(request.url);
    if (request.method === "PUT" && url.pathname === "/auth/v1/user") {
      await response.pending;
      return Response.json(updatedUser);
    }
    if (url.pathname === "/auth/v1/recover") return Response.json({});
    if (url.pathname === "/auth/v1/token") {
      if (url.searchParams.get("grant_type") === "pkce") return Response.json(session);
      const password = url.searchParams.get("grant_type") === "password";
      return Response.json(password ? otherSession : freshSession);
    }
    if (url.pathname === "/auth/v1/logout") return new Response(null, { status: 204 });
    return new Response(null, { status: 400 });
  });

  const update = auth.updateUser({ data: updatedUser.user_metadata });
  await vi.advanceTimersByTimeAsync(0);
  const put = requests.at(-1);
  expect(put?.method).toBe("PUT");
  expect(put?.url).toBe(host + "/auth/v1/user");
  if (expired) {
    expect(requests[0]?.url).toBe(host + "/auth/v1/token?grant_type=refresh_token");
    expect(put?.headers.get("Authorization")).toBe("Bearer fresh-access");
  }
  function finishUpdate() {
    response.release();
    return update;
  }
  return { auth, listener, finishUpdate };
}

test.each([
  { action: "this tab signs out", anotherTab: false, expired: false },
  { action: "another tab signs out", anotherTab: true, expired: false },
  { action: "sign-out follows an expired token refresh", anotherTab: false, expired: true },
])("a pending update cannot restore the session when $action", async ({ anotherTab, expired }) => {
  const { auth, listener, finishUpdate } = await startUpdate({ expired });
  const signingOut = anotherTab ? await loadClient() : auth;
  await signingOut.initialize();
  await signingOut.signOutThisDevice();
  await vi.waitFor(() => expect(listener).toHaveBeenCalledWith("SIGNED_OUT", null));
  expect(localStorage.getItem(key)).toBeNull();
  await finishUpdate();

  const calls = listener.mock.calls;
  const index = calls.findIndex(([event]) => event === "SIGNED_OUT");
  expect.soft(localStorage.getItem(key)).toBeNull();
  expect.soft((await auth.getSession()).data.session).toBeNull();
  expect(calls.slice(index + 1).filter(([, value]) => value !== null)).toEqual([]);
});

test("a reset link still works when an earlier update finishes after sign-out", async () => {
  const { auth, finishUpdate } = await startUpdate();
  await auth.signOutThisDevice();
  expect((await auth.resetPasswordForEmail(credentials.email)).error).toBeNull();
  const verifier = String(stored(verifierKey));
  expect(verifier).toMatch(/^.+\/recovery$/);
  expect((await finishUpdate()).error?.name).toBe("AuthSessionMissingError");

  history.replaceState(null, "", "/reset-password?code=reset");
  const callback = await loadClient();
  expect((await callback.getSession()).data.session).toStrictEqual(session);
  await checkExchange("reset", verifier.replace("/recovery", ""));
});

test("a pending update leaves an unreadable session untouched", async () => {
  const { listener, finishUpdate } = await startUpdate();
  localStorage.setItem(key, "{");
  const result = await finishUpdate();
  expect(result.error?.name).toBe("AuthSessionMissingError");
  expect(localStorage.getItem(key)).toBe("{");
  expect(listener).not.toHaveBeenCalledWith("USER_UPDATED", expect.anything());
});

test("a pending update leaves a different account signed in", async () => {
  const { auth, listener, finishUpdate } = await startUpdate();
  await auth.signOutThisDevice();
  const result = await auth.signInWithPassword({ ...credentials, email: otherSession.user.email });
  expect(result.error).toBeNull();
  expect(stored()).toStrictEqual(otherSession);
  await finishUpdate();
  expect.soft(stored()).toStrictEqual(otherSession);
  expect(listener.mock.lastCall?.[1]).toStrictEqual(otherSession);
});

test("a user update saves the new user and emits USER_UPDATED", async () => {
  const { listener, finishUpdate } = await startUpdate();
  expect((await finishUpdate()).error).toBeNull();
  const updated = { ...session, user: updatedUser };
  expect(stored()).toStrictEqual(updated);
  expect(listener).toHaveBeenCalledWith("USER_UPDATED", updated);
});

test("a pending update keeps the refreshed session without restoring provider tokens", async () => {
  const initial = {
    ...session,
    provider_token: "sample-provider-access",
    provider_refresh_token: "sample-provider-refresh",
  };
  const { auth, listener, finishUpdate } = await startUpdate({ initial });
  expect((await auth.refreshSession()).error).toBeNull();
  expect(stored()).toStrictEqual(freshSession);
  const result = await finishUpdate();
  expect(result.error).toBeNull();
  expect(result.data.user).toStrictEqual(updatedUser);
  const updated = { ...freshSession, user: updatedUser };
  expect(stored()).toStrictEqual(updated);
  expect(listener).toHaveBeenCalledWith("USER_UPDATED", updated);
});

test.each([401, 403, 503])(
  "device sign-out refreshes only if the server rejects the bearer with an auth error (%i)",
  async (status) => {
    const { auth, listener } = await prepareSignOut();
    const expired = { ...session, expires_at: Math.floor(Date.now() / 1000) - 10 };
    localStorage.setItem(key, JSON.stringify(expired));
    const response = pauseResponse();
    const keysAtRequest: string[][] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      requests.push(request);
      keysAtRequest.push(sessionKeys());
      await response.pending;
      const url = new URL(request.url);
      if (url.pathname === "/auth/v1/token") return Response.json(freshSession);
      if (request.method === "POST" && url.pathname === "/auth/v1/logout") {
        if (request.headers.get("Authorization") === "Bearer fresh-access") {
          return new Response(null, { status: 204 });
        }
        return Response.json({ code: "bad_jwt", message: "Expired" }, { status });
      }
      return new Response(null, { status: 400 });
    });

    const finished = vi.fn();
    const signOut = auth.signOutThisDevice().then(finished);
    await vi.advanceTimersByTimeAsync(0);
    expect(keysAtRequest).toEqual([[]]);
    expect(finished).toHaveBeenCalledOnce();
    expect(sessionKeys()).toEqual([]);
    response.release();
    await signOut;
    await vi.advanceTimersByTimeAsync(0);

    for (const keys of keysAtRequest) expect(keys).toEqual([]);
    expect(sessionKeys()).toEqual([]);
    expect(listener).toHaveBeenCalledExactlyOnceWith("SIGNED_OUT", null);
    const logout = host + "/auth/v1/logout?scope=local";
    const refresh = host + "/auth/v1/token?grant_type=refresh_token";
    expect(requests.map((request) => request.url)).toEqual(
      status === 503 ? [logout] : [logout, refresh, logout],
    );
    expect(requests[0]?.headers.get("Authorization")).toBe("Bearer sample-access");
    if (status === 503) return;
    expect(await requests[1]?.json()).toEqual({ refresh_token: "sample-refresh" });
    expect(requests[2]?.method).toBe("POST");
    expect(requests[2]?.headers.get("Authorization")).toBe("Bearer fresh-access");
  },
);
