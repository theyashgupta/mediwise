import { getRouteApi, Link } from "@tanstack/react-router";
import { GitCompareArrows, ListFilter, TrendingUp, Upload } from "lucide-react";
import { useDeferredValue, useMemo } from "react";
import { EmptyState } from "@/common/components/empty-state";
import { ErrorState } from "@/common/components/error-state";
import { LoadingState } from "@/common/components/loading-state";
import { PageHeader } from "@/common/components/page-header";
import { Section } from "@/common/components/section";
import { useT } from "@/common/hooks/use-locale";
import { Button } from "@/common/components/controls/button";
import { useActiveProfile } from "@/modules/profiles";
import { TrendControls } from "../components/trend-controls";
import { TrendList } from "../components/trend-list";
import { WatchList } from "../components/watch-list";
import { matchesTrend, sortTrends } from "../config/trends";
import { useMediaQuery } from "@/common/hooks/use-media-query";
import { useTrends } from "../hooks/use-trends";
import type { TrendSearch } from "../types";

const route = getRouteApi("/_app/trends/");

type ContentProps = {
  ready: boolean;
  trends: ReturnType<typeof useTrends>;
};

function Content({ ready, trends }: ContentProps) {
  const wide = useMediaQuery("(width >= 48rem)");
  const search = route.useSearch();
  const listSearch = useDeferredValue(search);
  const navigate = route.useNavigate();
  const t = useT();
  const setSearch = (patch: TrendSearch) =>
    void navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
  const markers = useDeferredValue(trends.data?.markers ?? null, null);
  const visible = useMemo(
    () =>
      markers &&
      sortTrends(
        markers.filter((item) => matchesTrend(item, listSearch)),
        listSearch.sort ?? "change",
      ),
    [markers, listSearch],
  );

  if (!ready || trends.isPending) return <LoadingState variant="list" />;
  if (trends.isError) {
    return <ErrorState message={t.trends.list.loadError} onRetry={() => trends.refetch()} />;
  }
  if (trends.data.reportCount < 2) {
    return (
      <EmptyState
        icon={TrendingUp}
        title={t.trends.list.noTrendsTitle}
        body={t.trends.list.noTrendsBody}
        action={
          <Button asChild>
            <Link to="/reports/upload">
              <Upload aria-hidden />
              {t.trends.upload}
            </Link>
          </Button>
        }
      />
    );
  }
  if (trends.data.markers.length === 0) {
    return (
      <EmptyState
        icon={TrendingUp}
        title={t.trends.list.noSharedTitle}
        body={t.trends.list.noSharedBody}
      />
    );
  }

  return (
    <div className="space-y-8 md:space-y-10">
      <WatchList items={trends.data.attention} />
      <Section
        id="all-markers"
        title={t.trends.list.all}
        count={visible?.length}
        action={
          <span className="inline-block max-w-[40vw] text-right text-sm text-muted-foreground">
            {t.trends.controls.sorted[search.sort ?? "change"]}
          </span>
        }
      >
        <TrendControls
          categories={trends.data.categories}
          search={search}
          shown={visible?.length ?? 0}
          wide={wide}
          onSearchChange={setSearch}
        />
        {!visible ? (
          <LoadingState variant="list" />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={ListFilter}
            title={t.trends.list.noMatchTitle}
            body={t.trends.list.noMatchBody}
            action={
              <Button
                variant="outline"
                data-testid="trend-clear-filters"
                onClick={() =>
                  setSearch({ category: undefined, direction: undefined, status: undefined })
                }
              >
                {t.trends.list.clearFilters}
              </Button>
            }
          />
        ) : (
          <TrendList items={visible} />
        )}
      </Section>
    </div>
  );
}

export function TrendsContainer() {
  const t = useT();
  const { profile } = useActiveProfile();
  const trends = useTrends(profile?.id);
  const data = trends.data;
  return (
    <>
      <PageHeader
        title={t.trends.list.title}
        description={
          data && data.markers.length > 0
            ? t.trends.list.facts(data.markers.length, data.reportCount)
            : undefined
        }
        actions={
          <Button asChild variant="outline">
            <Link to="/compare">
              <GitCompareArrows aria-hidden />
              {t.trends.list.compare}
            </Link>
          </Button>
        }
      />
      <Content ready={!!profile} trends={trends} />
    </>
  );
}
