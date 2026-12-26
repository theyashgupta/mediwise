import { createMiddleware } from "hono/factory";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";
import { problem } from "../common/problem.js";
import { env } from "../config/env.js";
import { isAccountDeleted } from "../db/deleted-accounts.js";
import { deleteSignIn } from "../lib/delete-sign-in.js";
import { errorMessage, log } from "./logger.js";

export type AuthEnv = { Variables: { userId: string; email: string; name?: string } };

const secret = env.SUPABASE_JWT_SECRET && new TextEncoder().encode(env.SUPABASE_JWT_SECRET);
const jwks = createRemoteJWKSet(new URL("/auth/v1/.well-known/jwks.json", env.SUPABASE_URL));

/** Legacy HS256 uses the JWT secret while ES256 and RS256 projects publish verification keys via JWKS. */
const getKey: JWTVerifyGetKey = (header, token) =>
  header.alg === "HS256" && secret ? secret : jwks(header, token);

/**
 * Allow DELETE /me after deletion so sign-in removal can retry.
 *
 * @remarks
 * Tests use DEV_USER_ID and Google supplies the name via user_metadata.
 */
export const auth = createMiddleware<AuthEnv>(async (c, next) => {
  if (env.NODE_ENV === "test") {
    c.set("userId", env.DEV_USER_ID);
    c.set("email", `${env.DEV_USER_ID}@example.com`);
    return next();
  }
  const token = c.req.header("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return problem(c, 401, "Unauthorized", "Sign in to continue.");
  const payload = await jwtVerify(token, getKey, {
    algorithms: secret ? ["HS256", "ES256", "RS256"] : ["ES256", "RS256"],
    audience: "authenticated",
    issuer: new URL("/auth/v1", env.SUPABASE_URL).href,
  }).then(
    (result) => result.payload,
    () => undefined,
  );
  if (!payload?.sub)
    return problem(c, 401, "Unauthorized", "Your session is not valid. Sign in again.");
  if (c.req.method !== "DELETE" || c.req.path !== "/me") {
    const deleted = await isAccountDeleted(payload.sub).catch((error: unknown) => {
      log.error("Account deletion lookup failed", errorMessage(error));
      return undefined;
    });
    if (deleted === undefined)
      return problem(
        c,
        503,
        "Service Unavailable",
        "We cannot check your session. Try again later.",
      );
    if (deleted) {
      const failure = await deleteSignIn(payload.sub);
      if (failure) log.warn("Sign-in deletion failed", failure);
      return problem(c, 401, "Unauthorized", "Your session is not valid. Sign in again.");
    }
  }
  c.set("userId", payload.sub);
  c.set("email", typeof payload.email === "string" ? payload.email : "");
  c.set("name", profileName(payload.user_metadata));
  await next();
});

function profileName(metadata: unknown) {
  if (!metadata || typeof metadata !== "object") return undefined;
  const { full_name: fullName, name } = metadata as Record<string, unknown>;
  if (typeof fullName === "string" && fullName.trim()) return fullName.trim();
  if (typeof name === "string" && name.trim()) return name.trim();
  return undefined;
}
