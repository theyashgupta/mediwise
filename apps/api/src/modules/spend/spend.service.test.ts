import { expect, test } from "vitest";
import { userDailyCostCapCents } from "./spend.service.js";

test("the daily cost limit per user is a positive number of whole cents", () => {
  expect(Number.isSafeInteger(userDailyCostCapCents)).toBe(true);
  expect(userDailyCostCapCents).toBeGreaterThan(0);
});
