import { conditionValue, MarkerChip } from "@/modules/reports";
import type { PatternTrend, Suggestion } from "../types";

type MarkerChipListProps = {
  label: string;
  markers: Suggestion["markers"] | PatternTrend["matched"];
};

export function MarkerChipList({ label, markers }: MarkerChipListProps) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1.5">
      {markers.map((marker) => (
        <li key={marker.name}>
          <MarkerChip
            reportId={marker.reportId}
            markerKey={marker.markerKey}
            value={conditionValue(marker.value, marker.unit ?? "")}
          >
            {marker.name}
          </MarkerChip>
        </li>
      ))}
    </ul>
  );
}
