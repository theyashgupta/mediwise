import { healthResponseSchema } from "@mediwise/shared";
import { Hono } from "hono";
import { expect, test, vi } from "vitest";
import { handleError } from "../../common/problem.js";
import { log } from "../../middleware/logger.js";
import { healthRoutes } from "./health.routes.js";

test("GET /health returns ok with the current time", async () => {
  const res = await healthRoutes.request("/");
  expect(res.status).toBe(200);
  expect(healthResponseSchema.parse(await res.json()).status).toBe("ok");
});

const list = vi.hoisted(() => vi.fn<() => Promise<string[]>>());
vi.mock("../admin/admin.repo.js", () => ({ listAbandonedReportIds: list }));

test("read health shares a five-minute answer and hides abandoned reads and database errors", async () => {
  vi.useFakeTimers();
  const errors = vi.spyOn(log, "error").mockImplementation(() => undefined);
  try {
    const app = new Hono().route("/health", healthRoutes).onError(handleError);
    const read = () => app.request("/health/reads");
    list
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(["private-id"])
      .mockRejectedValueOnce(new Error("private error"))
      .mockResolvedValueOnce([]);
    for (const res of await Promise.all([read(), read()])) {
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: "ok" });
    }
    vi.advanceTimersByTime(299_999);
    expect((await read()).status).toBe(200);
    vi.advanceTimersByTime(1);
    for (const elapsed of [0, 299_999, 1]) {
      vi.advanceTimersByTime(elapsed);
      const res = await read();
      expect(res.status).toBe(503);
      expect(res.headers.get("content-type")).toContain("application/problem+json");
      expect(await res.json()).toEqual({
        type: "about:blank",
        title: "Report reads need attention",
        status: 503,
      });
    }
    expect(list).toHaveBeenCalledTimes(3);
    expect(errors.mock.calls).toEqual([["Read health check failed: Error"]]);
    expect((await read()).status).toBe(200);
    expect(list).toHaveBeenCalledTimes(4);
    expect((await app.request("/health")).status).toBe(200);
  } finally {
    errors.mockRestore();
    vi.useRealTimers();
  }
});
