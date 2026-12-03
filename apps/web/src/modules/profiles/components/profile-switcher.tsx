import { Link } from "@tanstack/react-router";
import { ChevronsUpDown, Users } from "lucide-react";
import { useT } from "@/common/hooks/use-locale";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Profile } from "../types";
import { ProfileInitial } from "./profile-initial";
import { ProfileRadioItems } from "./profile-radio-items";

type ProfileSwitcherProps = {
  profiles: Profile[];
  active?: Profile;
  onSelect: (id: string) => void;
};

export function ProfileSwitcher({ profiles, active, onSelect }: ProfileSwitcherProps) {
  const t = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-testid="profile-switcher-inline"
        className="flex h-8 max-w-full min-w-0 items-center gap-2 rounded-lg px-1.5 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[state=open]:bg-accent"
      >
        <ProfileInitial name={active?.name} className="size-6 text-xs" />
        <span className="truncate text-sm font-medium">{active?.name ?? t.common.loading}</span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="start" className="w-60">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          {t.profiles.switcher.viewingFor}
        </DropdownMenuLabel>
        <ProfileRadioItems profiles={profiles} active={active} onSelect={onSelect} />
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/profiles">
            <Users aria-hidden />
            {t.profiles.switcher.manage}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
