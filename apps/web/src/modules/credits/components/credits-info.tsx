import { Link } from "@tanstack/react-router";
import { useT } from "@/common/hooks/use-locale";
import { Button } from "@/common/components/controls/button";
import { creditsLeftLabel } from "../config/credits";

type CreditsInfoProps = {
  credits: number;
  canBuy: boolean;
};

export function CreditsInfo({ credits, canBuy }: CreditsInfoProps) {
  const t = useT();
  const balance = (
    <p className="text-3xl" data-testid="credits-balance">
      {credits > 0 ? creditsLeftLabel(credits) : t.credits.none}
    </p>
  );
  if (import.meta.env.MODE === "native") return balance;

  return (
    <div className="max-w-measure space-y-4">
      {balance}
      <p>{t.credits.eachReport}</p>
      <p>{t.credits.refund}</p>
      {!canBuy && (
        <>
          <p>{t.credits.cannotBuy}</p>
          <p>{t.credits.contact}</p>
        </>
      )}
      <Button asChild variant="outline">
        <Link to="/reports">{t.credits.goToReports}</Link>
      </Button>
    </div>
  );
}
