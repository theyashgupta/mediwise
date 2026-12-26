import { drizzle } from "drizzle-orm/postgres-js";
import type { ISql, TransactionSql } from "postgres";
import { connect as postgres } from "./connect.js";
import { env } from "../config/env.js";
import * as schema from "./schema.js";

const client = postgres(env.DATABASE_URL, { prepare: false, max_pipeline: 1 });
client.options.serializers[705] = String;

/** Supabase transaction pooling requires prepare off and no pipelining. OID 705 skips an extra Describe round trip. Its serializer keeps a new pool from delaying the first query for a type lookup. */
function parameter(value: unknown) {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return client.typed(String(value), 705);
  }
  return value;
}

function wrapClient<T extends ISql>(sql: T): T {
  return new Proxy(sql, {
    get(target, key) {
      const method: unknown = Reflect.get(target, key);
      if (key !== "unsafe" && key !== "begin" && key !== "savepoint") return method;
      if (typeof method !== "function") return method;

      return (...args: unknown[]) => {
        if (key === "unsafe") {
          if (Array.isArray(args[1])) args[1] = args[1].map(parameter);
        } else {
          const callback = args.at(-1);
          if (typeof callback === "function") {
            args[args.length - 1] = (tx: TransactionSql) => callback(wrapClient(tx));
          }
        }
        return Reflect.apply(method, target, args);
      };
    },
  });
}

export const db = drizzle(wrapClient(client), { schema });
