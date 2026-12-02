import { SectionHeader } from "@/components/section-header";
import { messages, type Locale } from "@/config/messages";
import { facts, packs } from "@/lib/facts";
import { appLinks, buttonStyles } from "@/lib/site";
import { cn } from "@/lib/utils";

export function Pricing({ locale }: { locale: Locale }) {
  const { site, pricing: t } = messages[locale];
  return (
    <section
      id="pricing"
      aria-labelledby="pricing-title"
      className="mx-auto max-w-content px-4 py-12 md:px-8 md:py-20"
    >
      <SectionHeader id="pricing-title" title={t.title}>
        {t.body(facts.maxFiles)}
      </SectionHeader>
      <ul className="mt-12 border-t">
        {packs.map((pack) => {
          const best = pack.id === facts.cheapest.id;
          return (
            <li
              key={pack.id}
              className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b py-5 md:grid-cols-[200px_160px_1fr_auto] md:gap-4 md:py-6"
            >
              <h3 className="font-medium">{t.pack(pack.credits)}</h3>
              <p className="font-mono text-3xl max-md:row-start-2">{pack.price}</p>
              <p className="text-sm text-muted-foreground max-md:col-span-full">
                {pack.credits === 1 ? t.forOneReport : t.perReport(pack.perReport)}
                {best && <span className="ml-2 text-primary">{t.best}</span>}
              </p>
              <a
                href={appLinks.signUp(locale)}
                className={cn(
                  "max-md:col-start-2 max-md:row-span-2 max-md:row-start-1",
                  best ? buttonStyles.primary : buttonStyles.outline,
                )}
              >
                {site.readReport}
              </a>
            </li>
          );
        })}
      </ul>
      <p className="mt-6 text-sm text-muted-foreground">{t.refund}</p>
    </section>
  );
}
