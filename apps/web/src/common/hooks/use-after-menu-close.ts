import { useRef } from "react";

export function useAfterMenuClose(action: () => void) {
  const pending = useRef<(() => void) | null>(null);
  const onSelect = () => {
    pending.current = action;
  };
  const onCloseAutoFocus = () => {
    const run = pending.current;
    pending.current = null;
    run?.();
  };
  return { onSelect, onCloseAutoFocus };
}
