import { SheetContent } from "@/common/components/controls/overlay-content";
import { ListFilter } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useT } from "@/common/hooks/use-locale";
import { Button } from "@/common/components/controls/button";
import {
  Sheet,
  SheetClose,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { activeFilterCount, trendDirections, trendStatuses } from "../config/trends";
import type { TrendSearch, TrendSort, Trends } from "../types";

type TrendControlsProps = {
  categories: Trends["categories"];
  search: TrendSearch;
  shown: number;
  wide: boolean;
  onSearchChange: (patch: TrendSearch) => void;
};

type ChipProps = {
  pressed: boolean;
  testId: string;
  onClick: () => void;
  children: ReactNode;
  className?: string;
};

type GroupProps = {
  label: string;
  children: ReactNode;
};

const sorts: TrendSort[] = ["change", "name"];

function Chip({ pressed, testId, onClick, children, className }: ChipProps) {
  return (
    <Button
      size="sm"
      variant={pressed ? "secondary" : "ghost"}
      aria-pressed={pressed}
      data-testid={testId}
      onClick={onClick}
      className={className}
    >
      {children}
    </Button>
  );
}

function Group({ label, children }: GroupProps) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="space-y-2">
      <span id={id} className="block text-sm font-medium">
        {label}
      </span>
      <div className="flex flex-wrap gap-1">{children}</div>
    </div>
  );
}

function CategoryChips({
  categories,
  search,
  onSearchChange,
  className,
}: Pick<TrendControlsProps, "categories" | "search" | "onSearchChange"> & { className?: string }) {
  const t = useT();
  const category = search.category ?? null;
  return [{ key: null, label: t.trends.controls.all }, ...categories].map(({ key, label }) => (
    <Chip
      key={key ?? "all"}
      pressed={category === key}
      testId={`trend-category-${key ?? "all"}`}
      onClick={() => onSearchChange({ category: key ?? undefined })}
      className={className}
    >
      {label}
    </Chip>
  ));
}

export function TrendControls({
  categories,
  search,
  shown,
  wide,
  onSearchChange,
}: TrendControlsProps) {
  const t = useT();
  const text = t.trends.controls;
  const sort = search.sort ?? "change";
  const active = activeFilterCount(search, !wide);
  const chip = "border border-border aria-pressed:border-transparent max-md:h-11";
  const sheet = (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" data-testid="trend-filters" className="max-md:h-11">
          <ListFilter aria-hidden />
          {wide ? text.openWide : text.open}
          {active > 0 && (
            <>
              <span
                aria-hidden
                className="rounded-md bg-secondary px-1.5 font-mono text-xs text-secondary-foreground"
              >
                {active}
              </span>
              <span className="sr-only">{text.active(active)}</span>
            </>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent
        side={wide ? "right" : "bottom"}
        data-overlay={wide ? "clear" : undefined}
        className={cn(
          "overflow-y-auto",
          wide ? "w-full" : "max-h-[85dvh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]",
        )}
      >
        <SheetHeader>
          <SheetTitle>{wide ? text.openWide : text.open}</SheetTitle>
        </SheetHeader>
        <div className="space-y-5 px-4">
          <Group label={text.sortBy}>
            {sorts.map((value) => (
              <Chip
                key={value}
                pressed={sort === value}
                testId={`trend-sort-${value}`}
                onClick={() => onSearchChange({ sort: value === "name" ? "name" : undefined })}
                className={chip}
              >
                {text.sorts[value]}
              </Chip>
            ))}
          </Group>
          {!wide && (
            <Group label={text.category}>
              <CategoryChips
                categories={categories}
                search={search}
                onSearchChange={onSearchChange}
                className={chip}
              />
            </Group>
          )}
          <Group label={text.direction}>
            {trendDirections.map((value) => (
              <Chip
                key={value}
                pressed={search.direction === value}
                testId={`trend-direction-${value}`}
                onClick={() =>
                  onSearchChange({ direction: search.direction === value ? undefined : value })
                }
                className={chip}
              >
                {t.trends.direction[value]}
              </Chip>
            ))}
          </Group>
          <Group label={text.status}>
            {trendStatuses.map((value) => (
              <Chip
                key={value}
                pressed={search.status === value}
                testId={`trend-status-${value}`}
                onClick={() =>
                  onSearchChange({ status: search.status === value ? undefined : value })
                }
                className={chip}
              >
                {t.common.status[value]}
              </Chip>
            ))}
          </Group>
        </div>
        <SheetFooter className="flex-row">
          {active > 0 && (
            <Button
              variant="ghost"
              className="max-md:h-11"
              onClick={() =>
                onSearchChange({
                  direction: undefined,
                  status: undefined,
                  ...(!wide && { category: undefined }),
                })
              }
            >
              {t.trends.list.clearFilters}
            </Button>
          )}
          <SheetClose asChild>
            <Button className="flex-1 max-md:h-11">{text.show(shown)}</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );

  if (!wide) return sheet;
  return (
    <div className="flex items-center gap-4">
      <div
        role="group"
        aria-label={text.filter}
        className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] mask-r-from-[calc(100%-3rem)]"
      >
        <CategoryChips categories={categories} search={search} onSearchChange={onSearchChange} />
      </div>
      {sheet}
    </div>
  );
}
