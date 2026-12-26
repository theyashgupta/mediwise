import type Anthropic from "@anthropic-ai/sdk";
import { tryGetContext } from "hono/context-storage";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHmac } from "node:crypto";
import { env } from "../config/env.js";
import type { AuthEnv } from "../middleware/auth.js";

export const claudeUser = new AsyncLocalStorage<string>();

/**
 * Workers lack a request, so use their job context for Anthropic abuse attribution.
 *
 * @remarks
 * Send only a salted HMAC of the user ID. Omit attribution without a salt because known IDs can be hashed for
 * comparison.
 */
export function claudeMetadata(): Anthropic.Metadata | undefined {
  const userId = claudeUser.getStore() ?? tryGetContext<AuthEnv>()?.var.userId;
  if (!userId || !env.ANTHROPIC_USER_SALT) return undefined;
  return { user_id: createHmac("sha256", env.ANTHROPIC_USER_SALT).update(userId).digest("hex") };
}
