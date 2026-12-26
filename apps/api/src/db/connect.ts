import { readFileSync } from "node:fs";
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

function migrateSsl(url: string, pgSslMode?: string): "require" | "verify-full" | { ca: string } {
  const params = new Map(new URLSearchParams(url.split("?").slice(1).join("?")));
  const rootCert = params.get("sslrootcert");
  if (rootCert && rootCert !== "system") return { ca: readFileSync(rootCert, "utf8") };

  const mode =
    params.get("sslmode") ||
    params.get("ssl") ||
    rootCert ||
    params.get("sslcert") ||
    params.get("sslkey") ||
    pgSslMode ||
    "";
  const unverified = ["", "disable", "false", "0", "no-verify"].includes(mode);
  return unverified && params.get("sslnegotiation") !== "direct" ? "require" : "verify-full";
}

export function drizzleCredentials(url: string, pgSslMode?: string) {
  if (!url) return { url };

  const { host, port, user, pass, database, connection } = postgres(url).options;
  if (isLocal(host) && !("host" in connection) && url.split("@").length <= 2) return { url };

  return {
    host: host[0]!,
    port: port[0]!,
    user,
    password: typeof pass === "string" ? pass : undefined,
    database,
    ssl: migrateSsl(url, pgSslMode),
  } as const;
}
