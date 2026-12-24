import type { TextLocale } from "@mediwise/engine";
import type { Context } from "hono";

/** The web sends the user's choice first, so only the first tag matters, with English as fallback. */
export function requestLocale(c: Context): TextLocale {
  return c.req.header("accept-language")?.trim().toLowerCase().startsWith("hi") ? "hi" : "en";
}
