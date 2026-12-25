import { z } from "zod";

export const validateAskSearch = z.object({
  report: z.uuid().optional().catch(undefined),
  q: z
    .string()
    .transform((q) => q.slice(0, 500) || undefined)
    .optional()
    .catch(undefined),
});
