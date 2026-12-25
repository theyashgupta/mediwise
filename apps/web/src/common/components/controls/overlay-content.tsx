import { XIcon } from "lucide-react";
import type { ComponentProps } from "react";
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

export function DialogContent({
  children,
  showCloseButton = true,
  ...props
}: ComponentProps<typeof DefaultDialogContent>) {
  return (
    <DefaultDialogContent {...props} showCloseButton={false}>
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
  return (
    <DefaultSheetContent {...props} showCloseButton={false}>
      {children}
      {showCloseButton && <CloseButton close={SheetClose} />}
    </DefaultSheetContent>
  );
}
