import { expect, test } from "vitest";
import { readCallback, safeNext } from "./callback";

const origin = "https://mediwise.pages.dev";

test.each([
  ["//host", "/"],
  ["/\\host", "/"],
  ["/.//host", "/"],
  ["/..//host", "/"],
  ["/%2e//host", "/"],
  ["/a/..//host", "/"],
  ["/./\\host", "/"],
  ["/%2F%2Fhost", "/%2F%2Fhost"],
  ["%2F%2Fhost", "/%2F%2Fhost"],
  ["/%5Chost", "/%5Chost"],
  ["https://evil.example.com/x", "/"],
  ["//evil.example.com/x", "/"],
  [origin + "/reports", "/reports"],
  ["http://[", "/"],
  ["", "/"],
  [null, "/"],
  [undefined, "/"],
  ["/reports/r1?tab=all#ldl", "/reports/r1?tab=all#ldl"],
  ["/a//b", "/a//b"],
  ["/x?u=//host", "/x?u=//host"],
])("safeNext keeps %j on this site as %s", (input, expected) => {
  const output = safeNext(input, origin);
  expect(output).toMatch(/^\/(?!\/)/);
  expect(new URL(output, origin).origin).toBe(origin);
  expect(output).toBe(expected);
});

test("a callback with a code and a target returns the target and no error", () => {
  expect(readCallback(new URL(`${origin}/auth/callback?code=abc&next=%2Ftrends`))).toEqual({
    error: undefined,
    next: "/trends",
  });
});

test("a cancel at Google returns access_denied even when Supabase adds its own code", () => {
  const url = new URL(
    `${origin}/auth/callback?error=access_denied&error_code=unexpected_failure&error_description=x`,
  );
  expect(readCallback(url).error).toBe("access_denied");
});

test("an error in the hash returns the Supabase error code", () => {
  const url = new URL(`${origin}/auth/callback#error=server_error&error_code=bad_oauth_state`);
  expect(readCallback(url).error).toBe("bad_oauth_state");
});
