import type { ReactNode } from "react";
import { useT } from "@/common/hooks/use-locale";
import { StatusBadge } from "@/common/components/status-badge";
import type { Status } from "@/common/utils/status";
import { DoctorQuestions } from "./doctor-questions";
import { FindingList } from "./finding-list";
import { FollowUpList } from "./follow-up-list";
import { MarkerSections } from "./marker-sections";
import { PatternList } from "./pattern-list";
import { ReportNarrative } from "./report-narrative";
import { type Fold, ReportSections } from "./report-sections";
import { SettledList } from "./settled-list";
import { StatusCounts } from "./status-counts";
import { StudyList } from "./study-list";
import { UnmeasuredList } from "./unmeasured-list";
import { maxFindingCards } from "../config/findings";
import { alertStudyIds, studyTitle } from "../config/studies";
import type { MarkerFilter, ReportDetail } from "../types";

type ReportFoldsProps = {
  detail: ReportDetail;
  reportId: string;
  hash: string;
  filter: MarkerFilter;
  onFilterChange: (next: MarkerFilter) => void;
  hasLinkActions: boolean;
  links: ReactNode;
  note: ReactNode;
  episode: ReactNode;
};

export function ReportFolds({
  detail,
  reportId,
  hash,
  filter,
  onFilterChange,
  hasLinkActions,
  links,
  note,
  episode,
}: ReportFoldsProps) {
  const t = useT();
  const scored = [...detail.categories.flatMap((category) => category.markers), ...detail.derived];
  const { markerCount } = detail.header;
  const alertIds = alertStudyIds(detail.findings);
  const findings = detail.findings.slice(0, maxFindingCards);
  const severities = (items: { severity: Status }[]) =>
    items.map((item) => ({ status: item.severity }));
  const folds: (Fold & { shown: boolean })[] = [
    {
      id: "findings",
      title: t.report.findings.title,
      count: findings.length,
      summary: t.report.findings.description,
      flush: true,
      defaultOpen: true,
      shown: detail.findings.length > 0,
      content: <FindingList reportId={reportId} detail={detail} />,
    },
    {
      id: "studies",
      title: t.report.studies.title,
      description: t.report.studies.description,
      count: detail.studies.length + detail.files.images.length,
      summary:
        alertIds.size > 0 ? (
          <StatusBadge status="risk" count={alertIds.size} />
        ) : (
          detail.studies.map(studyTitle).join(", ")
        ),
      shown: detail.studies.length + detail.files.images.length > 0,
      content: (
        <StudyList studies={detail.studies} images={detail.files.images} alertIds={alertIds} />
      ),
    },
    {
      id: "markers",
      title: t.report.sections.markers,
      count: markerCount,
      summary: <StatusCounts items={scored} only={["risk", "watch"]} />,
      shown: markerCount > 0,
      content: (
        <MarkerSections
          reportId={reportId}
          detail={detail}
          filter={filter}
          onFilterChange={onFilterChange}
        />
      ),
    },
    {
      id: "patterns",
      title: t.report.patterns.title,
      description: t.report.patterns.description,
      count: detail.patterns.length,
      summary: <StatusCounts items={severities(detail.patterns)} />,
      shown: detail.patterns.length > 0,
      content: <PatternList reportId={reportId} items={detail.patterns} />,
    },
    {
      id: "narrative",
      title: t.report.narrative.title,
      shown: detail.narrative !== null,
      content: detail.narrative && (
        <ReportNarrative reportId={reportId} narrative={detail.narrative} detail={detail} />
      ),
    },
    {
      id: "follow-ups",
      title: t.report.sections.followUps,
      count: detail.followUps.length,
      summary: detail.followUps[0]?.title,
      shown: markerCount + detail.followUps.length > 0,
      content: <FollowUpList items={detail.followUps} />,
    },
    {
      id: "doctor-questions",
      title: t.report.sections.doctorQuestions,
      count: detail.doctorQuestions.length,
      summary: detail.doctorQuestions[0],
      shown: markerCount + detail.doctorQuestions.length > 0,
      content: <DoctorQuestions items={detail.doctorQuestions} />,
    },
    {
      id: "unmeasured",
      title: t.report.sections.unmeasured,
      count: detail.unmeasured.length,
      summary: detail.unmeasured.map((item) => item.name).join(", "),
      shown: markerCount + detail.unmeasured.length > 0,
      content: <UnmeasuredList items={detail.unmeasured} />,
    },
    {
      id: "settled",
      title: t.report.settled.title,
      description: t.report.settled.description,
      count: detail.settled.length,
      summary: detail.settled[0]?.title,
      shown: detail.settled.length > 0,
      content: <SettledList items={detail.settled} />,
    },
    {
      id: "links",
      title: t.report.links.title,
      description: t.report.links.description,
      count: detail.links.length || undefined,
      defaultOpen: detail.links.length > 0,
      shown: detail.links.length > 0 || hasLinkActions,
      content: links,
    },
    {
      id: "note",
      title: t.report.note.label,
      summary: detail.note ?? undefined,
      shown: true,
      content: note,
    },
    {
      id: "episode",
      title: t.episodes.report.title,
      shown: true,
      content: episode,
    },
  ].filter((fold) => fold.shown);

  return <ReportSections hash={hash} folds={folds} />;
}
