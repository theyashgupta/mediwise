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

test.each(["", "postgres://test:test@localhost/test"])("Drizzle keeps the URL %s", (url) => {
  expect(drizzleCredentials(url)).toStrictEqual({ url });
});

test.each(["?host=", "?%68ost="])(
  "Drizzle requires TLS when a local URL has a %s override",
  (query) => {
    const credentials = drizzleCredentials(`postgres://a:b@localhost/t${query}db.example.com`);
    expect(credentials).not.toHaveProperty("url");
    expect(credentials.ssl).toBe("require");
  },
);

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
  "?sslmode=allow",
  "?sslmode=prefer",
  "?sslmode=require",
  "?sslmode=verify-ca",
  "?sslmode=verify-full",
  "?sslmode=no-verify",
  "?ssl=true",
  "?ssl=1",
  "?ssl=no-verify",
  `?sslrootcert=${file}`,
  `?sslcert=${file}`,
  `?sslkey=${file}`,
  "?%73slmode=require",
  "?sslmode=disable&sslmode=require",
  `?sslmode=&sslrootcert=${file}&ssl=false`,
])("Drizzle keeps the remote URL when pg enables TLS for %s", (query) => {
  const url = remote + query;
  expect(drizzleCredentials(url)).toStrictEqual({ url });
});

test.each(["prefer", "require", "verify-ca", "verify-full", "no-verify"])(
  "Drizzle keeps the remote URL when PGSSLMODE is %s",
  (mode) => {
    expect(drizzleCredentials(remote, mode)).toStrictEqual({ url: remote });
  },
);

test.each([
  ["", undefined],
  ["?sslmode=disable", undefined],
  ["?ssl=false", undefined],
  [`?sslrootcert=${file}&sslmode=disable`, undefined],
  ["?sslmode=require&sslmode=disable", undefined],
  ["", "disable"],
  ["?ssl=false", "require"],
  ["?ssl=", "require"],
])("Drizzle requires TLS by host for query '%s' and PGSSLMODE %s", (query, mode) => {
  const credentials = drizzleCredentials(remote + query, mode);
  expect(credentials).not.toHaveProperty("url");
  expect(credentials).toMatchObject({ host: "db.example.com", ssl: "require" });
});
