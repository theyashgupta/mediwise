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

function connectTimeout() {
  return Object.assign(new Error("Connect Timeout Error"), {
    name: "ConnectTimeoutError",
    code: "UND_ERR_CONNECT_TIMEOUT",
  });
}

test("the Claude client retries a connect timeout and returns the message", async () => {
  const { fetch, create } = await setup();
  fetch
    .mockRejectedValueOnce(fetchFailure(connectTimeout()))
    .mockResolvedValueOnce(Response.json(message));

  await expect(create()).resolves.toMatchObject(message);
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("the Claude client retries a connection error and returns the message", async () => {
  const { fetch, create } = await setup();
  fetch
    .mockRejectedValueOnce(fetchFailure(systemError("ECONNREFUSED", "connect")))
    .mockResolvedValueOnce(Response.json(message));

  await expect(create()).resolves.toMatchObject(message);
  expect(fetch).toHaveBeenCalledTimes(2);
});

function systemError(code: string, syscall: string) {
  return Object.assign(new Error(`${syscall} ${code}`), { code, syscall });
}

function fetchFailure(cause: Error) {
  return new TypeError("fetch failed", { cause });
}

function failureCase(cause: Error, attempts: number, billed: boolean) {
  return { kind: cause.message, error: fetchFailure(cause), attempts, billed };
}

test.each([
  failureCase(systemError("ECONNREFUSED", "connect"), 3, false),
  failureCase(systemError("ENETUNREACH", "connect"), 3, false),
  failureCase(systemError("EHOSTUNREACH", "connect"), 3, false),
  failureCase(systemError("ENOTFOUND", "getaddrinfo"), 3, false),
  failureCase(systemError("EAI_AGAIN", "getaddrinfo"), 3, false),
  failureCase(systemError("ETIMEDOUT", "connect"), 3, false),
  failureCase(systemError("EADDRNOTAVAIL", "connect"), 3, false),
  failureCase(systemError("ENETDOWN", "connect"), 3, false),
  failureCase(connectTimeout(), 3, false),
  failureCase(
    new AggregateError(
      [systemError("ETIMEDOUT", "connect"), systemError("ECONNREFUSED", "connect")],
      "multiple failed connections",
    ),
    3,
    false,
  ),
  failureCase(systemError("EHOSTUNREACH", "read"), 1, true),
  failureCase(systemError("ENETUNREACH", "read"), 1, true),
  failureCase(systemError("ETIMEDOUT", "read"), 1, true),
  failureCase(systemError("EPIPE", "write"), 1, true),
  ...["ECONNRESET", "UND_ERR_SOCKET", "UNKNOWN"].map((code) =>
    failureCase(Object.assign(new Error(code), { code }), 1, true),
  ),
  { kind: "bare fetch failure", error: new TypeError("fetch failed"), attempts: 1, billed: true },
  failureCase(
    new AggregateError(
      [systemError("ETIMEDOUT", "connect"), systemError("EHOSTUNREACH", "read")],
      "a connection failure followed by a read failure",
    ),
    1,
    true,
  ),
  failureCase(new AggregateError([], "an empty aggregate"), 1, true),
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
