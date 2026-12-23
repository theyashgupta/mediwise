import { expect, test } from "vitest";
import { linkPath } from "./links";

const origin = "https://localhost";
const scheme = "me.theyashgupta.mediwise";
const callback = `${scheme}://auth/callback`;
const id = "9d15258a-3280-41a5-a024-010203040506";

test("callbacks forward only supported fields and prefer the query over the hash", () => {
  expect(linkPath(callback, origin)).toBe("/auth/callback");
  expect(linkPath(`${callback}#access_token=secret`, origin)).toBe("/auth/callback");
  expect(linkPath(`${callback}#code=a%2Bb`, origin)).toBe("/auth/callback?code=a%2Bb");
  const path = linkPath(
    `${callback}?code=a&extra=b#error=cancel&code=c&error_code=d&error_description=bad+request&token=x`,
    origin,
  );
  expect(path?.split("?")[0]).toBe("/auth/callback");
  expect(Object.fromEntries(new URLSearchParams(path?.split("?")[1]))).toEqual({
    code: "a",
    error: "cancel",
    error_code: "d",
    error_description: "bad request",
  });
});

test("callbacks normalize a local destination with its search and fragment", () => {
  const next = encodeURIComponent("https://localhost/a/../reports?q=1#top");
  expect(linkPath(`${callback}#next=${next}`, origin)).toBe(
    "/auth/callback?next=%2Freports%3Fq%3D1%23top",
  );
});

test.each([
  "//x",
  "/.//x",
  "https://localhost//x",
  "/\\x",
  "https://x",
  "javascript:alert(1)",
  "http://[",
])("callbacks discard unsafe next values like %s", (next) => {
  expect(linkPath(`${callback}?next=${encodeURIComponent(next)}&code=a`, origin)).toBe(
    "/auth/callback?code=a",
  );
});

test("a report link opens its report", () => {
  expect(linkPath(`${scheme}://reports/${id}`, origin)).toBe(`/reports/${id}`);
});

test.each([
  "other://auth/callback",
  "javascript:alert(1)",
  "https://auth/callback",
  ...[
    "other/callback",
    "user@auth/callback",
    "auth:80/callback",
    "auth/other",
    "auth/callback/",
    "auth/a/../callback",
    "auth/%2e%2e/callback",
    "auth%2Fcallback",
    "auth/callback%2Fmore",
    "reports/bad",
    `reports/../${id}`,
    `reports/%2F${id}`,
    `reports/${id}/`,
    `reports/${id}?a`,
    `reports/${id}#a`,
  ].map((path) => `${scheme}://${path}`),
])("the app ignores %s", (url) => {
  expect(linkPath(url, origin)).toBeNull();
});

test("the test app accepts callbacks and reports only with the exact test suffix", () => {
  expect(linkPath(`${scheme}.test://auth/callback?code=a`, origin)).toBe("/auth/callback?code=a");
  expect(linkPath(`${scheme}.test://reports/${id}`, origin)).toBe(`/reports/${id}`);
  expect(linkPath(`${scheme}.testing://auth/callback`, origin)).toBeNull();
});
