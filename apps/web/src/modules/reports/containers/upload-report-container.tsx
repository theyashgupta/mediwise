import { Link, useNavigate } from "@tanstack/react-router";
import { Camera, CircleAlert, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { useT } from "@/common/hooks/use-locale";
import { PageHeader } from "@/common/components/page-header";
import { ProblemError } from "@/common/utils/problem-error";
import { Button } from "@/common/components/controls/button";
import { creditsLeftLabel } from "@/modules/credits";
import { useSession } from "@/modules/auth";
import { ConsentGateContainer, useMe, useRefreshConsents } from "@/modules/me";
import { ProfileSwitcherContainer, useActiveProfile } from "@/modules/profiles";
import { DropZone } from "../components/drop-zone";
import { FilePreviewList } from "../components/file-preview-list";
import { sharedFilesLine } from "../config/shared-files";
import { usePhotoFlags } from "../hooks/use-photo-flags";
import { useSelectedFiles } from "../hooks/use-selected-files";
import { useSharedFiles } from "../hooks/use-shared-files";
import { useUploadReport } from "../hooks/use-upload-report";

export function UploadReportContainer() {
  const t = useT();
  const navigate = useNavigate();
  const { profile } = useActiveProfile();
  const me = useMe();
  const session = useSession();
  const refreshConsents = useRefreshConsents();
  const selected = useSelectedFiles();
  const photoFlags = usePhotoFlags(selected.files);
  const sharedCount = useSharedFiles(selected.add);
  const { upload, progress } = useUploadReport();
  const uploading = upload.isPending;
  const messages = upload.error ? [...selected.errors, upload.error.message] : selected.errors;
  const [retryAfterConsent, setRetryAfterConsent] = useState(false);

  function submit() {
    if (!profile) return;
    upload.mutate(
      { profileId: profile.id, files: selected.files },
      {
        onSuccess: (id) => navigate({ to: "/reports/$reportId", params: { reportId: id } }),
        onError: (error) => {
          if (error instanceof ProblemError && error.status === 402)
            void navigate({ to: "/credits" });
          if (error instanceof ProblemError && error.status === 403) {
            setRetryAfterConsent(true);
            void refreshConsents();
          }
        },
      },
    );
  }

  return (
    <>
      <PageHeader title={t.reports.upload.title} description={t.reports.upload.description} />
      <div className="[&>[data-testid=consent-gate]]:max-w-2xl">
        <ConsentGateContainer
          signUpConsentVersion={
            session === undefined
              ? undefined
              : (session?.user.user_metadata.consent_version ?? null)
          }
          onGiven={() => {
            if (!retryAfterConsent) return;
            setRetryAfterConsent(false);
            submit();
          }}
        >
          <div className="grid max-w-2xl gap-4 lg:max-w-none lg:grid-cols-[minmax(0,40rem)_minmax(0,1fr)] lg:gap-x-10 lg:[&>*]:col-start-1">
            <DropZone
              disabled={uploading}
              onFiles={(files) => {
                upload.reset();
                selected.add(files);
              }}
            />
            <p className="flex items-start gap-2 text-sm text-muted-foreground lg:col-start-2! lg:row-span-6 lg:row-start-1 lg:max-w-[32ch] lg:pt-2">
              <Camera className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t.reports.upload.tips.join(" ")}
            </p>
            {sharedCount > 0 && selected.files.length > 0 && (
              <p role="status" className="text-sm">
                {sharedFilesLine(sharedCount)}
              </p>
            )}
            {selected.files.length > 0 && (
              <FilePreviewList
                files={selected.files}
                progress={progress}
                photoFlags={photoFlags}
                uploading={uploading}
                onRemove={(index) => {
                  upload.reset();
                  selected.remove(index);
                }}
              />
            )}
            {messages.length > 0 && (
              <ul
                role="alert"
                className="space-y-1 rounded-xl border bg-card p-4 text-sm text-destructive"
              >
                {messages.map((message) => (
                  <li key={message} className="flex items-start gap-2">
                    <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                    {message}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-card px-4 py-2 text-sm">
              <span className="text-muted-foreground">{t.reports.upload.reportFor}</span>
              <span className="ml-auto">
                <ProfileSwitcherContainer placement="inline" />
              </span>
            </div>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <Button
                size="lg"
                data-testid="upload-submit"
                onClick={submit}
                disabled={
                  !profile || selected.files.length === 0 || selected.errors.length > 0 || uploading
                }
              >
                {uploading && <LoaderCircle className="animate-spin" aria-hidden />}
                {uploading ? t.reports.upload.uploading : t.reports.upload.submit}
              </Button>
              {me.data && (
                <Link
                  to="/credits"
                  className="inline-flex min-h-11 items-center justify-center text-sm text-muted-foreground hover:underline md:min-h-0"
                >
                  {creditsLeftLabel(me.data.credits)}
                </Link>
              )}
            </div>
          </div>
        </ConsentGateContainer>
      </div>
    </>
  );
}
