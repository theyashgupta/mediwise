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

  function create() {
    return anthropic.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 1,
      messages: [{ role: "user", content: "Hello" }],
    });
  }

  return { fetch, create };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("the Claude client retries a 429 and returns the message", async () => {
  const { fetch, create } = await setup();
  fetch
    .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "retry-after-ms": "1" } }))
    .mockResolvedValueOnce(Response.json(message));

  await expect(create()).resolves.toMatchObject(message);
  expect(fetch).toHaveBeenCalledTimes(2);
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

test("the Claude client retries a connection error and returns the message", async () => {
  const { fetch, create } = await setup();
  fetch
    .mockRejectedValueOnce(new TypeError("fetch failed"))
    .mockResolvedValueOnce(Response.json(message));

  await expect(create()).resolves.toMatchObject(message);
  expect(fetch).toHaveBeenCalledTimes(2);
});
