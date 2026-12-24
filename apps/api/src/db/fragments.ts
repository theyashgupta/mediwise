import { and, eq, sql } from "drizzle-orm";
import { profiles, reports } from "./schema.js";

export const visitDate = sql<string>`coalesce(${reports.collectedAt}, ${reports.createdAt}::date)::text`;

export const doneReportsOf = (ownerUserId: string, profileId: string) =>
  and(
    eq(profiles.ownerUserId, ownerUserId),
    eq(reports.profileId, profileId),
    eq(reports.status, "done"),
  );

export const isSelfOf = (ownerUserId: string) =>
  and(eq(profiles.ownerUserId, ownerUserId), eq(profiles.isSelf, true));
