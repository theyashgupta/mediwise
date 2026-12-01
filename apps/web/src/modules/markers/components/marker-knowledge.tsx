import { ChevronDown } from "lucide-react";
import { useT } from "@/common/hooks/use-locale";
import type { MarkerDetail } from "../types";

type MarkerKnowledgeProps = {
  knowledge: MarkerDetail["knowledge"];
};

export function MarkerKnowledge({ knowledge }: MarkerKnowledgeProps) {
  const t = useT();
  const blocks = [
    { title: t.markers.knowledge.whatItIs, body: knowledge.whatItIs },
    { title: t.markers.knowledge.whyItMatters, body: knowledge.whyItMatters },
    { title: t.markers.knowledge.whatMovesIt, body: knowledge.whatMovesIt },
  ];
  return (
    <>
      <div className="divide-y overflow-hidden rounded-xl border bg-card lg:hidden">
        {blocks.map((block) => (
          <details key={block.title} className="group">
            <summary className="grid min-h-14 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 px-4 py-3 transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
              <h3 className="font-medium">{block.title}</h3>
              <ChevronDown
                className="row-span-2 size-4 text-muted-foreground transition-transform duration-(--duration-fast) group-open:rotate-180 motion-reduce:transition-none"
                aria-hidden
              />
              <span
                className="truncate text-sm text-muted-foreground group-open:hidden"
                aria-hidden
              >
                {block.body}
              </span>
            </summary>
            <p className="px-4 pb-4 text-sm leading-6">{block.body}</p>
          </details>
        ))}
      </div>
      <div className="hidden space-y-4 lg:block">
        {blocks.map((block) => (
          <div key={block.title} className="space-y-1">
            <h3 className="font-medium">{block.title}</h3>
            <p className="text-sm leading-[1.375rem] text-muted-foreground">{block.body}</p>
          </div>
        ))}
      </div>
    </>
  );
}
