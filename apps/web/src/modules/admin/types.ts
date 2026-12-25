import type { InferRequestType, InferResponseType } from "hono/client";
import type { api } from "@/lib/api";

export type CreditFilter = InferRequestType<typeof api.admin.credits.$get>["query"];

export type CreditHistory = InferResponseType<typeof api.admin.credits.$get, 200>;
export type CreditGroup = CreditHistory["reportCredits"];

export type FailedReport = InferResponseType<
  (typeof api.admin)["failed-reports"]["$get"],
  200
>[number];
