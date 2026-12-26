import { Link } from "@tanstack/react-router";
import { CalendarRange, ChevronRight } from "lucide-react";
import { useT } from "@/common/hooks/use-locale";
import { formatReviewDate } from "../config/year-review";
import type { YearReview } from "../types";

type YearReviewRowProps = {
  review: YearReview;
  profileId: string;
};

export function YearReviewRow({ review, profileId }: YearReviewRowProps) {
  const t = useT().yearReview;
  const facts = [
    t.period(formatReviewDate(review.from), formatReviewDate(review.to)),
    review.moved.length > 0 && t.card.moved(review.moved.length),
    review.stillAtRisk.length > 0 && t.card.stillAtRisk(review.stillAtRisk.length),
  ].filter(Boolean);
  return (
    <li>
      <Link
        to="/year-review"
        search={{ profileId }}
        className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
      >
        <CalendarRange className="size-5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{t.title}</span>
          <span className="block text-sm text-muted-foreground">{facts.join(", ")}</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </Link>
    </li>
  );
}
