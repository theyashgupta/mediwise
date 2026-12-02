import { ChevronDown } from "lucide-react";

export type Question = { key: string; question: string; html: string };

export function FaqList({ questions }: { questions: Question[] }) {
  return (
    <div className="divide-y rounded-2xl border bg-card">
      {questions.map((item) => (
        <details key={item.key} name="faq" className="group">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 md:px-6 [&::-webkit-details-marker]:hidden">
            {item.question}
            <ChevronDown
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
            />
          </summary>
          <div className="px-5 pb-5 text-muted-foreground md:px-6">
            <div className="space-y-2" dangerouslySetInnerHTML={{ __html: item.html }} />
          </div>
        </details>
      ))}
    </div>
  );
}
