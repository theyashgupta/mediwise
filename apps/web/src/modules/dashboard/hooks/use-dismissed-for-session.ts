import { useState } from "react";
import { tryStorage } from "@/common/utils/try-storage";

/**
 * Remembers in session storage that the user dismissed a prompt, until the tab closes.
 *
 * @remarks
 * Storage can throw in private windows, so a failure means "not dismissed" and the prompt shows again.
 */
export function useDismissedForSession(key: string) {
  const [dismissed, setDismissed] = useState(() => {
    return tryStorage(() => sessionStorage.getItem(key) === "1", false);
  });
  function dismiss() {
    setDismissed(true);
    tryStorage(() => sessionStorage.setItem(key, "1"), undefined);
  }
  return [dismissed, dismiss] as const;
}
