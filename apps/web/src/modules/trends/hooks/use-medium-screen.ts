import { useSyncExternalStore } from "react";

const query = "(width >= 48rem)";

/**
 * Tells whether the window is at the Tailwind `md` width or wider, where the category chips leave the filter sheet.
 *
 * @remarks
 * The chips render in one place only, so each filter test id matches one element at every width.
 */
export function useMediumScreen() {
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", listener);
      return () => media.removeEventListener("change", listener);
    },
    () => window.matchMedia(query).matches,
  );
}
