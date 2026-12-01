import { StatusBadge } from "@/common/components/status-badge";
import { useT } from "@/common/hooks/use-locale";
import { cn } from "@/lib/utils";
import type { PatternTrend } from "../types";
import { MarkerChipList } from "./marker-chip-list";

type PatternTrendListProps = {
  patterns: PatternTrend[];
};

export function PatternTrendList({ patterns }: PatternTrendListProps) {
  const text = useT().dashboard.patterns;
  return (
    <ul className="divide-y">
      {patterns.map((pattern) => {
        const cleared = pattern.change === "cleared";
        return (
          <li key={pattern.key} data-testid="pattern-row" className="space-y-2 px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className={cn("font-medium", cleared && "text-muted-foreground")}>
                {pattern.name}
              </span>
              {!cleared && <StatusBadge status={pattern.severity} />}
              {pattern.change && (
                <span className="text-sm text-muted-foreground">{text.change[pattern.change]}</span>
              )}
            </div>
            <p className="text-sm text-muted-foreground">{pattern.description}</p>
            {!cleared && <MarkerChipList label={text.markers} markers={pattern.matched} />}
          </li>
        );
      })}
    </ul>
  );
}
