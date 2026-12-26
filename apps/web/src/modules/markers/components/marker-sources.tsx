import { ExternalLink } from "lucide-react";
import { useT } from "@/common/hooks/use-locale";
import type { MarkerDetail } from "../types";

type MarkerSourcesProps = {
  sources: MarkerDetail["sources"];
  calibratedId: string | undefined;
};

export function MarkerSources({ sources, calibratedId }: MarkerSourcesProps) {
  const t = useT();
  const ordered = [
    ...sources.filter((source) => source.id === calibratedId),
    ...sources.filter((source) => source.id !== calibratedId),
  ];
  return (
    <ul className="space-y-2 text-sm text-muted-foreground">
      {ordered.map((source) => (
        <li key={source.id}>
          {source.url ? (
            <a
              href={source.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-start gap-1.5 underline-offset-4 transition-colors hover:text-foreground hover:underline"
            >
              {source.title} ({source.year})
              <ExternalLink className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            </a>
          ) : (
            <span>
              {source.title} ({source.year})
            </span>
          )}
          {source.id === calibratedId && (
            <span className="block text-xs">{t.markers.sit.calibratedSource}</span>
          )}
        </li>
      ))}
    </ul>
  );
}
