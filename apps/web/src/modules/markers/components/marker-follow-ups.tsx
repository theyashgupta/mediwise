import { useT } from "@/common/hooks/use-locale";
import { withoutRepeats } from "../config/marker";
import type { MarkerDetail } from "../types";

type MarkerFollowUpsProps = {
  items: MarkerDetail["followUps"];
  knowledge: MarkerDetail["knowledge"];
};

export function MarkerFollowUps({ items, knowledge }: MarkerFollowUpsProps) {
  const t = useT();
  const shown = [knowledge.whatItIs, knowledge.whyItMatters, knowledge.whatMovesIt];
  return (
    <ul className="space-y-3">
      {items.map((item) => {
        const why = withoutRepeats(item.why, shown);
        const next = withoutRepeats(item.next, shown);
        return (
          <li key={item.rank} className="space-y-2 rounded-xl border bg-card p-4 lg:p-5">
            <h3 className="font-medium">{item.title}</h3>
            {why && <p className="text-sm text-muted-foreground">{why}</p>}
            {next && (
              <p className="text-sm">
                <span className="text-muted-foreground">{t.report.followUps.next}</span>
                {next}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
