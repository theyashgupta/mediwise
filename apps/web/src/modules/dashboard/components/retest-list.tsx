import { CalendarPlus } from "lucide-react";
import { useT } from "@/common/hooks/use-locale";
import { formatPlainDate } from "@/common/utils/date";
import { Button } from "@/common/components/controls/button";
import { isPastDue } from "../config/calendar-file";
import type { RetestDate, RetestRow } from "../types";

type RetestListProps = {
  retests: RetestRow[];
  today: Date;
  onAddToCalendar: (retest: RetestDate) => void;
};

export function RetestList({ retests, today, onAddToCalendar }: RetestListProps) {
  const text = useT().dashboard.retest;
  return (
    <ul className="divide-y">
      {retests.map((retest) => {
        const date = formatPlainDate(retest.dueOn, {
          day: "numeric",
          month: "short",
          year: "numeric",
        });
        return (
          <li
            key={retest.markerKey}
            className="flex items-center gap-3 px-4 py-3"
            data-testid={`retest-row-${retest.markerKey}`}
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{retest.name}</span>
              <span className="block text-sm text-muted-foreground">
                {isPastDue(retest.dueOn, today) ? text.dueSince(date) : text.dueOn(date)}
              </span>
              {retest.why && (
                <span className="block text-sm text-muted-foreground">{retest.why}</span>
              )}
            </span>
            <Button
              variant="outline"
              size="sm"
              aria-label={text.addLabel(retest.name)}
              onClick={() => onAddToCalendar(retest)}
            >
              <CalendarPlus aria-hidden />
              <span className="max-sm:sr-only">{text.add}</span>
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
