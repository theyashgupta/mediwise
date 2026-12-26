import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { ProblemText } from "./problem-copy.js";

export class ClaimLostError extends Error {
  constructor(readonly reportStatus?: "done" | "missing") {
    super("The worker lost its job claim.");
    this.name = "ClaimLostError";
  }
}

export class ReadStoppedError extends Error {
  constructor(reason: "daily_limit" | "refusal" | "max_tokens") {
    const message: ProblemText =
      reason === "daily_limit"
        ? "You reached your limit for reading reports today. Try again tomorrow."
        : "We could not read this report. Upload clearer photos or a smaller PDF.";
    super(message);
    this.name = "ReadStoppedError";
  }
}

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
