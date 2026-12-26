import Anthropic, { type Middleware } from "@anthropic-ai/sdk";
import { env } from "../config/env.js";

type MessagesClient = {
  messages: {
    create(body: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message>;
  };
};

const forbidResendOfReceivedResponse: Middleware = async (request, next) => {
  const response = await next(request);
  if (!response.ok) return response;

  const headers = new Headers(response.headers);
  headers.set("x-should-retry", "false");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

/**
 * The 3 minute timeout keeps a stuck call inside the worker's 10 minute stale-job window.
 *
 * @remarks
 * The stub import is lazy, so production never loads the fixtures.
 */
export const anthropic: MessagesClient = env.CLAUDE_STUB
  ? (await import("./anthropic-stub.js")).claudeStub
  : new Anthropic({
      apiKey: env.ANTHROPIC_API_KEY,
      timeout: 180_000,
      middleware: [forbidResendOfReceivedResponse],
    });
