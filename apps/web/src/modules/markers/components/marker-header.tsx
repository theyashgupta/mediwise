import { StatusBadge } from "@/common/components/status-badge";
import { useT } from "@/common/hooks/use-locale";
import { formatRange } from "@/common/utils/range-scale";
import { MarkerValue } from "@/modules/reports";
import type { MarkerDetail } from "../types";

type MarkerHeaderProps = {
  marker: MarkerDetail["marker"];
};

export function MarkerHeader({ marker }: MarkerHeaderProps) {
  const lab = marker.labRange;
  const unit = marker.unit && marker.unit !== "ratio" ? marker.unit : undefined;
  const t = useT();
  return (
    <header className="space-y-4">
      <div className="space-y-1">
        <h1 className="font-display text-display text-balance">{marker.name}</h1>
        {marker.description && (
          <p className="max-w-measure text-sm text-muted-foreground lg:text-base">
            {marker.description}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <MarkerValue
          value={marker.value}
          valueText={marker.valueText}
          unit={marker.unit}
          precision={marker.precision}
          printed={marker.printed}
          equation={marker.equation}
          className="text-3xl tracking-tight"
        />
        <StatusBadge status={marker.status} />
        <p className="w-full text-sm text-muted-foreground lg:ml-2 lg:w-auto">
          {lab
            ? t.markers.header.labRange(
                formatRange({ low: lab.low ?? undefined, high: lab.high ?? undefined }, unit),
              )
            : t.markers.header.noLabRange}
        </p>
      </div>
    </header>
  );
}
