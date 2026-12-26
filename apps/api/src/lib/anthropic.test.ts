import { afterEach, expect, test, vi } from "vitest";

const message = {
  id: "msg_test",
  type: "message",
  role: "assistant",
  content: [{ type: "text", text: "Hi" }],
};

async function setup() {
  vi.resetModules();
  vi.stubEnv("CLAUDE_STUB", "false");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  const fetch = vi.fn<typeof globalThis.fetch>();
  vi.stubGlobal("fetch", fetch);
  const { anthropic } = await import("./anthropic.js");
  const { default: Anthropic } = await import("@anthropic-ai/sdk");

  function create() {
    return anthropic.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 1,
      messages: [{ role: "user", content: "Hello" }],
    });
  }

  return { fetch, create, Anthropic };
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
  const { fetch, create, Anthropic } = await setup();
  fetch.mockRejectedValueOnce(error).mockResolvedValueOnce(Response.json(message));

  await expect(create()).rejects.toBeInstanceOf(Anthropic.APIConnectionTimeoutError);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test.each([408, 504, 524])("the Claude client does not resend after HTTP %i", async (status) => {
  const { fetch, create } = await setup();
  fetch
    .mockResolvedValueOnce(new Response(null, { status, headers: { "retry-after-ms": "1" } }))
    .mockResolvedValueOnce(Response.json(message));

  await expect(create()).rejects.toMatchObject({ status });
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("the Claude client rejects without retrying when the response body fails", async () => {
  const { fetch, create } = await setup();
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

  await expect(create()).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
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
    .mockRejectedValueOnce(new TypeError("fetch failed"))
    .mockResolvedValueOnce(Response.json(message));

  await expect(create()).resolves.toMatchObject(message);
  expect(fetch).toHaveBeenCalledTimes(2);
});
