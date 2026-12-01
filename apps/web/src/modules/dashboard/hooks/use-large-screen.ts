import { useSyncExternalStore } from "react";

const query = "(width >= 64rem)";

/**
 * Tells whether the window is at the Tailwind `lg` width or wider.
 *
 * @remarks
 * The query is in rem like Tailwind's `lg`, so the list cap and the CSS layout switch at the same width.
 */
export function useLargeScreen() {
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    () => window.matchMedia(query).matches,
  );
}
