import { type ReactNode, useId } from "react";

type SettingsGroupProps = {
  title?: string;
  label?: string;
  description?: string;
  children: ReactNode;
};

export function SettingsGroup({ title, label, description, children }: SettingsGroupProps) {
  const id = useId();
  return (
    <section
      aria-labelledby={title ? id : undefined}
      aria-label={title ? undefined : label}
      className="grid gap-2 lg:grid-cols-[12.5rem_minmax(0,1fr)] lg:items-start lg:gap-10"
    >
      <div className="space-y-0.5 lg:pt-3">
        {title && (
          <h2 id={id} className="font-medium">
            {title}
          </h2>
        )}
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="min-w-0 divide-y overflow-hidden rounded-xl border bg-card">{children}</div>
    </section>
  );
}
