import { useT } from "@/common/hooks/use-locale";
import { statusStyles } from "@/common/utils/status";
import { cn } from "@/lib/utils";
import type { Suggestion } from "../types";
import { SuggestionRow } from "./suggestion-row";

type DoctorListProps = {
  suggestions: Suggestion[];
};

export function DoctorList({ suggestions }: DoctorListProps) {
  const text = useT().dashboard.doctor;
  return (
    <ul className="divide-y">
      {suggestions.map((suggestion) => {
        const tone = suggestion.kind === "doctor_now" ? "risk" : "watch";
        return (
          <SuggestionRow
            key={suggestion.rank}
            suggestion={suggestion}
            badge={
              <span
                className={cn(
                  "shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium",
                  statusStyles[tone].badge,
                )}
              >
                {tone === "risk" ? text.now : text.soon}
              </span>
            }
          />
        );
      })}
    </ul>
  );
}
