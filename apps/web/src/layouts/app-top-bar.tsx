import { Link, useMatches } from "@tanstack/react-router";
import { Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/common/hooks/use-locale";
import { Button } from "@/common/components/controls/button";
import { cn } from "@/lib/utils";
import { ProfileMenuContainer } from "@/modules/profiles";
import { LogoLink } from "./logo-link";
import { focusRing, navItems } from "./nav";

const places = navItems.filter((item) => item.name !== "settings");

/**
 * Returns a sentinel ref and whether that sentinel at the top of the page is still in view.
 *
 * @remarks
 * An IntersectionObserver fires only when the state flips, so no work runs on each scroll frame.
 */
function useAtTop() {
  const sentinel = useRef<HTMLDivElement>(null);
  const [atTop, setAtTop] = useState(true);
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => setAtTop(entry?.isIntersecting ?? true));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [sentinel, atTop] as const;
}

export function AppTopBar() {
  const t = useT();
  const [sentinel, atTop] = useAtTop();
  const onUpload = useMatches({
    select: (matches) => matches.at(-1)?.routeId === "/_app/reports/upload",
  });

  return (
    <>
      <div
        ref={sentinel}
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px"
      />
      <header
        data-testid="app-top-bar"
        data-at-top={atTop || undefined}
        className="@container sticky top-0 z-30 hidden h-[calc(--spacing(16)+var(--safe-top))] pt-(--safe-top) border-b bg-card data-at-top:border-transparent md:block"
      >
        <div className="mx-auto grid h-full max-w-content grid-cols-[1fr_auto_1fr] items-center gap-4 px-8">
          <div>
            <LogoLink />
          </div>
          <nav aria-label={t.shell.mainNav}>
            <ul className="flex items-center gap-1">
              {places.map(({ to, name, icon: Icon }) => (
                <li key={to}>
                  <Link
                    to={to}
                    activeOptions={{ exact: to === "/" }}
                    className={cn(
                      "group/place flex h-12 min-w-12 flex-col items-center justify-center gap-0.5 rounded-lg px-2 text-muted-foreground @3xl:min-w-16 transition-colors duration-(--duration-fast) ease-standard not-data-[status=active]:hover:bg-muted not-data-[status=active]:hover:text-foreground data-[status=active]:bg-primary/10 data-[status=active]:text-primary motion-reduce:transition-none",
                      focusRing,
                    )}
                  >
                    <Icon
                      className="size-5 group-data-[status=active]/place:fill-current/15 group-data-[status=active]/place:stroke-[2.25]"
                      aria-hidden
                    />
                    <span className="text-xs leading-4 font-medium whitespace-nowrap @max-3xl:sr-only">
                      {t.shell.nav[name]}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex items-center justify-end gap-2">
            {!onUpload && (
              <Button asChild variant="outline" size="sm">
                <Link to="/reports/upload" aria-label={t.shell.upload}>
                  <Upload aria-hidden />
                  <span className="hidden @3xl:inline @5xl:hidden">{t.shell.tabs.upload}</span>
                  <span className="hidden @5xl:inline">{t.shell.upload}</span>
                </Link>
              </Button>
            )}
            <ProfileMenuContainer />
          </div>
        </div>
      </header>
    </>
  );
}
