import { Link } from "@tanstack/react-router";
import { FileText, Upload } from "lucide-react";
import { EmptyState } from "@/common/components/empty-state";
import { ErrorState } from "@/common/components/error-state";
import { LoadingState } from "@/common/components/loading-state";
import { useT } from "@/common/hooks/use-locale";
import { downloadFile } from "@/common/utils/download";
import { Button } from "@/common/components/controls/button";
import { cn } from "@/lib/utils";
import { useOpenAsk } from "@/modules/assistant";
import { EpisodeCardContainer } from "@/modules/episodes";
import { useMe } from "@/modules/me";
import { ConsentPromptContainer, useActiveProfile } from "@/modules/profiles";
import { ReportFailed, useRetryReport } from "@/modules/reports";
import { useYearReview, YearReviewRow } from "@/modules/year-review";
import { AttentionList } from "../components/attention-list";
import { DashboardHeader } from "../components/dashboard-header";
import { DoctorList } from "../components/doctor-list";
import { FamilyList } from "../components/family-list";
import { InstallBanner } from "../components/install-banner";
import { InstallHintSheet } from "../components/install-hint-sheet";
import { LatestReportCard } from "../components/latest-report-card";
import { MoreList } from "../components/more-list";
import { NewSinceStrip } from "../components/new-since-strip";
import { NextSteps } from "../components/next-steps";
import { PatternTrendList } from "../components/pattern-trend-list";
import { ProcessingCard } from "../components/processing-card";
import { ProfilePrompt } from "../components/profile-prompt";
import { RecentReports } from "../components/recent-reports";
import { RetestList } from "../components/retest-list";
import { SuggestionRow } from "../components/suggestion-row";
import { askSuggestions } from "../config/ask-suggestions";
import { buildRetestCalendarFile } from "../config/calendar-file";
import { mergeRetests } from "../config/merge-retests";
import { useDashboard } from "../hooks/use-dashboard";
import { useDismissedForSession } from "../hooks/use-dismissed-for-session";
import { useFamily } from "../hooks/use-family";
import { useMediaQuery } from "@/common/hooks/use-media-query";
import { useInstallOffer } from "@/common/hooks/use-install-prompt";
import type { RetestDate, Suggestion } from "../types";

function UploadButton() {
  const t = useT();
  return (
    <Button asChild>
      <Link to="/reports/upload">
        <Upload aria-hidden />
        {t.dashboard.upload}
      </Link>
    </Button>
  );
}

function SuggestionList({ suggestions }: { suggestions: Suggestion[] }) {
  return (
    <ul className="divide-y">
      {suggestions.map((suggestion) => (
        <SuggestionRow key={suggestion.rank} suggestion={suggestion} />
      ))}
    </ul>
  );
}

