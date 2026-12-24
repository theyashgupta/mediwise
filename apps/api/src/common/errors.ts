import type { ContentfulStatusCode } from "hono/utils/http-status";

/** Services cannot import Hono, so handleError translates these failures into HTTP problems. */
export class AppError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    message: string,
    readonly extensions?: Record<string, string>,
  ) {
    super(message);
  }
}
