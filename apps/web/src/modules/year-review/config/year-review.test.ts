import { expect, test } from "vitest";
import { formatReviewDate, validateYearReviewSearch } from "./year-review";

test("the search keeps only a string profile ID", () => {
  expect(validateYearReviewSearch({ profileId: "family", page: 2 })).toEqual({
    profileId: "family",
  });
  for (const profileId of [undefined, null, 2, ["family"]]) {
    expect(validateYearReviewSearch({ profileId })).toEqual({ profileId: undefined });
  }
});

test("review dates show the calendar day, short month and year", () => {
  expect(formatReviewDate("2024-02-29")).toBe("29 Feb 2024");
});
