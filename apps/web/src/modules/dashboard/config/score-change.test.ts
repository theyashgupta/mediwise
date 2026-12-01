import { expect, test } from "vitest";
import { scoreChange } from "./score-change";

test("a higher score reads as a signed gain since the previous visit", () => {
  expect(scoreChange({ score: 4, since: "2025-02-01" }, "2025-05-18")).toEqual({
    value: "+4",
    since: "1 Feb",
  });
});

test("a lower score from another year shows the year", () => {
  expect(scoreChange({ score: -21, since: "2024-01-13" }, "2025-05-18")).toEqual({
    value: "−21",
    since: "13 Jan 2024",
  });
});

test("no change reads as no change", () => {
  expect(scoreChange({ score: 0, since: "2025-02-01" }, "2025-05-18").value).toBe("No change");
});
