/** @vitest-environment jsdom */
import { setLocale } from "@/common/hooks/use-locale";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { expect, test } from "vitest";
import { Dialog, DialogContent as DefaultDialog, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent as DefaultSheet, SheetTitle } from "@/components/ui/sheet";
import { DialogContent, SheetContent } from "./overlay-content";

for (const [Root, Title, Default, Content] of [
  [Dialog, DialogTitle, DefaultDialog, DialogContent],
  [Sheet, SheetTitle, DefaultSheet, SheetContent],
] as const) {
  test(`${Root.name} preserves the English close button and localizes it unless hidden`, async () => {
    const view = render(
      <Root open>
        <Default aria-describedby={undefined}>
          <Title>Title</Title>
        </Default>
      </Root>,
    );
    const markup = screen.getByRole("button", { name: "Close" }).outerHTML;
    view.unmount();
    const wrapped = (showCloseButton?: boolean) => (
      <Root open>
        <Content aria-describedby={undefined} showCloseButton={showCloseButton}>
          <Title>Title</Title>
        </Content>
      </Root>
    );
    const overlay = render(wrapped());
    try {
      expect(screen.getByRole("button", { name: "Close" }).outerHTML).toBe(markup);
      await setLocale("hi");
      expect(await screen.findByRole("button", { name: "बंद करें" })).toBeTruthy();
      overlay.rerender(wrapped(false));
      expect(screen.queryByRole("button")).toBeNull();
    } finally {
      overlay.unmount();
      await setLocale("en");
    }
  });

  test(`${Root.name} without a trigger gives focus back to the button that opened it`, async () => {
    function Opener() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Open</button>
          <Root open={open} onOpenChange={setOpen}>
            <Content aria-describedby={undefined}>
              <Title>Title</Title>
            </Content>
          </Root>
        </>
      );
    }
    const view = render(<Opener />);
    try {
      const opener = screen.getByRole("button", { name: "Open" });
      opener.focus();
      fireEvent.click(opener);
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(opener));
    } finally {
      view.unmount();
    }
  });
}
