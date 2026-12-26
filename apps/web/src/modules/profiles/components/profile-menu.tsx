import { Link } from "@tanstack/react-router";
import { ChevronDown, Coins, LogOut, Monitor, Moon, Settings, Sun, Users } from "lucide-react";
import { getIntlTag, useT } from "@/common/hooks/use-locale";
import { Button } from "@/common/components/controls/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Profile } from "../types";
import { ProfileInitial } from "./profile-initial";
import { ProfileRadioItems } from "./profile-radio-items";

const themes = [
  { value: "light", icon: Sun },
  { value: "dark", icon: Moon },
  { value: "system", icon: Monitor },
] as const;

type ProfileMenuProps = {
  profiles: Profile[];
  active?: Profile;
  account?: string;
  loadingAccount: boolean;
  credits?: number;
  theme?: string;
  signingOut: boolean;
  onSelect: (id: string) => void;
  onThemeChange: (theme: string) => void;
  onSignOut: () => void;
};

export function ProfileMenu({
  profiles,
  active,
  account,
  loadingAccount,
  credits,
  theme,
  signingOut,
  onSelect,
  onThemeChange,
  onSignOut,
}: ProfileMenuProps) {
  const t = useT();
  const { menu } = t.me;
  const name = active?.name ?? t.common.loading;
  const current = themes.find((option) => option.value === theme) ?? themes[2];

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="h-10 gap-2 pr-2 pl-1.5"
              aria-label={t.profiles.switcher.menu(name)}
              data-testid="profile-menu"
            >
              <ProfileInitial
                name={active?.name}
                className="size-7 bg-secondary text-sm text-foreground"
              />
              <span className="hidden max-w-40 truncate text-sm font-medium @7xl:block">
                {name}
              </span>
              <ChevronDown className="text-muted-foreground" aria-hidden />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{name}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          {t.profiles.switcher.viewingFor}
        </DropdownMenuLabel>
        <ProfileRadioItems profiles={profiles} active={active} onSelect={onSelect} />
        <DropdownMenuItem asChild>
          <Link to="/profiles">
            <Users aria-hidden />
            {t.profiles.switcher.manage}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild data-testid="menu-settings">
          <Link to="/settings">
            <Settings aria-hidden />
            {menu.settings}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild data-testid="menu-credits">
          <Link to="/credits">
            <Coins aria-hidden />
            <span className="flex-1">{t.shell.pages.credits}</span>
            {credits !== undefined && (
              <span className="text-xs text-muted-foreground">
                {Math.max(credits, 0).toLocaleString(getIntlTag())}
              </span>
            )}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger data-testid="menu-theme">
            <current.icon aria-hidden />
            <span className="flex-1">{menu.theme}</span>
            <span className="text-xs text-muted-foreground">{menu[current.value]}</span>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-48">
            <DropdownMenuRadioGroup value={theme} onValueChange={onThemeChange}>
              {themes.map(({ value, icon: Icon }) => (
                <DropdownMenuRadioItem key={value} value={value}>
                  <Icon aria-hidden />
                  {menu[value]}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="font-normal">
          <span className="block text-xs text-muted-foreground">{menu.signedInAs}</span>
          <span className="block truncate font-medium">
            {account ?? (loadingAccount ? menu.loadingAccount : menu.unavailable)}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuItem disabled={signingOut} onSelect={onSignOut} data-testid="sign-out">
          <LogOut aria-hidden />
          {signingOut ? menu.signingOut : menu.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
