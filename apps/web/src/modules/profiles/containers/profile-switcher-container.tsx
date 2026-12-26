import { ProfileSwitcher } from "../components/profile-switcher";
import { useActiveProfile } from "../hooks/use-active-profile";
import { useSwitchProfile } from "../hooks/use-switch-profile";

export function ProfileSwitcherContainer() {
  const { profile, profiles } = useActiveProfile();
  const switchProfile = useSwitchProfile();
  return <ProfileSwitcher profiles={profiles} active={profile} onSelect={switchProfile} />;
}
