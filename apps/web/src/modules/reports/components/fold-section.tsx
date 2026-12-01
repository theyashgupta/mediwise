import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type FoldSectionProps = {
  id: string;
  title: string;
  count?: number;
  summary?: ReactNode;
  description?: string;
  flush?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
};

export function FoldSection({
  id,
  title,
  count,
  summary,
  description,
  flush = false,
  open,
  onOpenChange,
  children,
}: FoldSectionProps) {
  return (
    <details
      id={id}
      open={open}
      onToggle={(event) => onOpenChange(event.currentTarget.open)}
      className="group scroll-mt-28"
    >
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 space-y-0.5">
          <h3 className="flex items-baseline gap-2 font-medium">
            {title}
            {count !== undefined && (
              <span className="font-mono text-sm font-normal text-muted-foreground">{count}</span>
            )}
          </h3>
          {summary && (
            <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
              {typeof summary === "string" ? (
                <span className="min-w-0 truncate">{summary}</span>
              ) : (
                summary
              )}
            </span>
          )}
        </span>
        <ChevronDown
          className="size-4 shrink-0 text-muted-foreground transition-transform duration-(--duration-fast) group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden
        />
      </summary>
      <div className={cn("space-y-4", !flush && "px-4 pb-6")}>
        {description && (
          <p className={cn("text-sm text-muted-foreground", flush && "px-4")}>{description}</p>
        )}
        {children}
      </div>
    </details>
  );
}
