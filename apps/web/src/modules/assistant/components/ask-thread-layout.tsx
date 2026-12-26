import { SheetContent } from "@/common/components/controls/overlay-content";
import { Link } from "@tanstack/react-router";
import { Maximize2, X } from "lucide-react";
import type { ReactNode } from "react";
import { PageHeader } from "@/common/components/page-header";
import { GlassButton, GlassSurface } from "@/common/components/surface/glass";
import { useT } from "@/common/hooks/use-locale";
import {
  Sheet,
  SheetClose,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Mascot, type MascotState } from "@/modules/mascot";
import { ChatMenu } from "./chat-menu";

type AskThreadLayoutProps = {
  variant: "page" | "panel";
  wide: boolean;
  title: string;
  left: number;
  mascot: MascotState;
  reportId?: string;
  draft: string;
  canClear: boolean;
  onClear: () => void;
  thread: ReactNode;
  composer: ReactNode;
  clearDialog: ReactNode;
  factCard: ReactNode;
  onCloseFact: () => void;
};

export function AskThreadLayout({
  variant,
  wide,
  title,
  left,
  mascot,
  reportId,
  draft,
  canClear,
  onClear,
  thread,
  composer,
  clearDialog,
  factCard,
  onCloseFact,
}: AskThreadLayoutProps) {
  const t = useT().assistant;
  const leftNote = left >= 1 && left <= 5 && (
    <span data-testid="assistant-left" className="text-sm text-muted-foreground">
      {t.left(left)}
    </span>
  );
  const menu = <ChatMenu canClear={canClear} onClear={onClear} />;

  const overlays = (
    <>
      {clearDialog}
      {!wide && (
        <Sheet open={factCard !== null} onOpenChange={(open) => !open && onCloseFact()}>
          <SheetContent side="bottom" className="pb-[env(safe-area-inset-bottom)]">
            <SheetHeader>
              <SheetTitle>{t.fact.title}</SheetTitle>
              <SheetDescription className="sr-only">{t.fact.hint}</SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-4">{factCard}</div>
          </SheetContent>
        </Sheet>
      )}
    </>
  );

  if (variant === "panel") {
    return (
      <>
        <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b px-3 py-2">
          <Mascot state={mascot} size={48} />
          <div className="order-last min-w-0 basis-full px-1 sm:order-none sm:flex-1 sm:basis-0 sm:px-0">
            <SheetTitle className="text-base text-balance wrap-break-word">{title}</SheetTitle>
            {leftNote}
          </div>
          <GlassButton
            asChild
            className="ml-auto size-11 px-0 sm:ml-0"
            aria-label={t.widget.fullPage}
          >
            <Link to="/ask" search={{ report: reportId, q: draft || undefined }}>
              <Maximize2 aria-hidden />
            </Link>
          </GlassButton>
          {menu}
          <SheetClose asChild>
            <GlassButton
              data-testid="ask-close"
              className="size-11 px-0"
              aria-label={t.widget.close}
            >
              <X aria-hidden />
            </GlassButton>
          </SheetClose>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">{thread}</div>
        <div className="border-t px-4 pt-3 pb-[calc(--spacing(3)+env(safe-area-inset-bottom))] md:pb-3">
          {composer}
        </div>
        {overlays}
      </>
    );
  }

  return (
    <div>
      <PageHeader
        title={title}
        heading={
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <Mascot state={mascot} size={48} className="md:size-24" />
              <h1 className="font-display text-display text-balance wrap-anywhere">{title}</h1>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              {leftNote}
              {menu}
            </div>
          </div>
        }
      />
      <div className="xl:grid xl:grid-cols-[minmax(0,var(--container-measure))_minmax(0,1fr)] xl:gap-10">
        <section className="max-w-measure min-w-0">
          {thread}
          <GlassSurface
            asChild
            layer="bar"
            className="sticky bottom-[calc(--spacing(22)+env(safe-area-inset-bottom))] z-20 mt-8 -mx-4 border-t px-4 py-3 md:bottom-0 md:mx-0 md:rounded-xl md:border"
          >
            <div>{composer}</div>
          </GlassSurface>
        </section>
        {wide && (
          <aside aria-label={t.fact.title}>
            <div className="sticky top-[calc(--spacing(24)+var(--safe-top))] rounded-xl border bg-card p-6">
              {factCard ? factCard : <p className="text-muted-foreground">{t.fact.hint}</p>}
            </div>
          </aside>
        )}
      </div>
      {overlays}
    </div>
  );
}
