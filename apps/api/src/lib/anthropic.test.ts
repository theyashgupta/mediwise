import { afterEach, assert, expect, test, vi } from "vitest";

const message = {
  id: "msg_test",
  type: "message",
  role: "assistant",
  usage: { input_tokens: 5, output_tokens: 1 },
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
  { status: 500, attempts: 1, billed: true },
  { status: 501, attempts: 1, billed: true },
  { status: 502, attempts: 1, billed: true },
  { status: 503, attempts: 1, billed: true },
  { status: 504, attempts: 1, billed: true },
  { status: 520, attempts: 1, billed: true },
  { status: 522, attempts: 1, billed: true },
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

test.each([
  {
    kind: "empty body",
    response: new Response(null, {
      headers: { "content-type": "application/json", "content-length": "0" },
    }),
  },
  { kind: "non-JSON content type", response: new Response("Unavailable") },
  {
    kind: "broken JSON",
    response: new Response("{", { headers: { "content-type": "application/json" } }),
  },
  { kind: "missing usage", response: Response.json({ ...message, usage: undefined }) },
])("HTTP 200 with $kind takes one attempt and may be billed", async ({ response }) => {
  const { fetch, create, expectBilling } = await setup();
  fetch.mockResolvedValueOnce(response);

  const call = create();
  await expect(call).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
  expectBilling(await call.catch((error: unknown) => error), true);
});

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
  ...[
    "UNABLE_TO_GET_ISSUER_CERT",
    "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    "SELF_SIGNED_CERT_IN_CHAIN",
    "CERT_HAS_EXPIRED",
    "CERT_NOT_YET_VALID",
    "CERT_SIGNATURE_FAILURE",
    "CERT_CHAIN_TOO_LONG",
    "CERT_REVOKED",
    "CERT_UNTRUSTED",
    "CERT_REJECTED",
    "INVALID_CA",
    "PATH_LENGTH_EXCEEDED",
    "INVALID_PURPOSE",
    "HOSTNAME_MISMATCH",
    "ERR_TLS_CERT_ALTNAME_INVALID",
  ].map((code) => failureCase(Object.assign(new Error(code), { code }), 3, false)),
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
  ...[
    "ECONNRESET",
    "EPIPE",
    "ERR_SSL_DECRYPTION_FAILED_OR_BAD_RECORD_MAC",
    "UND_ERR_SOCKET",
    "UNKNOWN",
  ].map((code) => failureCase(Object.assign(new Error(code), { code }), 1, true)),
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
