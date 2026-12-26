import { maxReportTitleLength } from "@mediwise/shared";
import { useState } from "react";
import { FormError } from "@/common/components/form-error";
import { getIntlTag, useT } from "@/common/hooks/use-locale";
import { Button } from "@/common/components/controls/button";
import { Input } from "@/common/components/controls/input";

type ReportTitleProps = {
  title: string;
  edited: boolean;
  saving: boolean;
  failed: boolean;
  onSave: (title: string) => void;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
};

export function ReportTitle({
  title,
  edited,
  saving,
  failed,
  onSave,
  editing,
  onEditingChange,
}: ReportTitleProps) {
  const t = useT();
  const [draft, setDraft] = useState(title);
  const error = failed && <FormError message={t.report.rename.saveError} />;

  if (!editing) {
    return (
      <div className="space-y-2">
        <h1 className="font-display text-display text-balance wrap-anywhere">{title}</h1>
        {error}
      </div>
    );
  }

  return (
    <form
      className="w-full max-w-md space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        const next = draft.trim();
        if (next && next !== title) onSave(next);
        onEditingChange(false);
      }}
    >
      <h1 className="sr-only">{title}</h1>
      <label htmlFor="report-title" className="text-sm font-medium">
        {t.report.rename.label}
      </label>
      <Input
        id="report-title"
        value={draft}
        maxLength={maxReportTitleLength}
        autoFocus
        aria-describedby="report-title-help"
        onChange={(event) => setDraft(event.target.value)}
      />
      <div className="flex justify-between gap-4 text-sm text-muted-foreground">
        <p id="report-title-help">{t.report.rename.help}</p>
        <p className="shrink-0 tabular-nums">
          {t.report.rename.characters(
            draft.length.toLocaleString(getIntlTag()),
            maxReportTitleLength.toLocaleString(getIntlTag()),
          )}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={saving || !draft.trim()}>
          {t.report.rename.save}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => onEditingChange(false)}>
          {t.report.rename.cancel}
        </Button>
        {edited && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => {
              onSave("");
              onEditingChange(false);
            }}
          >
            {t.report.rename.restore}
          </Button>
        )}
      </div>
    </form>
  );
}
