import { z } from "zod";

/** HTTP origins omit paths, but URL.origin can collapse custom schemes to "null". */
export function parseOrigins(list: string) {
  return z
    .array(
      z.url().transform((value) => {
        const url = new URL(value);
        return url.protocol === "http:" || url.protocol === "https:" ? url.origin : value;
      }),
    )
    .min(1)
    .parse(
      list
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    );
}

/** Zod omits input from issues so invalid keys stay out of startup errors. */
export const dataKeySchema = z
  .base64()
  .refine((value) => Buffer.from(value, "base64").length === 32, "must be 32 bytes in base64");

/** Ignore empty .env entries to preserve defaults and accept WEB_ORIGIN for one release only when CORS_ORIGINS is unset. */
const envSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(3001),
    CORS_ORIGINS: z.string().optional(),
    WEB_ORIGIN: z.url().optional(),
    DATABASE_URL: z.url(),
    SUPABASE_URL: z.url(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
    SUPABASE_JWT_SECRET: z.string().min(1).optional(),
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    DEV_USER_ID: z.string().min(1).default("dev-user"),
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    ANTHROPIC_USER_SALT: z.string().min(16).optional(),
    ANTHROPIC_MODEL: z.string().min(1).default("claude-sonnet-5-5"),
    ANTHROPIC_EXTRACT_MODEL: z.string().min(1).default("claude-haiku-5-5"),
    ANTHROPIC_NARRATIVE_MODEL: z.string().min(1).default("claude-haiku-5-5"),
    ANTHROPIC_FINDINGS_MODEL: z.string().min(1).default("claude-haiku-5-5"),
    ANTHROPIC_ASSISTANT_MODEL: z.string().min(1).default("claude-haiku-5-5"),
    MEDGEMMA_MODEL: z.string().optional(),
    MEDGEMMA_BASE_URL: z.string().optional(),
    MEDGEMMA_CONTEXT: z.string().optional(),
    ASSISTANT_ENABLED: z.stringbool().default(false),
    ASSISTANT_REVIEW: z.stringbool().default(false),
    RUN_WORKER: z.stringbool().default(false),
    CLAUDE_STUB: z.stringbool().default(false),
    CLAUDE_MONTHLY_CAP_CENTS: z.coerce.number().int().nonnegative().default(2000),
    CLAUDE_HARD_STOP: z.stringbool().default(false),
    ADMIN_USER_ID: z.string().min(1).optional(),
    PAYMENTS_ENABLED: z.stringbool().default(false),
    CASHFREE_APP_ID: z.string().min(1).optional(),
    CASHFREE_SECRET_KEY: z.string().min(1).optional(),
    CASHFREE_ENV: z.enum(["sandbox", "production"]).default("sandbox"),
    PAYMENTS_WEBHOOK_URL: z.url().optional(),
    CASHFREE_STUB: z.stringbool().default(false),
    DATA_KEY_V1: dataKeySchema.optional(),
    DATA_KEY_V2: dataKeySchema.optional(),
  })
  .refine(
    (e) => !e.PAYMENTS_ENABLED || (e.CASHFREE_APP_ID && e.CASHFREE_SECRET_KEY),
    "PAYMENTS_ENABLED=true needs CASHFREE_APP_ID and CASHFREE_SECRET_KEY.",
  )
  .refine(
    (e) => e.DATA_KEY_V1 || e.DATA_KEY_V2,
    "DATA_KEY_V1 is required. After a rotation DATA_KEY_V2 alone is enough.",
  )
  .refine(
    (e) => !(e.CLAUDE_STUB && e.NODE_ENV === "production"),
    "CLAUDE_STUB=true is for the e2e suite only, never in production.",
  )
  .refine(
    (e) => !(e.CASHFREE_STUB && e.NODE_ENV === "production"),
    "CASHFREE_STUB=true is for the e2e suite only, never in production.",
  )
  .transform(({ CORS_ORIGINS, WEB_ORIGIN, ...rest }) => ({
    ...rest,
    CORS_ORIGINS: parseOrigins(CORS_ORIGINS ?? WEB_ORIGIN ?? "http://localhost:5173"),
  }));

export const env = envSchema.parse(
  Object.fromEntries(
    Object.entries(process.env).filter(
      ([key, value]) => value !== "" || key.startsWith("MEDGEMMA_"),
    ),
  ),
);
