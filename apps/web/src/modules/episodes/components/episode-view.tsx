import { Link } from "@tanstack/react-router";
import { CappedList } from "@/common/components/capped-list";
import { Section } from "@/common/components/section";
import { StatusBadge } from "@/common/components/status-badge";
import { StatTile } from "@/common/components/surface/stat-tile";
import { useT } from "@/common/hooks/use-locale";
import type { Status } from "@/common/utils/status";
import { formatValue } from "@/modules/markers";
import { episodeDays, formatEpisodeDate, studyLabel } from "../config/episodes";
import type { EpisodeDetail, RepeatedMarker } from "../types";

type EpisodeViewProps = {
  episode: EpisodeDetail;
};

type Point = RepeatedMarker["points"][number];

function statusOf(status: Point["status"]): Status {
  return status ?? "unknown";
}

function withUnit(value: number, precision: number, unit: string | null) {
  return `${formatValue(value, precision)}${unit && unit !== "ratio" ? ` ${unit}` : ""}`;
}

function MarkerName({ markerKey, name }: { markerKey: string; name: string }) {
  return (
    <Link
      to="/trends/$markerKey"
      params={{ markerKey }}
      className="font-medium underline-offset-4 hover:underline"
    >
      {name}
    </Link>
  );
}

export function EpisodeView({ episode }: EpisodeViewProps) {
  const t = useT();
  const text = t.episodes.page;
  const { timeline, repeated, studies, outstanding } = episode;
  const rowClass =
    "grid gap-2 px-4 py-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)_auto] sm:items-center sm:gap-4";
  const outstandingRows = [
    ...outstanding.markers.map((marker) => ({
      key: marker.markerKey,
      row: (
        <div className={rowClass}>
          <MarkerName markerKey={marker.markerKey} name={marker.name} />
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-sm">
              {marker.value === null
                ? marker.valueText
                : withUnit(marker.value, marker.precision, marker.unit)}
            </span>
            <StatusBadge status={marker.status} />
          </span>
          <span className="text-sm text-muted-foreground">{formatEpisodeDate(marker.date)}</span>
        </div>
      ),
    })),
    ...outstanding.studies.map((study) => ({
      key: study.studyId,
      row: (
        <div className={rowClass}>
          <Link
            to="/reports/$reportId"
            params={{ reportId: study.reportId }}
            className="font-medium underline-offset-4 hover:underline"
          >
            {studyLabel(study.kind, study.bodyRegion)}
          </Link>
          <span className="text-sm">{study.line}</span>
          <span className="text-sm text-muted-foreground">{formatEpisodeDate(study.date)}</span>
        </div>
      ),
    })),
  ];

  return (
    <div className="space-y-8 lg:space-y-10">
      <div className="space-y-6">
        <section aria-label={text.summary}>
          <p className="max-w-measure text-lg text-pretty" data-testid="episode-summary">
            {episode.summary.join(" ")}
          </p>
        </section>
        <dl className="grid grid-cols-3 gap-2 sm:max-w-xl">
          <StatTile label={text.stats.reports} value={timeline.length} className="px-3 py-2" />
          <StatTile
            label={text.stats.days}
            value={episode.from && episode.to ? episodeDays(episode.from, episode.to) : 0}
            className="px-3 py-2"
          />
          <StatTile label={text.stats.repeated} value={repeated.length} className="px-3 py-2" />
        </dl>
      </div>

      <Section id="episode-timeline" title={text.timeline.title}>
        {timeline.length > 0 ? (
          <ol className="space-y-4 border-l pl-6" data-testid="episode-timeline">
            {timeline.map((row) => (
              <li key={row.reportId}>
                <p className="text-sm text-muted-foreground">{formatEpisodeDate(row.date)}</p>
                <Link
                  to="/reports/$reportId"
                  params={{ reportId: row.reportId }}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {row.title ?? text.timeline.unnamedReport}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {[
                    row.markerCount > 0 && text.timeline.markers(row.markerCount, row.flaggedCount),
                    ...row.studies.map((study) => studyLabel(study.kind, study.bodyRegion)),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-muted-foreground">{text.timeline.empty}</p>
        )}
      </Section>

      <Section id="episode-repeated" title={text.repeated.title} count={repeated.length}>
        {repeated.length > 0 ? (
          <div className="rounded-xl border bg-card" data-testid="episode-repeated">
            <CappedList items={repeated} itemKey={(marker) => marker.markerKey}>
              {(marker) => {
                const first = marker.points[0];
                const last = marker.points.at(-1);
                return (
                  <div className={rowClass}>
                    <MarkerName markerKey={marker.markerKey} name={marker.name} />
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-sm">
                        {marker.points
                          .map(({ value }) => formatValue(value, marker.precision))
                          .join(" → ")}
                        {marker.unit && marker.unit !== "ratio" ? ` ${marker.unit}` : ""}
                      </span>
                      {first && last && (
                        <span className="flex items-center gap-2">
                          {statusOf(first.status) !== statusOf(last.status) && (
                            <span className="text-sm text-muted-foreground">
                              {text.repeated.from(t.common.status[statusOf(first.status)])}
                            </span>
                          )}
                          <StatusBadge status={statusOf(last.status)} />
                        </span>
                      )}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {text.direction[marker.direction]}
                    </span>
                  </div>
                );
              }}
            </CappedList>
          </div>
        ) : (
          <p className="text-muted-foreground">{text.repeated.empty}</p>
        )}
      </Section>

      {studies.length > 0 && (
        <Section
          id="episode-studies"
          title={text.studies.title}
          description={text.studies.description}
        >
          <ul className="space-y-3">
            {studies.map((study) => (
              <li key={study.studyId} className="space-y-1 rounded-xl border bg-card p-4">
                <p className="text-sm text-muted-foreground">{formatEpisodeDate(study.date)}</p>
                <Link
                  to="/reports/$reportId"
                  params={{ reportId: study.reportId }}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {studyLabel(study.kind, study.bodyRegion)}
                </Link>
                <p className="max-w-measure whitespace-pre-line">
                  {study.impression ?? text.studies.noImpression}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section
        id="episode-outstanding"
        title={text.outstanding.title}
        count={outstandingRows.length}
        description={outstandingRows.length > 0 ? text.outstanding.description : undefined}
      >
        {outstandingRows.length > 0 ? (
          <div className="rounded-xl border bg-card" data-testid="episode-outstanding">
            <CappedList items={outstandingRows} itemKey={(item) => item.key}>
              {(item) => item.row}
            </CappedList>
          </div>
        ) : (
          <p className="text-muted-foreground">{text.outstanding.empty}</p>
        )}
      </Section>
    </div>
  );
}
