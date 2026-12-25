import { SheetContent } from "@/common/components/controls/overlay-content";
import type { ProfileInput } from "@mediwise/shared";
import { useT } from "@/common/hooks/use-locale";
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Profile } from "../types";
import { ProfileForm } from "./profile-form";

type ProfileSheetProps = {
  open: boolean;
  profile?: Profile;
  submitting: boolean;
  error?: string;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ProfileInput) => void;
};

export function ProfileSheet({
  open,
  profile,
  submitting,
  error,
  onOpenChange,
  onSubmit,
}: ProfileSheetProps) {
  const text = useT().profiles.sheet;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{profile ? text.editTitle : text.addTitle}</SheetTitle>
          <SheetDescription>{text.description}</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          <ProfileForm
            key={profile?.id ?? "new"}
            defaultValues={
              profile && {
                name: profile.name,
                relation: profile.relation,
                dateOfBirth: profile.dateOfBirth ?? "",
                sex: profile.sex ?? undefined,
                ancestry: profile.ancestry,
                permissionConfirmed: profile.permissionConfirmedAt !== null,
                guardianConfirmed: profile.guardianConfirmedAt !== null,
              }
            }
            isSelf={profile?.isSelf ?? false}
            approximateBirth={profile?.dateOfBirthApproximate}
            submitLabel={profile ? text.save : text.add}
            submitting={submitting}
            error={error}
            onSubmit={onSubmit}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
