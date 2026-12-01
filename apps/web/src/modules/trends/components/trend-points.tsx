import { Link } from "@tanstack/react-router";
import { StatusBadge } from "@/common/components/status-badge";
import { useT } from "@/common/hooks/use-locale";
import { cn } from "@/lib/utils";
import { MarkerValue, markerLink, studiesLink } from "@/modules/reports";
import type { TrendDetail } from "../types";

type TrendPointsProps = {
  markerKey: string;
  category: string;
  points: (TrendDetail["points"][number] & { date: string })[];
  unit: string | null;
  precision: number;
};

const cell = "px-3 py-3 sm:p-4";

export function TrendPoints({ markerKey, category, points, unit, precision }: TrendPointsProps) {
  const t = useT();
  const rows = points
    .toReversed()
    .flatMap((point) => [point, ...point.sameDay.map((other) => ({ ...other, date: point.date }))]);
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <table className="w-full text-left">
        <thead className="border-b text-sm text-muted-foreground">
          <tr>
            <th scope="col" className={cn(cell, "font-medium")}>
              {t.trends.columns.date}
            </th>
            <th scope="col" className={cn(cell, "hidden font-medium sm:table-cell")}>
              {t.common.chart.lab}
            </th>
            <th scope="col" className={cn(cell, "text-right font-medium")}>
              {t.common.chart.value}
            </th>
            <th scope="col" className={cn(cell, "font-medium")}>
              {t.trends.columns.status}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((point) => {
            const lab = point.labName ?? t.common.chart.notPrinted;
            return (
              <tr key={point.reportId} data-testid={`trend-point-${point.reportId}`}>
                <td className={cell}>
                  <Link
                    {...(category === "studies"
                      ? studiesLink(point.reportId)
                      : markerLink(point.reportId, markerKey))}
                    className="whitespace-nowrap hover:underline"
                  >
                    {point.date}
                  </Link>
                  <span className="block text-sm text-muted-foreground sm:hidden">{lab}</span>
                </td>
                <td className={cn(cell, "hidden text-muted-foreground sm:table-cell")}>{lab}</td>
                <td className={cn(cell, "text-right")}>
                  <MarkerValue
                    value={point.value}
                    valueText={null}
                    unit={unit}
                    precision={precision}
                  />
                </td>
                <td className={cell}>
                  <StatusBadge status={point.status} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