export function DashboardContainer() {
  const t = useT();
  const text = t.dashboard;
  const { profile, setActiveProfileId } = useActiveProfile();
  const dashboard = useDashboard(profile?.id);
  const yearReview = useYearReview(profile?.id);
  const me = useMe();
  const openAsk = useOpenAsk();
  const family = useFamily();
  const retry = useRetryReport();
  const install = useInstallOffer();
  const large = useMediaQuery("(width >= 64rem)");
  const data = dashboard.data;
  const latest = data?.latest;
  const isEmpty = data?.recent.length === 0;
  const lastFailed = data?.recent[0]?.status === "failed" ? data.recent[0] : undefined;
  const [birthPromptDismissed, dismissBirthPrompt] = useDismissedForSession(
    "approximateBirthPromptDismissed",
  );
  const incomplete = profile && (!profile.dateOfBirth || !profile.sex);

  const suggestions = data?.suggestions ?? [];
  const ofKind = (...kinds: Suggestion["kind"][]) =>
    suggestions.filter(({ kind }) => kinds.includes(kind));
  const retests = data ? mergeRetests(data.retests, suggestions, new Date()) : [];
  const addToCalendar = (marker: RetestDate) => {
    if (!profile) return;
    const file = buildRetestCalendarFile({ profile, marker }, new Date());
    downloadFile(
      new Blob([file], { type: "text/calendar;charset=utf-8" }),
      `retest-${marker.markerKey}-${marker.dueOn}.ics`,
    );
  };
  const doctor = ofKind("doctor_now", "doctor_soon");
  const habits = ofKind("habit");
  const questions = ofKind("supplement_ask");
  const recent = data?.recent.filter(({ id }) => id !== latest?.id) ?? [];

  return (
    <>
      <DashboardHeader name={profile?.name} latestDate={latest?.date} />
      <div className="space-y-8 lg:space-y-10">
        <ConsentPromptContainer />
        {install.offer === "banner" && data && (
          <InstallBanner onInstall={() => void install.install()} onDismiss={install.dismiss} />
        )}
        <InstallHintSheet open={install.offer === "ios-hint"} onClose={install.close} />
        {profile && incomplete && (
          <ProfilePrompt
            title={text.incomplete.title(profile.name)}
            body={text.incomplete.body}
            action={text.incomplete.action}
            to="/profiles"
          />
        )}
        {profile && !incomplete && profile.dateOfBirthApproximate && !birthPromptDismissed && (
          <ProfilePrompt
            title={text.approximateBirth.title(profile.name)}
            body={text.approximateBirth.body}
            action={text.approximateBirth.action}
            to={profile.isSelf ? "/settings" : "/profiles"}
            onAction={dismissBirthPrompt}
          />
        )}
        {(!profile || dashboard.isPending) && <LoadingState variant="page" />}
        {dashboard.isError && (
          <ErrorState message={text.loadError} onRetry={() => dashboard.refetch()} />
        )}
        {data && data.processingCount > 0 && <ProcessingCard count={data.processingCount} />}
        {lastFailed && (
          <ReportFailed
            message={lastFailed.error ?? text.readFailed}
            retrying={retry.isPending}
            retryError={retry.error?.message}
            onRetry={() => retry.mutate(lastFailed.id, { onSuccess: () => dashboard.refetch() })}
          />
        )}
        {latest && data.newSince.length > 0 && (
          <NewSinceStrip since={latest.date} reports={data.newSince} />
        )}
        {latest && (
          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:gap-6">
            {!large && <LatestReportCard report={latest} />}
            <AttentionList key={profile?.id} items={data.attention} first={large ? 5 : 3} />
            {large && <LatestReportCard report={latest} />}
          </div>
        )}
        {latest && (
          <NextSteps
            vertical={large}
            tabs={[
              {
                value: "doctor",
                label: text.doctor.title,
                count: doctor.length,
                source: text.doctor.source,
                note: text.suggestion.disclaimer,
                body: <DoctorList suggestions={doctor} />,
              },
              {
                value: "patterns",
                label: text.patterns.title,
                count: data.patterns.length,
                source: text.patterns.source,
                note: text.suggestion.disclaimer,
                body: <PatternTrendList patterns={data.patterns} />,
              },
              {
                value: "habits",
                label: text.habits.habits,
                count: habits.length,
                source: text.habits.source,
                note: text.suggestion.disclaimer,
                body: <SuggestionList suggestions={habits} />,
              },
              {
                value: "questions",
                label: text.habits.questions,
                count: questions.length,
                source: text.habits.source,
                note: text.suggestion.disclaimer,
                body: <SuggestionList suggestions={questions} />,
              },
              {
                value: "retests",
                label: text.retest.title,
                count: retests.length,
                source: text.retest.source,
                note: text.retest.askDoctor,
                body: (
                  <RetestList
                    retests={retests}
                    today={new Date()}
                    onAddToCalendar={addToCalendar}
                  />
                ),
              },
            ]}
          />
        )}
        {latest && <EpisodeCardContainer profileId={profile?.id} />}
        {isEmpty && (
          <EmptyState
            icon={FileText}
            title={text.empty.title}
            body={text.empty.body}
            action={<UploadButton />}
          />
        )}
        <div
          className={cn(
            "grid grid-cols-1 items-start gap-8 empty:hidden",
            latest && "lg:grid-cols-3 lg:gap-6",
          )}
        >
          {!dashboard.isPending && family.data && (
            <FamilyList
              members={family.data}
              activeId={profile?.id}
              today={new Date()}
              onSelect={setActiveProfileId}
            />
          )}
          {recent.length > 0 && (
            <RecentReports reports={recent} className={latest ? "max-lg:hidden" : undefined} />
          )}
          {latest && (
            <MoreList
              yearReview={
                profile &&
                yearReview.data && <YearReviewRow review={yearReview.data} profileId={profile.id} />
              }
              recent={
                data.recent[0] && {
                  count: data.recent.length,
                  latestDate: data.recent[0].date,
                }
              }
              ask={
                me.data?.assistant.enabled
                  ? {
                      suggestions: askSuggestions(data, retests),
                      onAsk: (q) => openAsk({ q, report: latest.id }),
                    }
                  : undefined
              }
            />
          )}
        </div>
      </div>
    </>
  );
}
