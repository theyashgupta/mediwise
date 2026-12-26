import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import { connect, drizzleCredentials } from "./connect.js";

const remote = "postgres://test:test@db.example.com:5432/test";
const file = encodeURIComponent(import.meta.filename);

afterEach(() => {
  vi.unstubAllEnvs();
});

test.each([
  "db.example.com",
  "localhost.example.com",
  "127.0.0.1.example.com",
  "localhost:5432,db.example.com:5432",
])("the client requires TLS for %s", (host) => {
  expect(connect(`postgres://test:test@${host}/test`).options.ssl).toBe("require");
});

test.each(["localhost", "127.0.0.1", "localhost,127.0.0.1"])(
  "the client leaves TLS off by default for %s",
  (host) => {
    expect(connect(`postgres://test:test@${host}/test`).options.ssl).toBeFalsy();
  },
);

test("the client leaves TLS off when the driver resolves the host to ::1", () => {
  const options = { host: ["::1"], port: [5432] } as unknown as Parameters<typeof connect>[1];
  expect(connect(remote, options).options.ssl).toBeFalsy();
});

test("the client preserves an explicit local TLS mode", () => {
  const url = "postgres://test:test@localhost/test?sslmode=verify-full";
  expect(connect(url).options.ssl).toBe("verify-full");
});

test.each([
  ["disable", "require"],
  ["false", "require"],
  ["allow", "require"],
  ["prefer", "require"],
  ["require", "require"],
  ["verify-full", "verify-full"],
  ["verify-ca", "verify-ca"],
])("the remote client resolves sslmode=%s to %s", (mode, expected) => {
  expect(connect(`${remote}?sslmode=${mode}`).options.ssl).toBe(expected);
});

test.each(["ssl=true", "sslmode=true"])("the client keeps verification for %s", (query) => {
  expect(connect(`${remote}?${query}`).options.ssl).toBe("true");
});

test.each([
  ["?sslmode=require", "disable"],
  ["?sslmode=require", "require"],
  ["?sslmode=disable", "disable"],
  ["?sslmode=disable", "require"],
  ["", "disable"],
  ["", "require"],
])("the remote client requires TLS with query '%s' and environment mode %s", (query, mode) => {
  vi.stubEnv("PGSSLMODE", mode);
  vi.stubEnv("PGSSL", mode);
  expect(connect(remote + query).options.ssl).toBe("require");
});

test("a remote host override requires TLS and keeps prepared statements off", () => {
  const client = connect("postgres://test:test@localhost/test", {
    host: "db.example.com",
    prepare: false,
  });
  expect(client.options.ssl).toBe("require");
  expect(client.options.prepare).toBe(false);
});

test.each([true, { rejectUnauthorized: true }])("the client preserves TLS option %j", (ssl) => {
  expect(connect(remote, { ssl }).options.ssl).toEqual(ssl);
});

test("Drizzle keeps an empty URL for migration generation", () => {
  expect(drizzleCredentials("")).toStrictEqual({ url: "" });
});

test.each(["localhost", "127.0.0.1"])("Drizzle uses host credentials for %s", (host) => {
  const credentials = drizzleCredentials(`postgres://test:test@${host}:5432/test`);
  expect(credentials).toStrictEqual({
    host,
    port: 5432,
    user: "test",
    password: "test",
    database: "test",
    ssl: false,
  });
});

test("Drizzle leaves a missing local password undefined", () => {
  const credentials = drizzleCredentials("postgres://test@localhost:5432/test");
  expect(credentials).toHaveProperty("password", undefined);
});

test.each([
  "postgres://db.example.com#x@localhost,127.0.0.1/t",
  "postgres://db.example.com#@localhost/t",
  "postgres://u:p@localhost,127.0.0.1:x@db.example.com/t",
  "postgres://a:b@localhost/t?host=db.example.com",
  "postgres://a:b@localhost/t?%68ost=db.example.com",
])("Drizzle allows plaintext only for a resolved local host in %s", (url) => {
  const credentials = drizzleCredentials(url);
  expect(credentials).not.toHaveProperty("url");
  if (credentials.ssl === false) {
    expect(["localhost", "127.0.0.1", "::1"]).toContain(credentials.host);
  }
});

test("Drizzle uses decoded credentials and requires TLS for a remote database", () => {
  const url = "postgres://test%40example.com:p%2Fss%3Aword@db.example.com:6543/test";
  expect(drizzleCredentials(url)).toStrictEqual({
    host: "db.example.com",
    port: 6543,
    user: "test@example.com",
    password: "p/ss:word",
    database: "test",
    ssl: "require",
  });
});

test.each([
  ["", undefined, "require"],
  ["?sslmode=disable", undefined, "require"],
  ["?ssl=false", undefined, "verify-full"],
  ["?sslmode=false", undefined, "verify-full"],
  ["?sslmode=0", undefined, "verify-full"],
  ["?ssl=0", undefined, "require"],
  ["?ssl=0", "require", "require"],
  ["?sslmode=no-verify", undefined, "require"],
  ["?sslmode=require&sslmode=disable", undefined, "require"],
  ["", "disable", "require"],
  ["?ssl=false", "require", "verify-full"],
  ["?sslmode=disable&ssl%6Dode=require&application_name=my app", undefined, undefined],
  ["?sslmode=allow", undefined, "verify-full"],
  ["?sslmode=prefer", undefined, "verify-full"],
  ["?sslmode=require", undefined, "verify-full"],
  ["?sslmode=verify-ca", undefined, "verify-full"],
  ["?sslmode=verify-full", undefined, "verify-full"],
  ["?ssl=true", undefined, "verify-full"],
  ["?ssl=1", undefined, "verify-full"],
  ["?ssl=verify-full", undefined, "verify-full"],
  ["?%73slmode=require", undefined, "verify-full"],
  ["?sslnegotiation=direct", undefined, "verify-full"],
  ["?sslrootcert=system", undefined, "verify-full"],
  ["?application_name=a?b&sslmode=verify-full", undefined, "verify-full"],
  [`?sslcert=${file}`, undefined, "verify-full"],
  [`?sslkey=${file}`, undefined, "verify-full"],
  ["", "prefer", "verify-full"],
  ["", "require", "verify-full"],
  ["", "verify-ca", "verify-full"],
  ["", "verify-full", "verify-full"],
])("Drizzle enforces TLS for query '%s' and PGSSLMODE %s", (query, mode, expected) => {
  const credentials = drizzleCredentials(remote + query, mode);
  expect(credentials).not.toHaveProperty("url");
  if (expected === undefined) {
    expect(["require", "verify-full"]).toContain(credentials.ssl);
    return;
  }
  expect(credentials).toMatchObject({ host: "db.example.com", ssl: expected });
});

test.each(["", "&sslmode=require"])("Drizzle uses the root certificate with '%s'", (suffix) => {
  const credentials = drizzleCredentials(`${remote}?sslrootcert=${file}${suffix}`);
  expect(credentials.ssl).toStrictEqual({ ca: readFileSync(import.meta.filename, "utf8") });
});

test("Drizzle uses the first host in a multi-host URL with ports", () => {
  const url = "postgres://a:b@h1.example.com:5432,h2.example.com:5432/t";
  expect(drizzleCredentials(url).host).toBe("h1.example.com");
});
