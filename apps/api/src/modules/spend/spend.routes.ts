import { Hono } from "hono";
import { requireAdmin } from "../../middleware/admin.js";
import type { AuthEnv } from "../../middleware/auth.js";
import { getSpendSummary } from "./spend.service.js";

export const spendRoutes = new Hono<AuthEnv>().get("/spend", async (c) => {
  return requireAdmin(c) ?? c.json(await getSpendSummary());
});
