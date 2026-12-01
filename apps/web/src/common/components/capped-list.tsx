import { ChevronDown } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useT } from "@/common/hooks/use-locale";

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
  const firstRevealed = useRef<HTMLLIElement>(null);
  const capped = !open && items.length > first;

  useEffect(() => {
    if (open) firstRevealed.current?.focus();
  }, [open]);

  return (
    <div className={className}>
      <ul className="divide-y">
        {(capped ? items.slice(0, first) : items).map((item, index) => (
          <li
            key={itemKey(item)}
            ref={index === first ? firstRevealed : undefined}
            tabIndex={index === first ? -1 : undefined}
            className="outline-none"
          >
            {children(item)}
          </li>
        ))}
      </ul>
      {capped && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-12 w-full items-center justify-between gap-2 border-t px-4 text-sm font-medium text-primary transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
        >
          {t.common.showAll(items.length)}
          <ChevronDown className="size-4 shrink-0" aria-hidden />
        </button>
      )}
    </div>
  );
}
