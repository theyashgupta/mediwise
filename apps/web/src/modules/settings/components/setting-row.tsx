import { ChevronDown, ChevronRight } from "lucide-react";
import { type ComponentProps, type ReactNode, type Ref, useId } from "react";
import { cn } from "@/lib/utils";

const rowClass = "flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left lg:min-h-12 lg:py-2";
const buttonClass =
  "transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset disabled:opacity-50";

type RowTextProps = { label: ReactNode; hint?: string; hintId?: string; className?: string };

function RowText({ label, hint, hintId, className }: RowTextProps) {
  return (
    <span className={cn("grid min-w-0 flex-1", className)}>
      <span>{label}</span>
      {hint && (
        <span id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </span>
      )}
    </span>
  );
}

type SettingValueRowProps = {
  label: string;
  value?: ReactNode;
  wrap?: boolean;
};

export function SettingValueRow({ label, value, wrap }: SettingValueRowProps) {
  return (
    <div className={rowClass}>
      <span className="min-w-0 flex-1 lg:w-50 lg:flex-none">{label}</span>
      <span
        className={cn(
          "min-w-0 text-right text-muted-foreground lg:flex-1 lg:text-left",
          wrap ? "wrap-anywhere" : "truncate",
        )}
      >
        {value}
      </span>
    </div>
  );
}

type SettingControlRowProps = {
  label: string;
  hint?: string;
  hintId?: string;
  stack?: boolean;
  children: ReactNode;
};

export function SettingControlRow({
  label,
  hint,
  hintId,
  stack,
  children,
}: SettingControlRowProps) {
  return (
    <div className={cn(rowClass, stack && "flex-col items-stretch lg:flex-row lg:items-center")}>
      <RowText label={label} hint={hint} hintId={hintId} />
      {children}
    </div>
  );
}

type SettingToggleRowProps = {
  label: string;
  value?: ReactNode;
  open: boolean;
  controls: string;
  onToggle: () => void;
  ref?: Ref<HTMLButtonElement>;
};

export function SettingToggleRow({
  label,
  value,
  open,
  controls,
  onToggle,
  ref,
}: SettingToggleRowProps) {
  return (
    <button
      ref={ref}
      type="button"
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className={cn(rowClass, buttonClass)}
    >
      <span className="min-w-0 flex-1 lg:w-50 lg:flex-none">{label}</span>
      <span className="min-w-0 truncate text-right text-muted-foreground lg:flex-1 lg:text-left lg:text-foreground">
        {value}
      </span>
      <ChevronDown
        className={cn(
          "size-4 shrink-0 text-muted-foreground transition-transform",
          open && "rotate-180",
        )}
        aria-hidden
      />
    </button>
  );
}

type SettingActionRowProps = Omit<ComponentProps<"button">, "children"> & {
  label: string;
  hint?: string;
  icon?: ReactNode;
  destructive?: boolean;
};

export function SettingActionRow({
  label,
  hint,
  icon = <ChevronRight aria-hidden />,
  destructive,
  className,
  ...button
}: SettingActionRowProps) {
  const hintId = useId();
  return (
    <button
      type="button"
      aria-label={label}
      aria-describedby={hint ? hintId : undefined}
      className={cn(rowClass, buttonClass, className)}
      {...button}
    >
      <RowText
        label={label}
        hint={hint}
        hintId={hintId}
        className={cn(destructive && "[&>span:first-child]:text-destructive")}
      />
      <span className="shrink-0 text-muted-foreground [&_svg]:size-4">{icon}</span>
    </button>
  );
}

type SettingPanelProps = {
  id: string;
  children: ReactNode;
};

export function SettingPanel({ id, children }: SettingPanelProps) {
  return (
    <div id={id} className="px-4 py-5 lg:pl-57">
      {children}
    </div>
  );
}
