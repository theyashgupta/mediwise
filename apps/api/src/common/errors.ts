import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ProblemText } from "./problem-copy.js";

/** Services cannot import Hono, so handleError translates these failures into HTTP problems. */
export class AppError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    message: ProblemText,
    readonly extensions?: Record<string, string>,
  ) {
    super(message);
  }
}
