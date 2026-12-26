import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useT } from "@/common/hooks/use-locale";
import { cn } from "@/lib/utils";
import { markerLink } from "@/modules/reports";
import type { MarkerDetail } from "../types";

type MarkerNavProps = {
  reportId: string;
  previous: MarkerDetail["previous"];
  next: MarkerDetail["next"];
};

const linkClass =
  "flex min-h-14 min-w-0 items-center gap-2 px-4 py-3 transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";

export function MarkerNav({ reportId, previous, next }: MarkerNavProps) {
  const t = useT();
  if (!previous && !next) return null;
  return (
    <nav
      aria-label={t.markers.nav.label}
      className="grid divide-y overflow-hidden rounded-xl border bg-card lg:grid-cols-2 lg:divide-x lg:divide-y-0"
    >
      {previous && (
        <Link {...markerLink(reportId, previous.markerKey)} className={linkClass}>
          <ChevronLeft className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0">
            <span className="block text-xs text-muted-foreground">{t.markers.nav.previous}</span>
            <span className="block truncate text-sm font-medium">{previous.name}</span>
          </span>
        </Link>
      )}
      {next && (
        <Link
          {...markerLink(reportId, next.markerKey)}
          className={cn(
            linkClass,
            previous && "pl-10",
            "lg:col-start-2 lg:justify-end lg:pl-4 lg:text-right",
          )}
        >
          <span className="min-w-0">
            <span className="block text-xs text-muted-foreground">{t.markers.nav.next}</span>
            <span className="block truncate text-sm font-medium">{next.name}</span>
          </span>
          <ChevronRight
            className="ml-auto size-4 shrink-0 text-muted-foreground lg:ml-0"
            aria-hidden
          />
        </Link>
      )}
    </nav>
  );
}
