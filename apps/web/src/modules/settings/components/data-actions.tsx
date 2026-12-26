import { Download } from "lucide-react";
import { useT } from "@/common/hooks/use-locale";
import type { ExportFiles } from "../types";
import { SettingActionRow } from "./setting-row";

type DataActionsProps = {
  downloading: boolean;
  files: ExportFiles;
  error?: string;
  onDownload: () => void;
  csv?: { caption: string; downloading: boolean; error?: string; onDownload: () => void };
};

function ErrorLine({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="px-4 py-3 text-sm text-destructive">
      {message}
    </p>
  );
}

export function DataActions({ downloading, files, error, onDownload, csv }: DataActionsProps) {
  const t = useT();
  return (
    <>
      <SettingActionRow
        label={downloading ? t.settings.data.preparing : t.settings.data.download}
        hint={t.settings.data.downloadHint}
        icon={<Download aria-hidden />}
        onClick={onDownload}
        disabled={downloading}
        data-testid="export-download"
      />
      {files.length > 0 && (
        <div className="space-y-2 px-4 py-3" data-testid="export-files">
          <p className="text-sm font-medium">{t.settings.data.files}</p>
          <ul className="space-y-1 text-sm">
            {files.map((file) => (
              <li key={file.url}>
                <a
                  href={file.url}
                  download={file.name}
                  className="break-all text-primary underline-offset-4 hover:underline"
                  data-testid="export-file"
                >
                  {file.name}
                </a>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">{t.settings.data.filesExpire}</p>
        </div>
      )}
      <ErrorLine message={error} />
      {csv && (
        <>
          <SettingActionRow
            label={csv.downloading ? t.profiles.csv.preparing : t.profiles.csv.download}
            hint={csv.caption}
            icon={<Download aria-hidden />}
            onClick={csv.onDownload}
            disabled={csv.downloading}
            data-testid="profile-csv"
          />
          <ErrorLine message={csv.error} />
        </>
      )}
    </>
  );
}
