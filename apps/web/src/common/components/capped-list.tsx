import { ChevronDown } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState, useTransition } from "react";
import { useT } from "@/common/hooks/use-locale";

const focusable =
  "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

export const revealedRow =
  "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";

/**
 * Moves focus into the first row that Show all revealed.
 *
 * @remarks
 * Focus goes to the first control in the row, so a keyboard user can act on it at once. A row without a control
 * takes focus itself and needs `tabIndex={-1}` and the `revealedRow` ring.
 */
export function focusRevealedRow(row: Element | null | undefined) {
  const target = row?.querySelector<HTMLElement>(focusable) ?? row;
  if (target instanceof HTMLElement) target.focus();
}

type CappedListProps<T> = {
  items: T[];
  first?: number;
  itemKey: (item: T) => string;
  children: (item: T) => ReactNode;
  className?: string;
};

export function CappedList<T>({
  items,
  first = 3,
  itemKey,
  children,
  className,
}: CappedListProps<T>) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();
  const firstRevealed = useRef<HTMLLIElement>(null);
  const capped = !open && items.length > first;

  useEffect(() => {
    if (open) focusRevealedRow(firstRevealed.current);
  }, [open]);

  return (
    <div className={className}>
      <ul className="divide-y">
        {(capped ? items.slice(0, first) : items).map((item, index) => (
          <li
            key={itemKey(item)}
            ref={index === first ? firstRevealed : undefined}
            tabIndex={index === first ? -1 : undefined}
            className={revealedRow}
          >
            {children(item)}
          </li>
        ))}
      </ul>
      {capped && (
        <button
          type="button"
          onClick={() => startTransition(() => setOpen(true))}
          className="flex min-h-12 w-full items-center justify-between gap-2 border-t px-4 text-sm font-medium text-primary transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          {t.common.showAll(items.length)}
          <ChevronDown className="size-4 shrink-0" aria-hidden />
        </button>
      )}
    </div>
  );
}
