import { messages, type Locale } from "@/config/messages";
import { catalogGroups, facts } from "@/lib/facts";

export function MarkerCatalog({ locale }: { locale: Locale }) {
  const t = messages[locale].marquee;
  return (
    <section aria-labelledby="markers-title" className="border-y bg-card py-12 md:py-16">
      <div className="mx-auto max-w-content px-4 md:px-8">
        <h2 id="markers-title" className="text-xl font-medium">
          {t.title(facts.markers)}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t.body}</p>
        <dl className="mt-6 grid gap-x-12 lg:grid-cols-2">
          {catalogGroups(locale).map((group) => (
            <div
              key={group.category}
              className="grid gap-0.5 border-t py-2.5 md:grid-cols-[176px_1fr] md:gap-4"
            >
              <dt className="text-sm text-muted-foreground">{group.label}</dt>
              <dd className="text-[15px]">{group.names.join(", ")}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
