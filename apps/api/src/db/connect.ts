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

  const ssl = params.get("ssl");
  const mode =
    params.get("sslmode") ||
    rootCert ||
    params.get("sslcert") ||
    params.get("sslkey") ||
    (ssl === "0" ? "disable" : ssl) ||
    pgSslMode ||
    "";
  const unverified = ["", "disable", "no-verify"].includes(mode);
  return unverified && params.get("sslnegotiation") !== "direct" ? "require" : "verify-full";
}

export function drizzleCredentials(url: string, pgSslMode?: string) {
  if (!url) return { url };

  const { host, port, user, pass, database } = postgres(url).options;

  return {
    host: host[0]!,
    port: port[0]!,
    user,
    password: typeof pass === "string" && pass ? pass : undefined,
    database,
    ssl: isLocal(host) ? false : migrateSsl(url, pgSslMode),
  } as const;
}
