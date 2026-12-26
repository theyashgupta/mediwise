import { type Status, statusStyles } from "@/common/utils/status";
import { cn } from "@/lib/utils";
import { sparklinePoints } from "../config/trends";

type SparklineProps = {
  values: number[];
  status?: Status;
  width?: number;
  height?: number;
};

export function Sparkline({ values, status, width = 96, height = 28 }: SparklineProps) {
  const points = sparklinePoints(values, width, height);
  const last = points.at(-1);
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className="shrink-0 overflow-visible"
    >
      <polyline
        points={points.map(({ x, y }) => `${x},${y}`).join(" ")}
        fill="none"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        className="stroke-muted-foreground opacity-70"
      />
      {last &&
        (status ? (
          <circle
            cx={last.x}
            cy={last.y}
            r="3.5"
            strokeWidth="1.5"
            className={cn("stroke-card", statusStyles[status].fill)}
          />
        ) : (
          <line
            x1={last.x}
            x2={last.x}
            y1={last.y - 5}
            y2={last.y + 5}
            strokeWidth="2"
            strokeLinecap="round"
            className="stroke-primary"
          />
        ))}
    </svg>
  );
}
