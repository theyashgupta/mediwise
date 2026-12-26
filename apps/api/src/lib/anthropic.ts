import Anthropic from "@anthropic-ai/sdk";
import { env } from "../config/env.js";

type MessagesClient = {
  messages: {
    create(body: Anthropic.MessageCreateParamsNonStreaming): Promise<Anthropic.Message>;
  };
};

/**
 * The 3 minute timeout keeps a stuck call inside the worker's 10 minute stale-job window.
 *
 * @remarks
 * The stub import is lazy, so production never loads the fixtures. No retry, because the cap counts 1 response.
 */
export const anthropic: MessagesClient = env.CLAUDE_STUB
  ? (await import("./anthropic-stub.js")).claudeStub
  : new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 180_000, maxRetries: 0 });
