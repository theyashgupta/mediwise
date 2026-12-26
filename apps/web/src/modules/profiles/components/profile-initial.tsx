import { cn } from "@/lib/utils";
import { initial } from "@/common/utils/initial";

export function ProfileInitial({ name, className }: { name?: string; className?: string }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-primary/10 font-medium text-primary uppercase",
        className,
      )}
      aria-hidden
    >
      {name && initial(name)}
    </span>
  );
}
