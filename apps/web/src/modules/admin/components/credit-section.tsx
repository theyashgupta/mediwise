import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { focusRevealedRow, revealedRow } from "@/common/components/capped-list";
import { Section } from "@/common/components/section";
import { useT } from "@/common/hooks/use-locale";
import { formatPlainDate } from "@/common/utils/date";
import { formatRupees } from "@/modules/payments";
import { formatCount, formatCreditChange, formatCredits, kindLabels } from "../config/admin";
import type { CreditGroup } from "../types";

type CreditSectionProps = {
  id: string;
  title: string;
  description: string;
  group: CreditGroup;
  userId?: string;
  onUser: (userId: string) => void;
};

const cell = "px-3 py-2 whitespace-nowrap";
const firstRows = 10;

export function CreditSection({
  id,
  title,
  description,
  group,
  userId = "",
  onUser,
}: CreditSectionProps) {
  const t = useT();
  const [allFor, setAllFor] = useState<string | null>(null);
  const all = allFor === userId;
  const capped = !all && group.events.length > firstRows;
  const firstRevealed = useRef<HTMLTableRowElement>(null);

  useEffect(() => {
    if (all) focusRevealedRow(firstRevealed.current);
  }, [all]);

  return (
    <Section id={id} title={title} description={description}>
      <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {group.totals.map((total) => (
          <div key={total.kind} className="rounded-xl border bg-card p-4">
            <dt className="text-sm text-muted-foreground">
              {kindLabels[total.kind] ?? total.kind}
            </dt>
            <dd
              className="mt-1 font-mono text-xl font-semibold wrap-anywhere sm:text-2xl"
              data-testid={`admin-total-${total.kind}`}
            >
              {formatCount(total.events)}
            </dd>
            {total.kind !== "question" && (
              <dd
                className="text-sm text-muted-foreground"
                data-testid={`admin-total-detail-${total.kind}`}
              >
                {formatCredits(total.credits)}
                {total.amountPaise > 0 && ` · ${formatRupees(total.amountPaise)}`}
              </dd>
            )}
          </div>
        ))}
      </dl>

      {group.events.length === 0 ? (
        <p className="text-sm text-muted-foreground">No events in this period.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full text-sm" data-testid={`${id}-events`}>
            <thead className="bg-muted/50 text-left text-muted-foreground">
              <tr>
                <th className={cell}>Date</th>
                <th className={cell}>Kind</th>
                <th className={`${cell} text-right`}>Credits</th>
                <th className={`${cell} text-right`}>Amount</th>
                <th className={cell}>User</th>
                <th className={`${cell} text-right`}>Profiles</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {(capped ? group.events.slice(0, firstRows) : group.events).map((event, index) => (
                <tr
                  key={event.id}
                  ref={index === firstRows ? firstRevealed : undefined}
                  tabIndex={index === firstRows ? -1 : undefined}
                  className={revealedRow}
                >
                  <td className={cell}>
                    {formatPlainDate(event.at, { day: "numeric", month: "short", year: "numeric" })}
                  </td>
                  <td className={cell}>{kindLabels[event.kind] ?? event.kind}</td>
                  <td className={`${cell} text-right font-mono`}>
                    {event.credits === null ? "" : formatCreditChange(event.credits)}
                  </td>
                  <td className={`${cell} text-right font-mono`}>
                    {event.amountPaise === null ? "" : formatRupees(event.amountPaise)}
                  </td>
                  <td className={cell}>
                    <CreditUser userId={event.userId} onUser={onUser} />
                  </td>
                  <td className={`${cell} text-right font-mono`}>{formatCount(event.profiles)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {capped && (
            <button
              type="button"
              onClick={() => setAllFor(userId)}
              className="flex min-h-12 w-full items-center justify-between gap-2 border-t px-4 text-sm font-medium text-primary transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              {t.common.showAll(group.events.length)}
              <ChevronDown className="size-4 shrink-0" aria-hidden />
            </button>
          )}
        </div>
      )}
    </Section>
  );
}

function CreditUser({ userId, onUser }: { userId: string | null; onUser: (id: string) => void }) {
  const t = useT();
  if (userId === null) return t.credits.deletedAccount;
  return (
    <button
      type="button"
      title={userId}
      className="font-mono underline-offset-4 hover:underline"
      onClick={() => onUser(userId)}
    >
      {userId.slice(0, 8)}
    </button>
  );
}
