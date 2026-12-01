import { Link } from "@tanstack/react-router";
import { FileText } from "lucide-react";
import { CappedList } from "@/common/components/capped-list";
import { StatusBadge } from "@/common/components/status-badge";
import { useT } from "@/common/hooks/use-locale";
import { Badge } from "@/components/ui/badge";
import { findingBody, findingChips, maxFindingCards } from "../config/findings";
import { chipClass, markerLink } from "../config/report";
import type { Finding, ReportDetail } from "../types";
import { MarkerChip } from "./marker-chip";
import { SequenceSteps } from "./sequence-steps";

type FindingListProps = {
  reportId: string;
  detail: ReportDetail;
};

const shownFirst = 2;

function FindingItem({
  reportId,
  finding,
  detail,
}: FindingListProps & {
  finding: Finding;
}) {
  const t = useT();
  const chips = findingChips(finding, detail);
  const only = chips.markers.length === 1 && chips.studies.length === 0 ? chips.markers[0] : null;
  const body = findingBody(finding.title, finding.body);
  return (
    <article data-testid={`finding-${finding.kind}`} className="space-y-2 px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <h4 className="min-w-0 font-medium text-balance break-words">
          {only ? (
            <Link
              {...markerLink(reportId, only.key)}
              className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              {finding.title}
            </Link>
          ) : (
            finding.title
          )}
        </h4>
        <span className="shrink-0">
          <StatusBadge status={finding.severity} />
        </span>
      </div>
      {body && <p className="text-sm text-muted-foreground">{body}</p>}
      {finding.sequence && <SequenceSteps sequence={finding.sequence} />}
      {!only && chips.markers.length + chips.studies.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={t.report.findings.cited}>
          {chips.studies.map((study) => (
            <li key={study.id}>
              <Badge asChild variant="outline" className={chipClass}>
                <a href={`#study-${study.id}`}>
                  <FileText aria-hidden />
                  {study.title}
                </a>
              </Badge>
            </li>
          ))}
          {chips.markers.map((marker) => (
            <li key={marker.key}>
              <MarkerChip reportId={reportId} markerKey={marker.key}>
                {marker.name}
              </MarkerChip>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function FindingList({ reportId, detail }: FindingListProps) {
  return (
    <CappedList
      items={detail.findings.slice(0, maxFindingCards)}
      first={shownFirst}
      itemKey={(finding) => finding.title}
      className="border-t"
    >
      {(finding) => <FindingItem reportId={reportId} finding={finding} detail={detail} />}
    </CappedList>
  );
}
