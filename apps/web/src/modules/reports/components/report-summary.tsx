import { Info } from "lucide-react";
import { useState } from "react";
import { useT } from "@/common/hooks/use-locale";
import { ScoreRing } from "@/common/components/score-ring";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { panelLabel } from "../config/report";
import type { ReportDetail } from "../types";

type ReportSummaryProps = {
  header: ReportDetail["header"];
  verdict: string | null;
};

export function ReportSummary({ header, verdict }: ReportSummaryProps) {
  const t = useT();
  const { measured, core } = header.coverage;
  const tier = header.tier ? t.report.summary.tiers[header.tier] : undefined;
  const [formulaOpen, setFormulaOpen] = useState(false);
  return (
    <section aria-labelledby="verdict" className="flex max-w-3xl items-start gap-5 sm:gap-8">
      <div className="min-w-0 flex-1 space-y-2">
        <h2 id="verdict" className="max-w-measure text-xl text-pretty sm:text-2xl">
          {verdict ?? t.report.summary.score(header.score)}
        </h2>
        {verdict && /\p{Nd}/u.test(verdict) && (
          <p className="max-w-measure text-sm text-pretty text-muted-foreground">
            {t.report.summary.verdictHint}
          </p>
        )}
        <Tooltip open={formulaOpen} onOpenChange={setFormulaOpen}>
          <TooltipTrigger
            onClick={(event) => {
              event.preventDefault();
              setFormulaOpen((open) => !open);
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-sm text-left text-sm text-muted-foreground underline decoration-dotted underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 md:min-h-0"
          >
            {t.report.summary.coverage(panelLabel(header.coverage, header.capped), measured, core)}
            <Info className="size-3.5 shrink-0" aria-hidden />
          </TooltipTrigger>
          <TooltipContent className="max-w-xs text-pretty">{header.formula}</TooltipContent>
        </Tooltip>
        {header.capped && (
          <p className="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
            <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            {t.report.summary.capped(measured, core)}
          </p>
        )}
      </div>
      {header.score !== null && tier && (
        <ScoreRing score={header.score} tier={tier} size="sm" className="shrink-0" />
      )}
    </section>
  );
}
