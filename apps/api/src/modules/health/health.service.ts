import type { HealthResponse } from "@mediwise/shared";
import { AppError } from "../../common/errors.js";
import { log } from "../../middleware/logger.js";
import { hasAbandonedReads } from "../admin/index.js";

export function getHealth(): HealthResponse {
  return { status: "ok", time: new Date().toISOString() };
}

const cacheMs = 5 * 60_000;
let cached: { expires: number; unhealthy: Promise<boolean> } | undefined;

export async function getReadHealth() {
  const now = Date.now();
  if (!cached || now >= cached.expires) {
    const unhealthy: Promise<boolean> = hasAbandonedReads().catch((error: unknown) => {
      if (cached?.unhealthy === unhealthy) cached = undefined;
      const name = error instanceof Error ? error.name : "Unknown";
      log.error(`Read health check failed: ${name}`);
      return true;
    });
    cached = { expires: now + cacheMs, unhealthy };
  }
  if (await cached.unhealthy) throw new AppError(503, "Report reads need attention");
  return { status: "ok" } as const;
}
