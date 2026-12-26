import { useCallback, useSyncExternalStore } from "react";

/**
 * Tells whether the window matches a CSS media query, and updates when the answer changes.
 *
 * @remarks
 * Callers pass the query in rem like Tailwind's breakpoints, so a larger browser font moves the JS and CSS switch together.
 */
export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (listener: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
