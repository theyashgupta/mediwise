import type { HealthResponse } from "@mediwise/shared";
import { AppError } from "../../common/errors.js";
import { hasAbandonedReads } from "../admin/index.js";

export function getHealth(): HealthResponse {
  return { status: "ok", time: new Date().toISOString() };
}

const cacheMs = 5 * 60_000;
let cached: { expires: number; unhealthy: Promise<boolean> } | undefined;

export async function getReadHealth() {
  const now = Date.now();
  if (!cached || now >= cached.expires) {
    cached = { expires: now + cacheMs, unhealthy: hasAbandonedReads().catch(() => true) };
  }
  if (await cached.unhealthy) throw new AppError(503, "Report reads need attention");
  return { status: "ok" } as const;
}
