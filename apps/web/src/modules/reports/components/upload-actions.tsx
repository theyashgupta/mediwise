import { Link } from "@tanstack/react-router";
import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { useT } from "@/common/hooks/use-locale";
import { Button } from "@/common/components/controls/button";
import { creditsLeftLabel } from "@/modules/credits";

type UploadActionsProps = {
  switcher: ReactNode;
  credits: number | undefined;
  uploading: boolean;
  disabled: boolean;
  onSubmit: () => void;
};

export function UploadActions({
  switcher,
  credits,
  uploading,
  disabled,
  onSubmit,
}: UploadActionsProps) {
  const t = useT();
  return (
    <>
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-card px-4 py-2 text-sm">
        <span className="text-muted-foreground">{t.reports.upload.reportFor}</span>
        <span className="ml-auto">{switcher}</span>
      </div>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <Button size="lg" data-testid="upload-submit" onClick={onSubmit} disabled={disabled}>
          {uploading && <LoaderCircle className="animate-spin" aria-hidden />}
          {uploading ? t.reports.upload.uploading : t.reports.upload.submit}
        </Button>
        {credits !== undefined && (
          <Link
            to="/credits"
            className="inline-flex min-h-11 items-center justify-center text-sm text-muted-foreground hover:underline md:min-h-0"
          >
            {creditsLeftLabel(credits)}
          </Link>
        )}
      </div>
    </>
  );
}
