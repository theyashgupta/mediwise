import { afterEach, expect, test, vi } from "vitest";
import { formatPlainDate, formatShortLocalDate, formatShortPlainDate } from "./date";

afterEach(() => {
  vi.unstubAllGlobals();
});

test("a plain date keeps its day whatever the local time zone", () => {
  vi.stubGlobal("navigator", { language: "en-GB" });
  expect(formatPlainDate("2026-03-12", { day: "numeric", month: "short" })).toBe("12 Mar");
});

test("a plain date follows the order of the browser's English variant", () => {
  vi.stubGlobal("navigator", { language: "en-US" });
  expect(formatPlainDate("2026-03-12", { day: "numeric", month: "short" })).toBe("Mar 12");
});

test("a short plain date includes the year and follows the app locale", () => {
  vi.stubGlobal("navigator", { language: "en-GB" });
  expect(formatShortPlainDate("2024-02-29")).toBe("29 Feb 2024");
  vi.stubGlobal("navigator", { language: "en-US" });
  expect(formatShortPlainDate("2024-02-29")).toBe("Feb 29, 2024");
});

test("a short local date uses the reader's day for both timestamps and Date objects", () => {
  vi.stubGlobal("navigator", { language: "en-GB" });
  for (const hour of [0, 23]) {
    const instant = new Date(2026, 0, 1, hour, 30);
    expect(formatShortLocalDate(instant)).toBe("1 Jan 2026");
    expect(formatShortLocalDate(instant.toISOString())).toBe("1 Jan 2026");
  }
});
