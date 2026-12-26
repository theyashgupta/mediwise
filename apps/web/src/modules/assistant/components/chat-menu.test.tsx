/** @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ChatMenu } from "./chat-menu";
import { ClearChatDialog } from "./clear-chat-dialog";

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function ChatMenuHarness() {
  const [open, setOpen] = useState(false);
  return (
    <TooltipProvider>
      <ChatMenu canClear onClear={() => setOpen(true)} />
      <ClearChatDialog open={open} clearing={false} onConfirm={vi.fn()} onOpenChange={setOpen} />
    </TooltipProvider>
  );
}

test("Escape closes Clear chat and returns focus to Chat options", async () => {
  const user = userEvent.setup();
  render(<ChatMenuHarness />);
  const button = screen.getByRole("button", { name: "Chat options" });
  button.focus();
  await user.keyboard("{Enter}");
  const clear = await screen.findByRole("menuitem", { name: "Clear chat" });
  await waitFor(() => expect(document.activeElement).toBe(clear));
  await user.keyboard("{Enter}");

  expect(await screen.findByRole("dialog", { name: "Clear this chat?" })).toBeTruthy();
  expect(screen.queryByRole("menu", { hidden: true })).toBeNull();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog", { hidden: true })).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(button));
});

test("clicking Cancel returns focus to Chat options after clicking Clear chat", async () => {
  const user = userEvent.setup();
  render(<ChatMenuHarness />);
  const button = screen.getByRole("button", { name: "Chat options" });
  await user.click(button);
  await user.click(await screen.findByRole("menuitem", { name: "Clear chat" }));

  expect(await screen.findByRole("dialog", { name: "Clear this chat?" })).toBeTruthy();
  expect(screen.queryByRole("menu", { hidden: true })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog", { hidden: true })).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(button));
});
