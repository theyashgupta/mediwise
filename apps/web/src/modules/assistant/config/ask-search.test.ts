import { expect, test } from "vitest";
import { validateAskSearch } from "./ask-search";

test("a valid report stays selected and the question is limited to 500 characters", () => {
  const report = "00000000-0000-4000-8000-0000000000c1";
  const q = "a".repeat(500);
  expect(validateAskSearch.parse({ report, q: q + "b" })).toEqual({ report, q });
});

test("invalid report IDs and empty or non-string questions are ignored", () => {
  for (const q of ["", 3]) {
    expect(validateAskSearch.parse({ report: "invalid", q })).toStrictEqual({
      report: undefined,
      q: undefined,
    });
  }
});
