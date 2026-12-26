import { createReportSchema, reportNoteSchema, reportTitleSchema } from "@mediwise/shared";
import { Hono } from "hono";
import { requestLocale } from "../../common/locale.js";
import { idParamsSchema, validate } from "../../common/validate.js";
import type { AuthEnv } from "../../middleware/auth.js";
import { listReportsQuerySchema, markerParamsSchema } from "./reports.schemas.js";
import {
  createReport,
  deleteReport,
  getMarkerDetail,
  getReportDetail,
  listReports,
  markReportUploaded,
  retryReport,
  setReportNote,
  setReportTitle,
  translateReport,
} from "./reports.service.js";

export const reportsRoutes = new Hono<AuthEnv>()
  .get("/", validate("query", listReportsQuerySchema), async (c) => {
    const { profileId, cursor } = c.req.valid("query");
    return c.json(await listReports(c.var.userId, profileId, cursor, requestLocale(c)));
  })
  .post("/", validate("json", createReportSchema), async (c) =>
    c.json(await createReport(c.var.userId, c.req.valid("json")), 201),
  )
  .post("/:id/uploaded", validate("param", idParamsSchema), async (c) =>
    c.json(await markReportUploaded(c.var.userId, c.req.valid("param").id, requestLocale(c))),
  )
  .post("/:id/retry", validate("param", idParamsSchema), async (c) =>
    c.json(await retryReport(c.var.userId, c.req.valid("param").id, requestLocale(c))),
  )
  .get("/:id", validate("param", idParamsSchema), async (c) =>
    c.json(await getReportDetail(c.var.userId, c.req.valid("param").id, requestLocale(c))),
  )
  .post("/:id/translation", validate("param", idParamsSchema), async (c) =>
    c.json(await translateReport(c.var.userId, c.req.valid("param").id)),
  )
  .put(
    "/:id/note",
    validate("param", idParamsSchema),
    validate("json", reportNoteSchema),
    async (c) =>
      c.json(await setReportNote(c.var.userId, c.req.valid("param").id, c.req.valid("json").note)),
  )
  .put(
    "/:id/title",
    validate("param", idParamsSchema),
    validate("json", reportTitleSchema),
    async (c) =>
      c.json(
        await setReportTitle(c.var.userId, c.req.valid("param").id, c.req.valid("json").title),
      ),
  )
  .get("/:id/markers/:markerKey", validate("param", markerParamsSchema), async (c) => {
    const { id, markerKey } = c.req.valid("param");
    return c.json(await getMarkerDetail(c.var.userId, id, markerKey, requestLocale(c)));
  })
  .delete("/:id", validate("param", idParamsSchema), async (c) => {
    await deleteReport(c.var.userId, c.req.valid("param").id);
    return c.body(null, 204);
  });
