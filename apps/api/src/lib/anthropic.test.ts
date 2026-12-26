import { afterEach, assert, expect, test, vi } from "vitest";

const message = {
  id: "msg_test",
  type: "message",
  role: "assistant",
  content: [{ type: "text", text: "Hi" }],
};

async function setup(apiKey = "test-key") {
  vi.resetModules();
  vi.stubEnv("CLAUDE_STUB", "false");
  vi.stubEnv("ANTHROPIC_API_KEY", apiKey);
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal("fetch", fetch);
  const client = await import("./anthropic.js");
  const { default: Anthropic } = await import("@anthropic-ai/sdk");

  function create() {
    return client.anthropic.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 1,
      messages: [{ role: "user", content: "Hello" }],
    });
  }

  function expectBilling(error: unknown, billed: boolean) {
    expect(error).toBeInstanceOf(Error);
    assert("mayHaveBeenBilled" in client, "The Claude client must export mayHaveBeenBilled");
    assert(typeof client.mayHaveBeenBilled === "function");
    expect(client.mayHaveBeenBilled(error)).toBe(billed);
  }

  return { fetch, create, Anthropic, expectBilling };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test.each([429, 529])("the Claude client retries a %i and returns the message", async (status) => {
  const { fetch, create } = await setup();
  fetch
    .mockResolvedValueOnce(new Response(null, { status, headers: { "retry-after-ms": "1" } }))
    .mockResolvedValueOnce(Response.json(message));

  await expect(create()).resolves.toMatchObject(message);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test.each([
  new DOMException("The operation was aborted", "AbortError"),
  new DOMException("The operation timed out", "TimeoutError"),
  new TypeError("fetch failed", { cause: new Error("Headers Timeout Error") }),
])("the Claude client reports %s as a timeout after one fetch", async (error) => {
  const { fetch, create, Anthropic, expectBilling } = await setup();
  fetch.mockRejectedValueOnce(error).mockResolvedValueOnce(Response.json(message));

  const call = create();
  await expect(call).rejects.toBeInstanceOf(Anthropic.APIConnectionTimeoutError);
  expect(fetch).toHaveBeenCalledTimes(1);
  expectBilling(await call.catch((error: unknown) => error), true);
});

test.each([
  { status: 408, attempts: 1, billed: true },
  { status: 504, attempts: 1, billed: true },
  { status: 524, attempts: 1, billed: true },
  { status: 400, attempts: 1, billed: false },
  { status: 429, attempts: 3, billed: false },
  { status: 529, attempts: 3, billed: false },
])(
  "HTTP $status takes $attempts attempts (possible charge $billed)",
  async ({ status, attempts, billed }) => {
    const { fetch, create, expectBilling } = await setup();
    fetch.mockImplementation(
      async () => new Response(null, { status, headers: { "retry-after-ms": "1" } }),
    );

    const call = create();
    await expect(call).rejects.toMatchObject({ status });
    expect(fetch).toHaveBeenCalledTimes(attempts);
    expectBilling(await call.catch((error: unknown) => error), billed);
  },
);

test("the Claude client rejects without retrying when the response body fails", async () => {
  const { fetch, create, expectBilling } = await setup();
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.error(new TypeError("terminated"));
    },
  });
  fetch.mockResolvedValueOnce(
    new Response(body, {
      status: 200,
      headers: { "Content-Type": "application/json" },
    }),
  );

  const call = create();
  await expect(call).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
  expectBilling(await call.catch((error: unknown) => error), true);
});

test("the Claude client retries a connect timeout and returns the message", async () => {
  const { fetch, create } = await setup();
  const cause = Object.assign(new Error("Connect Timeout Error"), {
    name: "ConnectTimeoutError",
    code: "UND_ERR_CONNECT_TIMEOUT",
  });
  fetch
    .mockRejectedValueOnce(new TypeError("fetch failed", { cause }))
    .mockResolvedValueOnce(Response.json(message));

  await expect(create()).resolves.toMatchObject(message);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("the Claude client retries a connection error and returns the message", async () => {
  const { fetch, create } = await setup();
  fetch
    .mockRejectedValueOnce(fetchFailure("ECONNREFUSED"))
    .mockResolvedValueOnce(Response.json(message));

  await expect(create()).resolves.toMatchObject(message);
  expect(fetch).toHaveBeenCalledTimes(2);
});

function fetchFailure(code: string, syscall?: string) {
  const message = code === "UND_ERR_CONNECT_TIMEOUT" ? "Connect Timeout Error" : code;
  const cause = Object.assign(new Error(message), { code, syscall });
  return new TypeError("fetch failed", { cause });
}

test.each([
  { kind: "bare fetch failure", error: new TypeError("fetch failed"), attempts: 1, billed: true },
  { kind: "read ETIMEDOUT", error: fetchFailure("ETIMEDOUT", "read"), attempts: 1, billed: true },
  ...["ETIMEDOUT", "EADDRNOTAVAIL", "ENETDOWN"].map((code) => ({
    kind: `connect ${code}`,
    error: fetchFailure(code, "connect"),
    attempts: 3,
    billed: false,
  })),
  ...["ECONNRESET", "UND_ERR_SOCKET", "EPIPE", "UNKNOWN"].map((code) => ({
    kind: code,
    error: fetchFailure(code),
    attempts: 1,
    billed: true,
  })),
  ...[
    "UND_ERR_CONNECT_TIMEOUT",
    "ECONNREFUSED",
    "ENOTFOUND",
    "EAI_AGAIN",
    "ENETUNREACH",
    "EHOSTUNREACH",
  ].map((code) => ({ kind: code, error: fetchFailure(code), attempts: 3, billed: false })),
])(
  "$kind takes $attempts attempts (possible charge $billed)",
  async ({ error, attempts, billed }) => {
    const { fetch, create, Anthropic, expectBilling } = await setup();
    fetch.mockRejectedValue(error);

    const call = create();
    await expect(call).rejects.toBeInstanceOf(Anthropic.APIConnectionError);
    expect(fetch).toHaveBeenCalledTimes(attempts);
    expectBilling(await call.catch((error: unknown) => error), billed);
  },
);

test("an invalid API key header fails before fetch and cannot have been billed", async () => {
  const { create, fetch, expectBilling } = await setup("invalid\nkey");

  const call = create();
  await expect(call).rejects.toBeInstanceOf(TypeError);
  expect(fetch).not.toHaveBeenCalled();
  expectBilling(await call.catch((error: unknown) => error), false);
});
