import postgres from "postgres";

const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);

function isLocal(hosts: string[]) {
  return hosts.length > 0 && hosts.every((host) => localHosts.has(host));
}

function remoteSsl(ssl: boolean | string | object | undefined) {
  if (
    ssl === false ||
    ssl === undefined ||
    ssl === "" ||
    ssl === "disable" ||
    ssl === "false" ||
    ssl === "require" ||
    ssl === "allow" ||
    ssl === "prefer"
  ) {
    return "require";
  }
  return ssl;
}

/**
 * Require TLS for every non-local database connection.
 *
 * @remarks
 * TLS must not depend on the URL or PGSSLMODE.
 * The "require" mode encrypts traffic without verifying the certificate.
 */
export function connect(url: string, options?: Parameters<typeof postgres>[1]) {
  const client = postgres(url, options);
  const { host, ssl } = client.options;
  if (isLocal(host) || remoteSsl(ssl) === ssl) return client;

  return postgres(url, { ...options, ssl: "require" });
}

/**
 * Use host credentials for remote migrations.
 *
 * @remarks
 * Drizzle Kit ignores `ssl` beside `url`.
 */
export function drizzleCredentials(url: string) {
  if (!url) return { url };

  const { host, port, user, pass, database, ssl } = postgres(url).options;
  if (isLocal(host)) return { url };

  const mode = remoteSsl(ssl);
  return {
    host: host[0]!,
    port: port[0]!,
    user,
    password: typeof pass === "string" ? pass : undefined,
    database,
    ssl: typeof mode === "string" && mode !== "require" ? "verify-full" : mode,
  } as const;
}
