import { useEffect, useRef, useState } from "react";
import { ErrorState } from "@/common/components/error-state";
import { LoadingState } from "@/common/components/loading-state";
import { useLocale, useT } from "@/common/hooks/use-locale";
import type { MascotState } from "@/modules/mascot";
import { useMe } from "@/modules/me";
import { useActiveProfile } from "@/modules/profiles";
import { AskInput } from "../components/ask-input";
import { AskThread } from "../components/ask-thread";
import { AskThreadLayout } from "../components/ask-thread-layout";
import { ClearChatDialog } from "../components/clear-chat-dialog";
import { OutOfQuestions } from "../components/out-of-questions";
import { ReviewConsent } from "../components/review-consent";
import { useQuestionPack } from "../hooks/use-question-pack";
import { useReviewConsent } from "../hooks/use-review-consent";
import {
  useAskQuestion,
  useClearQuestions,
  useFlagQuestion,
  useQuestions,
} from "../hooks/use-questions";
import { useMediaQuery } from "@/common/hooks/use-media-query";
import type { FactTarget } from "../types";
import { FactCardContainer } from "./fact-card-container";

const talkMs = 2400;

type AskThreadContainerProps = {
  variant: "page" | "panel";
  reportId?: string;
  prefill?: string;
  onProfileSwitch: () => void;
};

export function AskThreadContainer({
  variant,
  reportId,
  prefill,
  onProfileSwitch,
}: AskThreadContainerProps) {
  const t = useT().assistant;
  const me = useMe();
  const enabled = me.data?.assistant.enabled ?? false;
  const { profile } = useActiveProfile();
  const questions = useQuestions(profile?.id, enabled);
  const ask = useAskQuestion(profile?.id ?? "");
  const flag = useFlagQuestion(profile?.id ?? "");
  const clear = useClearQuestions(profile?.id ?? "");
  const pack = useQuestionPack();
  const consent = useReviewConsent();
  const locale = useLocale();
  const [clearing, setClearing] = useState(false);
  const wide = useMediaQuery("(width >= 80rem)") && variant === "page";
  const [draft, setDraft] = useState(prefill ?? "");
  const [shownPrefill, setShownPrefill] = useState(prefill);
  if (prefill !== shownPrefill) {
    setShownPrefill(prefill);
    if (prefill) setDraft(prefill);
  }
  const [fact, setFact] = useState<FactTarget | null>(null);
  const [talking, setTalking] = useState(false);
  const shownProfile = useRef(profile?.id);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!profile || shownProfile.current === profile.id) return;
    const first = shownProfile.current === undefined;
    shownProfile.current = profile.id;
    if (first) return;
    setFact(null);
    setDraft("");
    ask.reset();
    onProfileSwitch();
  }, [profile, ask, onProfileSwitch]);

  const loaded = questions.data !== undefined;
  useEffect(() => {
    if (loaded && (variant === "panel" || window.scrollY === 0))
      end.current?.scrollIntoView({ block: "end" });
  }, [loaded, variant]);

  useEffect(() => {
    if (!talking) return;
    const timer = setTimeout(() => setTalking(false), talkMs);
    return () => clearTimeout(timer);
  }, [talking]);

  if (me.isPending) return <LoadingState variant="page" />;
  if (me.isError && me.data === undefined)
    return <ErrorState message={t.loadError} onRetry={() => void me.refetch()} />;
  if (!enabled) {
    return (
      <p data-testid="assistant-off" className="rounded-xl border border-dashed px-4 py-3">
        {t.off}
      </p>
    );
  }

  const send = (question: string) =>
    ask.mutateAsync({ question, ...(reportId && { reportId }) }).then(() => {
      setDraft("");
      setTalking(true);
      requestAnimationFrame(() => end.current?.scrollIntoView({ block: "end" }));
    });

  const items = (questions.data ?? []).toReversed();
  const title = profile ? t.titleFor(profile.name) : t.title;
  const left = me.data?.questionsLeft ?? 0;
  const out = me.data?.assistant.outOfQuestions ?? null;
  const needsConsent = Boolean(me.data?.assistant.reviewRequired && !me.data.assistant.consented);
  const mascot: MascotState = ask.isPending
    ? "thinking"
    : talking
      ? "talking"
      : draft
        ? "listening"
        : "idle";
  const thread = (
    <>
      {questions.isPending ? (
        <LoadingState variant="list" />
      ) : questions.isError ? (
        <ErrorState message={t.loadError} onRetry={() => void questions.refetch()} />
      ) : (
        <AskThread
          items={items}
          pending={ask.isPending ? ask.variables.question : null}
          error={ask.isError ? ask.error.message : undefined}
          flagging={flag.isPending ? flag.variables : undefined}
          onFact={setFact}
          onFlag={(id) => flag.mutate(id)}
        />
      )}
      <div ref={end} className={variant === "page" ? "scroll-mb-44 md:scroll-mb-36" : undefined} />
    </>
  );

  const composer = (
    <>
      {needsConsent && (
        <ReviewConsent
          pending={consent.isPending}
          error={consent.error?.message}
          onAgree={consent.agree}
        />
      )}
      {out && (
        <OutOfQuestions
          step={out}
          pending={pack.isPending}
          error={pack.error?.message}
          onUseCredit={() => pack.mutate()}
        />
      )}
      {locale === "hi" && (
        <p data-testid="assistant-english" className="mb-2 text-sm text-muted-foreground">
          {t.englishOnly}
        </p>
      )}
      <AskInput
        value={draft}
        busy={ask.isPending}
        disabled={!profile || out !== null || needsConsent}
        autoFocus={variant === "panel"}
        onChange={setDraft}
        onSubmit={send}
      />
    </>
  );

  return (
    <AskThreadLayout
      variant={variant}
      wide={wide}
      title={title}
      left={left}
      mascot={mascot}
      reportId={reportId}
      draft={draft}
      canClear={items.length > 0}
      onClear={() => setClearing(true)}
      thread={thread}
      composer={composer}
      factCard={fact && <FactCardContainer target={fact} />}
      onCloseFact={() => setFact(null)}
      clearDialog={
        <ClearChatDialog
          open={clearing}
          clearing={clear.isPending}
          error={clear.error?.message}
          onOpenChange={setClearing}
          onConfirm={() => clear.mutate(undefined, { onSuccess: () => setClearing(false) })}
        />
      }
    />
  );
}
