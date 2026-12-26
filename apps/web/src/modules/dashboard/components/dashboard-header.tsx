import { PageHeader } from "@/common/components/page-header";
import { useT } from "@/common/hooks/use-locale";
import { formatPlainDate } from "@/common/utils/date";

type DashboardHeaderProps = {
  name?: string;
  latestDate?: string;
};

export function DashboardHeader({ name, latestDate }: DashboardHeaderProps) {
  const text = useT().dashboard;
  const date =
    latestDate && formatPlainDate(latestDate, { day: "numeric", month: "short", year: "numeric" });
  return (
    <PageHeader
      title={text.title}
      heading={
        <>
          <h1 className="font-display text-display">{text.title}</h1>
          {(date || name) && (
            <p className="text-muted-foreground max-lg:text-sm">
              {date && <span className="lg:hidden">{text.lead.latest(date)}</span>}
              {name && (
                <span className="max-lg:hidden">{date ? text.lead.named(name, date) : name}</span>
              )}
            </p>
          )}
        </>
      }
    />
  );
}
