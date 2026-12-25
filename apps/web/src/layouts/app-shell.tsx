import { TooltipProvider } from "@/components/ui/tooltip";
import { Outlet, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useT } from "@/common/hooks/use-locale";
import { useOnline } from "@/common/hooks/use-online";
import { OfflineState } from "@/common/components/offline-state";
import { AskWidgetContainer } from "@/modules/assistant";
import { AppBreadcrumb } from "./app-breadcrumb";
import { AppHeader } from "./app-header";
import { AppTopBar } from "./app-top-bar";
import { MobileTabBar } from "./mobile-tab-bar";
import { isTypingTarget, resolveShortcut } from "./nav";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { SiteFooter } from "./site-footer";
import { UpdateLine } from "./update-line";

/**
 * Runs the shell shortcuts: g then a letter to go to a page, ? for help.
 *
 * @remarks
 * The "g" prefix expires after one second, so a stray "g" does not capture a later key.
 */
function useShellShortcuts(setShowShortcuts: (open: boolean) => void) {
  const navigate = useNavigate();
  const afterG = useRef(0);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      const shortcut = resolveShortcut(event.key, Date.now() - afterG.current < 1000);
      afterG.current = 0;
      if (!shortcut) return;
      event.preventDefault();
      if (shortcut.action === "wait-for-destination") afterG.current = Date.now();
      if (shortcut.action === "go") void navigate({ to: shortcut.to });
      if (shortcut.action === "show-shortcuts") setShowShortcuts(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate, setShowShortcuts]);
}

/**
 * Runs the route guards again when the connection comes back.
 *
 * @remarks
 * The session guard lets an offline visitor into the shell, so the check it skipped runs on reconnect.
 */
function useRecheckOnReconnect() {
  const router = useRouter();
  useEffect(() => {
    const recheck = () => void router.invalidate();
    window.addEventListener("online", recheck);
    return () => window.removeEventListener("online", recheck);
  }, [router]);
}

export function AppShell() {
  return (
    <TooltipProvider>
      <ShellContent />
    </TooltipProvider>
  );
}

function ShellContent() {
  const [showShortcuts, setShowShortcuts] = useState(false);
  const t = useT();
  useShellShortcuts(setShowShortcuts);
  useRecheckOnReconnect();
  const online = useOnline();

  return (
    <div className="isolate min-h-svh pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] md:bg-card print:bg-transparent">
      <a
        href="#content"
        className="sr-only z-50 rounded-md bg-background px-3 py-2 focus:not-sr-only focus:fixed focus:top-[calc(--spacing(2)+var(--safe-top))] focus:left-2 focus:ring-[3px] focus:ring-ring/50"
      >
        {t.shell.skipToContent}
      </a>

      <div className="flex min-h-svh min-w-0 flex-col">
        <div className="contents print:hidden">
          <AppTopBar />
          <AppHeader />
        </div>
        <div className="flex flex-1 flex-col md:rounded-t-[2rem] md:bg-panel print:rounded-none">
          <main
            id="content"
            tabIndex={-1}
            className="mx-auto w-full max-w-content flex-1 px-4 pt-6 md:scroll-mt-16 pb-[calc(--spacing(41)+env(safe-area-inset-bottom))] outline-none md:px-8 md:pt-10 md:pb-24 print:p-0"
          >
            <AppBreadcrumb
              innerOnly
              className="mb-4 md:[&_li[aria-current=page]]:hidden print:hidden"
            />
            <UpdateLine />
            {!online && <OfflineState />}
            <div hidden={!online} className="min-h-svh">
              <AskWidgetContainer>
                <Outlet />
              </AskWidgetContainer>
            </div>
            <SiteFooter className="mt-16" />
          </main>
        </div>
      </div>

      <div className="contents print:hidden">
        <MobileTabBar />
      </div>
      <ShortcutsDialog open={showShortcuts} onOpenChange={setShowShortcuts} />
    </div>
  );
}
