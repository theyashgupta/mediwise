import type { ValidationTargets } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";
import { requestLocale } from "./locale.js";
import { problem } from "./problem.js";

export const idParamsSchema = z.object({ id: z.uuid() });

/** Built on `hono/validator` to avoid an extra adapter package. */
export function validate<T extends keyof ValidationTargets, S extends z.ZodType>(
  target: T,
  schema: S,
) {
  return validator(target, async (value, c) => {
    const result = await schema.safeParseAsync(value);
    if (!result.success) {
      const detail = requestLocale(c) === "hi" ? undefined : z.prettifyError(result.error);
      return problem(c, 400, "Invalid request", detail);
    }
    return result.data as z.output<S>;
  });
}
