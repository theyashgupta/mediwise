import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("the Claude client rejects without retrying when the response body fails", async () => {
  vi.stubEnv("CLAUDE_STUB", "false");
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  const fetch = vi.fn(async () => {
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new TypeError("terminated"));
      },
    });
    return new Response(body, {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  vi.stubGlobal("fetch", fetch);
  const { anthropic } = await import("./anthropic.js");

  await expect(
    anthropic.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 1,
      messages: [{ role: "user", content: "Hello" }],
    }),
  ).rejects.toThrow();
  expect(fetch).toHaveBeenCalledTimes(1);
});
