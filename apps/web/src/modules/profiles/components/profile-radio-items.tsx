import { useT } from "@/common/hooks/use-locale";
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import type { Profile } from "../types";
import { ProfileInitial } from "./profile-initial";

type ProfileRadioItemsProps = {
  profiles: Profile[];
  active?: Profile;
  onSelect: (id: string) => void;
};

export function ProfileRadioItems({ profiles, active, onSelect }: ProfileRadioItemsProps) {
  const t = useT();
  return (
    <DropdownMenuRadioGroup value={active?.id} onValueChange={onSelect}>
      {profiles.map((profile) => (
        <DropdownMenuRadioItem key={profile.id} value={profile.id} data-testid="profile-option">
          <ProfileInitial name={profile.name} className="size-5 text-xs" />
          <span className="min-w-0 flex-1 wrap-anywhere">{profile.name}</span>
          <span className="shrink-0 text-xs text-muted-foreground">
            {t.profiles.relation[profile.relation]}
          </span>
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}
