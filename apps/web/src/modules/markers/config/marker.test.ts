import { expect, test } from "vitest";
import {
  bandSegments,
  formatDelta,
  nameInSentence,
  statusSentence,
  withoutRepeats,
} from "./marker";

test("each status gets one sentence, with the side taken from the deviation", () => {
  expect(statusSentence("LDL", "optimal", 0, true)).toBe(
    "Your LDL is in the optimal range for your profile.",
  );
  expect(statusSentence("LDL", "watch", 0.2, true)).toMatch(/above the optimal range/);
  expect(statusSentence("Vitamin D", "risk", -0.5, true)).toBe(
    "Your vitamin D is below the watch range. Speak with a doctor about this value.",
  );
  expect(statusSentence("Vitamin D", "risk", -0.5, false)).toMatch(
    /below the lab range\. Speak with a doctor about this value\.$/,
  );
  expect(statusSentence("X", "unknown", null, false)).toMatch(/did not score/);
});

test("a marker name loses only a plain capital first letter in a sentence", () => {
  expect(nameInSentence("Urine albumin")).toBe("urine albumin");
  expect(nameInSentence("Vitamin B12")).toBe("vitamin B12");
  expect(nameInSentence("HbA1c")).toBe("HbA1c");
  expect(nameInSentence("LDL cholesterol")).toBe("LDL cholesterol");
});

test("a delta carries its sign and the marker precision", () => {
  expect(formatDelta(140, 120, 0)).toBe("+20");
  expect(formatDelta(12.04, 13.5, 1)).toBe("−1.5");
  expect(formatDelta(5, 5, 1)).toBe("No change");
});

test("the bands run optimal, watch and risk from left to right", () => {
  expect(bandSegments({ low: null, high: 19 }, { low: null, high: 200 })).toEqual([
    { kind: "optimal", low: undefined, high: 19 },
    { kind: "watch", low: 19, high: 200 },
    { kind: "risk", low: 200, high: undefined },
  ]);
  expect(bandSegments({ low: 30, high: 60 }, { low: 20, high: 100 }).map((s) => s.kind)).toEqual([
    "risk",
    "watch",
    "optimal",
    "watch",
    "risk",
  ]);
  expect(bandSegments({ low: 4, high: 5.6 }, null)).toEqual([
    { kind: "none", low: undefined, high: 4 },
    { kind: "optimal", low: 4, high: 5.6 },
    { kind: "none", low: 5.6, high: undefined },
  ]);
});

test("a follow-up sentence drops the catalog text the page already shows", () => {
  expect(
    withoutRepeats("Your X is well outside your range. X matters for kidneys.", [
      "X matters for kidneys.",
    ]),
  ).toBe("Your X is well outside your range.");
  expect(withoutRepeats("X matters for kidneys.", ["X matters for kidneys.", ""])).toBe("");
});
