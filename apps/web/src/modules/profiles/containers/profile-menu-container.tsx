import { type Theme, useTheme } from "@/common/hooks/use-theme";
import { useSession, useSignOut } from "@/modules/auth";
import { useMe } from "@/modules/me";
import { ProfileMenu } from "../components/profile-menu";
import { useActiveProfile } from "../hooks/use-active-profile";
import { useSwitchProfile } from "../hooks/use-switch-profile";

export function ProfileMenuContainer() {
  const { profile, profiles } = useActiveProfile();
  const switchProfile = useSwitchProfile();
  const session = useSession();
  const signOut = useSignOut();
  const me = useMe();
  const { theme, setTheme } = useTheme();
  return (
    <ProfileMenu
      profiles={profiles}
      active={profile}
      account={session?.user.email}
      loadingAccount={session === undefined}
      credits={me.data?.credits}
      theme={theme}
      signingOut={signOut.isPending}
      onSelect={switchProfile}
      onThemeChange={(value) => setTheme(value as Theme)}
      onSignOut={() => signOut.mutate()}
    />
  );
}
