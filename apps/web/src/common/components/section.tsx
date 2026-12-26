import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type SectionProps = {
  id: string;
  title: string;
  count?: number;
  description?: string;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
};

export function Section({
  id,
  title,
  count,
  description,
  action,
  className,
  children,
}: SectionProps) {
  return (
    <section aria-labelledby={id} className={cn("space-y-4", className)}>
      <div className="space-y-1">
        <div className="flex items-baseline gap-2">
          <h2 id={id} className="min-w-0 scroll-mt-20 text-xl font-medium tracking-tight">
            {title}
          </h2>
          {count !== undefined && (
            <span className="font-mono text-sm text-muted-foreground">{count}</span>
          )}
          {action && <div className="ml-auto shrink-0 pl-2">{action}</div>}
        </div>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}
