import { Link } from "@tanstack/react-router";
import { ChevronRight, FileText, MessagesSquare } from "lucide-react";
import type { ReactNode } from "react";
import { Section } from "@/common/components/section";
import { useT } from "@/common/hooks/use-locale";
import { formatPlainDate } from "@/common/utils/date";
import { cn } from "@/lib/utils";

type MoreListProps = {
  yearReview: ReactNode;
  recent?: { count: number; latestDate: string };
  ask?: { suggestions: string[]; onAsk: (question?: string) => void };
};

const row =
  "flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset";

export function MoreList({ yearReview, recent, ask }: MoreListProps) {
  const text = useT().dashboard;
  if (!yearReview && !recent && !ask) return null;
  return (
    <Section id="more" title={text.more} className={cn(!yearReview && !ask && "lg:hidden")}>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {yearReview}
        {recent && (
          <li className="lg:hidden">
            <Link to="/reports" className={row}>
              <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{text.recent.title}</span>
                <span className="block text-sm text-muted-foreground">
                  {text.recent.summary(
                    recent.count,
                    formatPlainDate(recent.latestDate, {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    }),
                  )}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        )}
        {ask && (
          <li data-testid="ask-card">
            <button type="button" className={row} onClick={() => ask.onAsk()}>
              <MessagesSquare className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{text.ask.title}</span>
                <span className="block text-sm text-muted-foreground">{text.ask.body}</span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
            {ask.suggestions.length > 0 && (
              <ul aria-label={text.ask.suggestions} className="-mt-2 pb-2 pl-12">
                {ask.suggestions.map((question) => (
                  <li key={question}>
                    <button
                      type="button"
                      data-testid="ask-suggestion"
                      className="flex min-h-11 w-full items-center pr-4 text-left text-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-9"
                      onClick={() => ask.onAsk(question)}
                    >
                      {question}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        )}
      </ul>
    </Section>
  );
}
