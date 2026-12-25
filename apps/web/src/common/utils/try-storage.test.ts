import { expect, test } from "vitest";
import { tryStorage } from "./try-storage";

test("blocked storage returns the fallback even when accessing the property throws", () => {
  const browser = {
    get localStorage(): Storage {
      throw new DOMException("Blocked", "SecurityError");
    },
  };
  expect(tryStorage(() => browser.localStorage.getItem("theme"), "system")).toBe("system");
});

test("a successful read preserves a falsy value", () => {
  expect(tryStorage(() => 0, 1)).toBe(0);
});
