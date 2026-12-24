import { reportLinkKinds } from "@mediwise/shared";
import { z } from "zod";

export const linkParamsSchema = z.object({ id: z.uuid(), linkId: z.uuid() });

export const createLinkSchema = z.object({
  reportId: z.uuid("Select a report"),
  kind: z.enum(reportLinkKinds),
});

export const linkStateSchema = z.object({ state: z.enum(["confirmed", "dismissed"]) });
