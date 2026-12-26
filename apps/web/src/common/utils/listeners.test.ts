import { expect, test } from "vitest";
import { createListeners } from "./listeners";

test("each store notifies only its current subscribers", () => {
  const { subscribe, notify } = createListeners();
  const other = createListeners();
  const calls: string[] = [];
  const unsubscribe = subscribe(() => calls.push("first"));
  subscribe(() => calls.push("second"));
  other.subscribe(() => calls.push("other"));

  notify();
  expect(calls).toEqual(["first", "second"]);
  unsubscribe();
  notify();
  expect(calls).toEqual(["first", "second", "second"]);
});
