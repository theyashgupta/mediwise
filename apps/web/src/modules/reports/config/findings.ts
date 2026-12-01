import type { Finding, ReportDetail } from "../types";
import { studyTitle } from "./studies";

export const maxFindingCards = 6;

/**
 * Names the markers and studies a finding cites, from the report that holds the finding.
 *
 * @remarks
 * A citation the report cannot name is left out, so a chip never shows a raw key or id.
 */
export function findingChips(
  finding: Pick<Finding, "citedKeys" | "citedStudyIds">,
  report: Pick<ReportDetail, "categories" | "derived" | "studies">,
) {
  const names = new Map(
    [...report.categories.flatMap((category) => category.markers), ...report.derived].map(
      (marker) => [marker.markerKey, marker.name],
    ),
  );
  const studies = new Map(report.studies.map((study) => [study.id, studyTitle(study)]));
  return {
    markers: finding.citedKeys.flatMap((key) => {
      const name = names.get(key);
      return name ? [{ key, name }] : [];
    }),
    studies: finding.citedStudyIds.flatMap((id) => {
      const title = studies.get(id);
      return title ? [{ id, title }] : [];
    }),
  };
}

const fillerWords = new Set([
  "a",
  "an",
  "and",
  "are",
  "at",
  "fell",
  "from",
  "in",
  "is",
  "it",
  "now",
  "of",
  "on",
  "rose",
  "the",
  "this",
  "to",
  "visit",
  "was",
  "with",
]);

/** Splits text into lowercase words without the punctuation around them. */
function words(text: string) {
  return text
    .toLowerCase()
    .split(/\s+/)
    .map((word) => word.replace(/^[("'“]+|[)"'”.,:;?]+$/g, ""))
    .filter(Boolean);
}

/**
 * Returns the body of a finding without the sentences that only repeat its title.
 *
 * @remarks
 * The engine writes the title and Claude writes the body, so both often give the same values. A sentence goes only when
 * each of its words is in the title or is a filler word, so a sentence with one new fact stays.
 */
export function findingBody(title: string, body: string) {
  const known = new Set(words(title));
  return body
    .split(/(?<=[.?])\s+/)
    .filter(
      (sentence) => !words(sentence).every((word) => known.has(word) || fillerWords.has(word)),
    )
    .join(" ");
}
