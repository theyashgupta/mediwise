import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { problem } from "../../common/problem.js";
import { idParamsSchema, validate } from "../../common/validate.js";
import { env } from "../../config/env.js";
import type { AuthEnv } from "../../middleware/auth.js";
import { askQuestionSchema } from "./assistant.schemas.js";
import { askQuestion, clearQuestions, flagQuestion, listQuestions } from "./assistant.service.js";

/** Scope the feature switch per route because profile routes share the same mount. */
export const assistantEnabled = createMiddleware<AuthEnv>(async (c, next) => {
  if (!env.ASSISTANT_ENABLED) return problem(c, 404, "Not Found");
  await next();
});

export const profileQuestionsRoutes = new Hono<AuthEnv>()
  .post(
    "/:id/questions",
    assistantEnabled,
    validate("param", idParamsSchema),
    validate("json", askQuestionSchema),
    async (c) =>
      c.json(await askQuestion(c.var.userId, c.req.valid("param").id, c.req.valid("json")), 201),
  )
  .get("/:id/questions", assistantEnabled, validate("param", idParamsSchema), async (c) =>
    c.json(await listQuestions(c.var.userId, c.req.valid("param").id)),
  )
  .delete("/:id/questions", assistantEnabled, validate("param", idParamsSchema), async (c) => {
    await clearQuestions(c.var.userId, c.req.valid("param").id);
    return c.body(null, 204);
  });

export const questionsRoutes = new Hono<AuthEnv>().post(
  "/:id/flag",
  assistantEnabled,
  validate("param", idParamsSchema),
  async (c) => c.json(await flagQuestion(c.var.userId, c.req.valid("param").id)),
);
