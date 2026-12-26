import type { Context } from "hono";
import { problem } from "../common/problem.js";
import { env } from "../config/env.js";
import type { AuthEnv } from "./auth.js";

export function requireAdmin(c: Context<AuthEnv>) {
  if (!env.ADMIN_USER_ID || c.var.userId !== env.ADMIN_USER_ID) return problem(c, 404, "Not Found");
}
