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

export function connect(url: string, options?: Parameters<typeof postgres>[1]) {
  const client = postgres(url, options);
  const { host, ssl } = client.options;
  if (isLocal(host) || remoteSsl(ssl) === ssl) return client;

  return postgres(url, { ...options, ssl: "require" });
}

function pgUsesTls(url: string, pgSslMode?: string) {
  const params = new Map(new URL(url, "postgres://base").searchParams);
  const mode = params.get("sslmode");
  if (mode) return mode !== "disable";
  if (params.get("sslrootcert") || params.get("sslcert") || params.get("sslkey")) return true;

  const ssl = params.get("ssl");
  if (ssl !== undefined) return ssl === "true" || ssl === "1" || ssl === "no-verify";
  return ["prefer", "require", "verify-ca", "verify-full", "no-verify"].includes(pgSslMode ?? "");
}

export function drizzleCredentials(url: string, pgSslMode?: string) {
  if (!url) return { url };

  const { host, port, user, pass, database, connection } = postgres(url).options;
  if (isLocal(host) && !("host" in connection)) return { url };
  if (pgUsesTls(url, pgSslMode)) return { url };

  return {
    host: host[0]!,
    port: port[0]!,
    user,
    password: typeof pass === "string" ? pass : undefined,
    database,
    ssl: "require",
  } as const;
}
