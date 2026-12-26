import type { ReactNode } from "react";
import { Section } from "@/common/components/section";
import { useT } from "@/common/hooks/use-locale";
import { useOpenSections } from "../hooks/use-open-sections";
import { useRevealHash } from "../hooks/use-reveal-hash";
import { FoldSection, type FoldSectionProps } from "./fold-section";

export type Fold = Pick<
  FoldSectionProps,
  "id" | "title" | "count" | "summary" | "description" | "flush"
> & {
  defaultOpen?: boolean;
  content: ReactNode;
};

type ReportSectionsProps = {
  hash: string;
  folds: Fold[];
};

export function ReportSections({ hash, folds }: ReportSectionsProps) {
  const t = useT();
  const sections = useOpenSections();
  useRevealHash(hash);
  return (
    <Section id="report-sections" title={t.report.sections.nav}>
      <div className="divide-y overflow-hidden rounded-xl border bg-card">
        {folds.map(({ defaultOpen = false, content, ...fold }) => (
          <FoldSection
            key={fold.id}
            {...fold}
            open={sections.isOpen(fold.id, defaultOpen)}
            onOpenChange={(open) => sections.setOpen(fold.id, open)}
          >
            {content}
          </FoldSection>
        ))}
      </div>
    </Section>
  );
}
