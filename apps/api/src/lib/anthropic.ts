import Anthropic, { type APIConnectionError, type Middleware } from "@anthropic-ai/sdk";
import { env } from "../config/env.js";

type MessagesClient = {
  messages: {
    create(body: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message>;
  };
};

const noRetryStatuses = new Set([408, 504, 524]);

function isUncertainStatus(status: number) {
  return status === 408 || (status >= 500 && status !== 529);
}

const certificateErrors = new Set([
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
]);

function failedBeforeSend(cause: unknown) {
  if (typeof cause !== "object" || cause === null) return false;
  return (
    ("syscall" in cause && (cause.syscall === "connect" || cause.syscall === "getaddrinfo")) ||
    ("code" in cause &&
      typeof cause.code === "string" &&
      (cause.code === "UND_ERR_CONNECT_TIMEOUT" || certificateErrors.has(cause.code)))
  );
}

function neverSent(error: unknown) {
  const cause = error instanceof Error ? error.cause : undefined;
  if (cause instanceof AggregateError) {
    return cause.errors.length > 0 && cause.errors.every(failedBeforeSend);
  }
  return failedBeforeSend(cause);
}

class ClaudeConnectTimeout extends Anthropic.APIConnectionTimeoutError {}

class ClaudeFetchFailed extends Error {
  readonly connectionError: APIConnectionError;

  constructor(connectionError: APIConnectionError) {
    super();
    this.connectionError = connectionError;
  }
}

export function mayHaveBeenBilled(error: unknown) {
  if (error instanceof ClaudeConnectTimeout) return false;
  if (error instanceof Anthropic.APIConnectionError) return !neverSent(error.cause);
  if (error instanceof Anthropic.APIError) {
    return error.status !== undefined && isUncertainStatus(error.status);
  }
  return !(error instanceof TypeError || error instanceof Anthropic.AnthropicError);
}

function isTimeoutOrAbort(error: unknown) {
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
    const timeout =
      isTimeoutOrAbort(error) || (error instanceof Error && isTimeoutOrAbort(error.cause));
    if (neverSent(error)) {
      if (timeout) throw new ClaudeConnectTimeout({ message: "Could not connect to Claude" });
      throw error;
    }
    const failure = timeout
      ? new Anthropic.APIConnectionTimeoutError()
      : new Anthropic.APIConnectionError({ cause: error instanceof Error ? error : undefined });
    throw new ClaudeFetchFailed(failure);
  }
  if (!response.ok && !noRetryStatuses.has(response.status)) return response;

  const headers = new Headers(response.headers);
  headers.set("x-should-retry", "false");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
};

/**
 * Restore SDK connection errors after the retry decision.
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
        const request = client.messages.create(body);
        try {
          await request.asResponse();
        } catch (error) {
          if (error instanceof ClaudeFetchFailed) throw error.connectionError;
          throw error;
        }
        const message = await request.catch((cause: unknown) => {
          throw new Error("Could not read the Claude response", { cause });
        });
        if (!message?.usage) throw new Error("Claude returned no usage");
        return message;
      },
    },
  };
}

export const anthropic: MessagesClient = env.CLAUDE_STUB
  ? (await import("./anthropic-stub.js")).claudeStub
  : createClient();
