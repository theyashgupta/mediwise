import { XIcon } from "lucide-react";
import { type ComponentProps, useRef } from "react";
import { useT } from "@/common/hooks/use-locale";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogContent as DefaultDialogContent } from "@/components/ui/dialog";
import { SheetClose, SheetContent as DefaultSheetContent } from "@/components/ui/sheet";

function CloseButton({ close: Close }: { close: typeof DialogClose }) {
  const t = useT();
  return (
    <Close asChild>
      <Button variant="ghost" className="absolute top-4 right-4" size="icon-sm">
        <XIcon />
        <span className="sr-only">{t.common.close}</span>
      </Button>
    </Close>
  );
}

type FocusProps = Pick<
  ComponentProps<typeof DefaultDialogContent>,
  "onOpenAutoFocus" | "onCloseAutoFocus"
>;

function useReturnFocus({ onOpenAutoFocus, onCloseAutoFocus }: FocusProps): FocusProps {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: (event) => {
      opener.current = document.activeElement as HTMLElement | null;
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: (event) => {
      onCloseAutoFocus?.(event);
      if (event.defaultPrevented || !opener.current?.isConnected) return;
      event.preventDefault();
      opener.current.focus();
    },
  };
}

export function DialogContent({
  children,
  showCloseButton = true,
  ...props
}: ComponentProps<typeof DefaultDialogContent>) {
  const focus = useReturnFocus(props);
  return (
    <DefaultDialogContent {...props} {...focus} showCloseButton={false}>
      {children}
      {showCloseButton && <CloseButton close={DialogClose} />}
    </DefaultDialogContent>
  );
}

export function SheetContent({
  children,
  showCloseButton = true,
  ...props
}: ComponentProps<typeof DefaultSheetContent>) {
  const focus = useReturnFocus(props);
  return (
    <DefaultSheetContent {...props} {...focus} showCloseButton={false}>
      {children}
      {showCloseButton && <CloseButton close={SheetClose} />}
    </DefaultSheetContent>
  );
}
