import { useT } from "@/common/hooks/use-locale";
import { Button } from "@/common/components/controls/button";
import { formatRupees } from "../config/payments";
import type { PaymentPack } from "../types";

type PackListProps = {
  packs: readonly PaymentPack[];
  buyingPackId: string | undefined;
  onBuy: (packId: string) => void;
};

export function PackList({ packs, buyingPackId, onBuy }: PackListProps) {
  const t = useT();
  return (
    <ul className="max-w-measure divide-y rounded-xl border bg-card">
      {packs.map((pack) => (
        <li key={pack.id} className="flex min-h-14 items-center gap-3 px-4 py-2 md:min-h-12">
          <span className="min-w-0 flex-1">{pack.label}</span>
          <span className="font-mono font-medium">{formatRupees(pack.amount)}</span>
          <Button
            variant="outline"
            className="h-11 min-w-20 md:h-10"
            aria-label={buyingPackId === pack.id ? undefined : t.payments.buy.buyPack(pack.label)}
            disabled={buyingPackId !== undefined}
            onClick={() => onBuy(pack.id)}
            data-testid={`pack-buy-${pack.id}`}
          >
            {buyingPackId === pack.id ? t.payments.buy.opening : t.payments.buy.buy}
          </Button>
        </li>
      ))}
    </ul>
  );
}
