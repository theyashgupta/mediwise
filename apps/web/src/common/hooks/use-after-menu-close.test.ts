/** @vitest-environment jsdom */
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useAfterMenuClose } from "./use-after-menu-close";

afterEach(cleanup);

test("closing the menu without a selection runs no action", () => {
  const action = vi.fn();
  const { result } = renderHook(() => useAfterMenuClose(action));

  result.current.onCloseAutoFocus();
  expect(action).not.toHaveBeenCalled();
});

test("the selected action runs only on the first menu close", () => {
  const action = vi.fn();
  const { result } = renderHook(() => useAfterMenuClose(action));

  result.current.onSelect();
  expect(action).not.toHaveBeenCalled();
  result.current.onCloseAutoFocus();
  expect(action).toHaveBeenCalledTimes(1);
  result.current.onCloseAutoFocus();
  expect(action).toHaveBeenCalledTimes(1);
});
