import type { Context, ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { log } from "../middleware/logger.js";
import { AppError } from "./errors.js";
import { requestLocale } from "./locale.js";
import { problemText } from "./problem-copy.js";

/** All API errors share the RFC 9457 problem format. */
export function problem<S extends ContentfulStatusCode>(
  c: Context,
  status: S,
  title: string,
  detail?: string,
  extensions?: Record<string, string>,
) {
  const locale = requestLocale(c);
  return c.json(
    {
      ...extensions,
      type: "about:blank",
      title: problemText(title, locale),
      status,
      ...(detail && { detail: problemText(detail, locale) }),
    },
    status,
    {
      "Content-Type": "application/problem+json",
    },
  );
}

/** Log unknown errors internally and return a bare 500 to avoid leaking details. */
export const handleError: ErrorHandler = (err, c) => {
  if (err instanceof AppError)
    return problem(c, err.status, err.message, undefined, err.extensions);
  if (err instanceof HTTPException) return problem(c, err.status, err.message);
  log.error(err);
  return problem(c, 500, "Internal Server Error");
};
