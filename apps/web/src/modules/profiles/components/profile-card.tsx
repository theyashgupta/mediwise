import { Link } from "@tanstack/react-router";
import { CalendarRange, Pencil, Trash2 } from "lucide-react";
import { useT } from "@/common/hooks/use-locale";
import { ageOn } from "@/common/utils/age";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/common/components/controls/button";
import { IconButton } from "@/common/components/controls/icon-button";
import type { Profile } from "../types";
import { ProfileCsvButton } from "./profile-csv-button";
import { initial } from "@/common/utils/initial";

type ProfileCardProps = {
  profile: Profile;
  onEdit: () => void;
  onRemove: () => void;
  downloading: boolean;
  downloadError?: string;
  onDownload: () => void;
};

export function ProfileCard({
  profile,
  onEdit,
  onRemove,
  downloading,
  downloadError,
  onDownload,
}: ProfileCardProps) {
  const t = useT();
  const text = t.profiles.card;
  const details = [
    t.profiles.relation[profile.relation],
    profile.dateOfBirth ? text.years(ageOn(profile.dateOfBirth)) : text.dateOfBirthMissing,
    profile.reportCount === 0 ? text.noReports : text.reports(profile.reportCount),
  ];
  return (
    <article
      className="flex h-full flex-col gap-4 rounded-xl border bg-card px-4 py-4"
      data-testid="profile-card"
    >
      <div className="flex items-center gap-3 max-[22.5rem]:flex-wrap">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 font-medium text-primary uppercase"
          aria-hidden
        >
          {initial(profile.name)}
        </span>
        <div className="min-w-0 flex-1 max-[22.5rem]:basis-32">
          <h2 className="truncate font-medium">{profile.name}</h2>
          <p className="text-sm text-muted-foreground">{details.join(" · ")}</p>
          {profile.dateOfBirthApproximate && (
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <Badge variant="secondary">{t.profiles.approximate}</Badge>
              {t.profiles.approximateBirthNote}
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-1 max-[22.5rem]:ml-auto">
          {profile.reportCount >= 2 && (
            <Button variant="ghost" className="size-11 px-0 md:size-10" asChild>
              <Link
                to="/year-review"
                search={{ profileId: profile.id }}
                aria-label={text.yearReview(profile.name)}
              >
                <CalendarRange aria-hidden />
              </Link>
            </Button>
          )}
          <IconButton onClick={onEdit} label={text.edit(profile.name)}>
            <Pencil aria-hidden />
          </IconButton>
          {!profile.isSelf && (
            <IconButton
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={onRemove}
              label={text.remove(profile.name)}
            >
              <Trash2 aria-hidden />
            </IconButton>
          )}
        </div>
      </div>
      <ProfileCsvButton
        caption={t.profiles.rows(profile.valueCount)}
        downloading={downloading}
        error={downloadError}
        onDownload={onDownload}
      />
    </article>
  );
}
