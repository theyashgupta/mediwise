import { Section } from "@/common/components/section";
import { ValueChart } from "@/common/components/value-chart";
import { useT } from "@/common/hooks/use-locale";
import { formatRange } from "@/common/utils/range-scale";
import type { Status } from "@/common/utils/status";
import { formatDelta } from "../config/marker";
import type { Bounds } from "../types";

type TrajectoryPoint = {
  key: string;
  day: string;
  date: string;
  value: number;
  status: Status;
  current: boolean;
};

type TrajectoryProps = {
  points: TrajectoryPoint[];
  band: Bounds | null;
  unit?: string;
  precision: number;
  today: Date;
};

export function Trajectory({ points, band, unit, precision, today }: TrajectoryProps) {
  const t = useT();
  const index = points.findIndex((point) => point.current);
  const current = points[index];
  const previous = points[index - 1];
  const change = current && previous && (
    <p className="text-sm text-muted-foreground">
      <span className="font-mono font-medium text-foreground">
        {formatDelta(current.value, previous.value, precision)}
        {unit ? ` ${unit}` : ""}
      </span>{" "}
      {t.markers.trajectory.since(previous.date)}
    </p>
  );
  const bandText =
    band && (band.low !== null || band.high !== null)
      ? t.markers.trajectory.band(
          formatRange({ low: band.low ?? undefined, high: band.high ?? undefined }, unit),
        )
      : "";

  return (
    <Section
      id="trajectory"
      title={t.markers.page.trajectory}
      action={change && <div className="hidden lg:block">{change}</div>}
    >
      {points.length < 2 ? (
        <p className="rounded-xl border bg-card p-5 text-muted-foreground">
          {t.markers.trajectory.first}
        </p>
      ) : (
        <div className="space-y-3 rounded-xl border bg-card p-5 lg:p-6">
          {change && <div className="lg:hidden">{change}</div>}
          <ValueChart
            points={points}
            band={band}
            bandLabel={bandText}
            unit={unit}
            precision={precision}
            today={today}
          />
        </div>
      )}
    </Section>
  );
}
