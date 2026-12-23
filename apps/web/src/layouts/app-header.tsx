import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { LogoMark } from "@/common/components/brand/logo";
import { useT } from "@/common/hooks/use-locale";
import { ThemeToggle } from "@/common/components/theme-toggle";
import { cn } from "@/lib/utils";
import { UserMenuContainer } from "@/modules/me";
import { ProfileSwitcherContainer } from "@/modules/profiles";
import { focusRing } from "./nav";

/**
 * Returns true once the window scrolls away from the top.
 */
function useScrolled() {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 0);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return scrolled;
}

export function AppHeader() {
  const scrolled = useScrolled();
  const t = useT();

  return (
    <header
      className={cn(
        "sticky top-0 z-30 flex h-[calc(--spacing(12)+var(--safe-top))] pt-(--safe-top) shrink-0 items-center gap-2 border-b px-4 transition-colors duration-(--duration-fast) motion-reduce:transition-none md:hidden",
        scrolled ? "border-border bg-glass-bar glass-blur-bar" : "border-transparent",
      )}
    >
      <Link to="/" aria-label={t.shell.home} className={cn("-m-1 rounded-md p-1", focusRing)}>
        <LogoMark />
      </Link>
      <div className="max-w-48 min-w-0">
        <ProfileSwitcherContainer />
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <ThemeToggle />
        <UserMenuContainer />
      </div>
    </header>
  );
}
