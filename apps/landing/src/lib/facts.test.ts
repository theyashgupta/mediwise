import { markers, repeatStudyDays } from "@mediwise/engine";
import { maxFiles, paymentPacks } from "@mediwise/shared";
import { expect, test } from "vitest";
import { catalogGroups, facts, packs, rupees } from "./facts";

test("rupees writes paise only when the amount has them", () => {
  expect(rupees(4900)).toBe("₹49");
  expect(rupees(2995)).toBe("₹29.95");
  expect(rupees(129900)).toBe("₹1,299");
});

test("every price on the page comes from payments.config.ts", () => {
  expect(packs.map(({ id, amount }) => ({ id, amount }))).toEqual(
    paymentPacks.map(({ id, amount }) => ({ id, amount })),
  );
  const lowest = Math.min(...paymentPacks.map((pack) => pack.amount / pack.credits));
  expect(facts.cheapestPaise).toBe(Math.round(lowest));
  expect(facts.firstPack.amount).toBe(paymentPacks[0].amount);
});

test("the counts on the page are the catalog's own counts", () => {
  expect(facts.markers).toBe(markers.length);
  expect(facts.maxFiles).toBe(maxFiles);
  expect(facts.repeatStudyDays).toBe(repeatStudyDays);
});

test("the catalog keeps the category order and shows at most five names each", () => {
  expect(catalogGroups("en").map((group) => group.category)).toEqual([
    "metabolic",
    "lipids",
    "cardiac",
    "inflammation",
    "liver",
    "kidney",
    "thyroid",
    "vitamins",
    "iron",
    "blood_count",
    "electrolytes",
    "bone",
    "urate",
    "hormones",
  ]);
  for (const group of catalogGroups("hi")) {
    expect(group.names.length).toBeGreaterThan(0);
    expect(group.names.length).toBeLessThanOrEqual(5);
  }
});
