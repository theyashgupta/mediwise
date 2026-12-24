import { z } from "zod";

export const creditsQuerySchema = z.object({
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  userId: z.string().min(1).max(100).optional(),
});

export type CreditsQuery = z.infer<typeof creditsQuerySchema>;
