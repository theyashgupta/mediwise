import { tryGetContext } from "hono/context-storage";
import { logger } from "hono/logger";
import type { RequestIdVariables } from "hono/request-id";
import { env } from "../config/env.js";

const maxMessage = 500;

/** Worker logs have no request ID. */
function withRequestId(args: unknown[]) {
  const id = tryGetContext<{ Variables: RequestIdVariables }>()?.var.requestId;
  return id ? [`[${id}]`, ...args] : args;
}

/** Drizzle embeds health text and ciphertext in query parameters, so retain only SQL and database diagnostics. */
export function errorMessage(error: unknown) {
  if (!(error instanceof Error)) return String(error);
  if (!("params" in error)) return error.message;
  const [query] = error.message.split("\nparams: ");
  return error.cause instanceof Error ? `${query}: ${error.cause.message}` : query!;
}

/**
 * Share tokens grant access by themselves and must never appear in logs.
 *
 * @remarks
 * Errors can contain report text and query values, so production keeps only the name and first 500 message
 * characters.
 */
function redact(arg: unknown): unknown {
  if (typeof arg === "string") return arg.replace(/(\/share\/)[^/\s?#]+/g, "$1***");
  if (!(arg instanceof Error)) return arg;
  const message = errorMessage(arg);
  const line = redact(`${arg.name}: ${message.slice(0, maxMessage)}`);
  const stack = (arg.stack ?? "").replace(arg.message, () => message);
  return env.NODE_ENV === "production" ? line : `${line}\n${redact(stack)}`;
}

const prepare = (args: unknown[]) => withRequestId(args.map(redact));

/** Centralize console access so changing loggers touches one file. */
export const log = {
  info: (...args: unknown[]) => console.log(...prepare(args)),
  warn: (...args: unknown[]) => console.warn(...prepare(args)),
  error: (...args: unknown[]) => console.error(...prepare(args)),
};

export const requestLogger = logger((message, ...rest) => log.info(message, ...rest));
