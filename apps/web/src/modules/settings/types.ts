import type { InferResponseType } from "hono/client";
import type { api } from "@/lib/api";

export type ExportFiles = NonNullable<InferResponseType<typeof api.me.export.$get, 200>["files"]>;
