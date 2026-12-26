import { Hono } from "hono";
import { getHealth, getReadHealth } from "./health.service.js";

export const healthRoutes = new Hono()
  .get("/", (c) => c.json(getHealth()))
  .get("/reads", async (c) => c.json(await getReadHealth()));
