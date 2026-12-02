import { Phone, Screen } from "@/components/phone";
import { messages, type Locale } from "@/config/messages";
import { facts } from "@/lib/facts";
import { appLinks, buttonStyles } from "@/lib/site";
import { cn } from "@/lib/utils";

const wave = "M-60 0q7.5-5 15 0t15 0 15 0 15 0 15 0 15 0 15 0 15 0 15 0 15 0 15 0 15 0V200H-60Z";

const tubes = [24, 62, 100];

const flask = "M46 10h28M50 10v42L14 128a10 10 0 0 0 9 14h74a10 10 0 0 0 9-14L70 52V10";

function Liquid({ clip, x = 0, y }: { clip: string; x?: number; y: number }) {
  return (
    <g clipPath={`url(#${clip})`}>
      <path className="hero-lab-liquid" d={wave} transform={`translate(${x} ${y})`} />
    </g>
  );
}

function HeroGlassware() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
      <svg
        viewBox="0 0 150 130"
        className="absolute top-6 -left-24 hidden w-24 sm:block lg:-left-30 lg:w-32"
      >
        {tubes.map((x, index) => (
          <g key={x}>
            <clipPath id={`hero-lab-tube-${index}`}>
              <path d={`M${x} 6v86a13 13 0 0 0 26 0V6Z`} />
            </clipPath>
            <Liquid clip={`hero-lab-tube-${index}`} x={x - 30} y={40 + index * 14} />
            <path className="hero-lab-glass" d={`M${x - 4} 6h34M${x} 6v86a13 13 0 0 0 26 0V6`} />
          </g>
        ))}
        <path className="hero-lab-glass" d="M8 70h134M14 70v52M136 70v52M8 122h134" />
      </svg>
      <svg
        viewBox="0 0 120 150"
        className="absolute -right-9 bottom-6 w-14 sm:-right-15 sm:bottom-14 sm:w-16 lg:-right-21 lg:w-22"
      >
        <clipPath id="hero-lab-flask">
          <path d={flask} />
        </clipPath>
        <Liquid clip="hero-lab-flask" y={92} />
        <path className="hero-lab-glass" d={flask} />
      </svg>
    </div>
  );
}

export function Hero({ locale }: { locale: Locale }) {
  const { site, hero: t } = messages[locale];
  const { callouts } = t;
  const rows = [
    { value: callouts.files(facts.maxFiles), label: callouts.filesLabel },
    { value: callouts.fileTypes(facts.fileTypes), label: callouts.fileTypesLabel },
    { value: callouts.markers(facts.markers), label: callouts.markersLabel, tick: true },
    { value: callouts.patterns(facts.patterns), label: callouts.patternsLabel },
    { value: callouts.sources(facts.sources), label: callouts.sourcesLabel },
  ];
  return (
    <section id="top" aria-labelledby="hero-title" className="relative isolate overflow-x-clip">
      <div className="mx-auto grid max-w-content items-center gap-10 px-4 pt-10 md:px-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12 lg:pt-16">
        <div>
          <h1 id="hero-title" className="font-display text-hero text-balance">
            {t.title}
          </h1>
          <p className="mt-6 max-w-xl text-lg text-pretty text-muted-foreground">{t.body}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a href={appLinks.signUp(locale)} className={buttonStyles.primary}>
              {site.readReport}
            </a>
            <a href="#how-it-works" className={buttonStyles.outline}>
              {t.howItWorks}
            </a>
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            <span className="font-mono text-base text-foreground">{facts.firstPack.price}</span>{" "}
            {t.forOneReport}{" "}
            <span className="font-mono text-base text-foreground">{facts.cheapest.perReport}</span>{" "}
            {t.perReportInPack(facts.cheapest.credits)} {t.tax}
          </p>
          <p className="mt-3 max-w-xl text-sm text-muted-foreground">{site.disclaimer}</p>
        </div>

        <div className="relative order-last mx-auto w-full max-w-[300px] lg:order-none">
          <HeroGlassware />
          <Phone>
            <Screen locale={locale} name="report" priority alt={t.reportAlt} />
          </Phone>
        </div>

        <dl className="grid grid-cols-2 border-t lg:col-span-2 lg:mt-4 lg:grid-cols-5">
          {rows.map((row) => (
            <div key={row.label} className="flex flex-col-reverse justify-end gap-1 pt-4 pr-4">
              <dt className="text-sm text-pretty text-muted-foreground">{row.label}</dt>
              <dd
                className={cn(
                  "font-mono text-xl",
                  row.tick &&
                    "before:mr-2 before:inline-block before:h-4 before:w-0.5 before:rounded-full before:bg-primary before:align-[-1px] before:content-['']",
                )}
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
