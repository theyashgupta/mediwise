import Anthropic, { type Middleware } from "@anthropic-ai/sdk";
import { env } from "../config/env.js";

type MessagesClient = {
  messages: {
    create(body: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message>;
  };
};

class ClaudeDeadlineExceeded extends Error {}

function isTimeoutOrAbort(error: unknown) {
  if (error instanceof Error && "code" in error && error.code === "UND_ERR_CONNECT_TIMEOUT") {
    return false;
  }
  return (
    (error instanceof Error && error.name === "AbortError") ||
    /timed? ?out|FetchRequestCanceledException/i.test(String(error))
  );
}

const preventResend: Middleware = async (request, next) => {
  let response: Response;
  try {
    response = await next(request);
  } catch (error) {
    if (isTimeoutOrAbort(error) || (error instanceof Error && isTimeoutOrAbort(error.cause))) {
      throw new ClaudeDeadlineExceeded();
    }
    throw error;
  }
  if (!response.ok && response.status !== 408 && response.status !== 504) return response;

  const headers = new Headers(response.headers);
  headers.set("x-should-retry", "false");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

/**
 * Restore the SDK timeout outside middleware because even a nested timeout triggers a retry.
 *
 * @remarks
 * The stub import is lazy, so production never loads the fixtures.
 */
function createClient(): MessagesClient {
  const client = new Anthropic({
    apiKey: env.ANTHROPIC_API_KEY,
    timeout: 180_000,
    middleware: [preventResend],
  });
  return {
    messages: {
      async create(body) {
        try {
          return await client.messages.create(body);
        } catch (error) {
          if (error instanceof ClaudeDeadlineExceeded) {
            throw new Anthropic.APIConnectionTimeoutError();
          }
          throw error;
        }
      },
    },
  };
}

export const anthropic: MessagesClient = env.CLAUDE_STUB
  ? (await import("./anthropic-stub.js")).claudeStub
  : createClient();
