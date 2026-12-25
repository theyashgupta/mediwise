import { Hono } from "hono";
import { idParamsSchema, validate } from "../../common/validate.js";
import { requireAdmin } from "../../middleware/admin.js";
import type { AuthEnv } from "../../middleware/auth.js";
import { creditsQuerySchema } from "./admin.schemas.js";
import {
  getCreditHistory,
  listFailedReads,
  releaseAbandonedReport,
  retryFailedReport,
} from "./admin.service.js";

export const adminRoutes = new Hono<AuthEnv>()
  .use(async (c, next) => requireAdmin(c) ?? next())
  .get("/credits", validate("query", creditsQuerySchema), async (c) =>
    c.json(await getCreditHistory(c.req.valid("query"))),
  )
  .get("/failed-reports", async (c) => c.json(await listFailedReads()))
  .post("/reports/:id/retry", validate("param", idParamsSchema), async (c) => {
    await retryFailedReport(c.req.valid("param").id);
    return c.body(null, 204);
  })
  .post("/reports/:id/release", validate("param", idParamsSchema), async (c) => {
    await releaseAbandonedReport(c.req.valid("param").id);
    return c.body(null, 204);
  });
