/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useMediaQuery } from "./use-media-query";

afterEach(() => vi.unstubAllGlobals());

test("the hook follows the media query as the window crosses it", () => {
  let matches = false;
  const listeners = new Set<() => void>();
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        get matches() {
          return query === "(width >= 64rem)" && matches;
        },
        media: query,
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
      }) as unknown as MediaQueryList,
  );

  const { result } = renderHook(() => useMediaQuery("(width >= 64rem)"));
  expect(result.current).toBe(false);

  act(() => {
    matches = true;
    listeners.forEach((listener) => listener());
  });
  expect(result.current).toBe(true);
});
