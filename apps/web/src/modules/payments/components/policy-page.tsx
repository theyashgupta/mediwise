import { policyVersion } from "@mediwise/shared";
import { Link } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import { type MouseEvent, useEffect } from "react";
import { Logo } from "@/common/components/brand/logo";
import { Disclaimer } from "@/common/components/disclaimer";
import { PageHeader } from "@/common/components/page-header";
import { getIntlTag, useT } from "@/common/hooks/use-locale";
import { env } from "@/config/env";
import {
  policies,
  policyLinks,
  type PolicyPage as Page,
  washingtonSectionId,
} from "../config/policies";

type PolicyPageProps = {
  page: Page;
};

const prose =
  "space-y-3 [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6";

const footerLink =
  "inline-block rounded-sm px-1 py-1 underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[status=active]:text-foreground";

/**
 * Opens the collapsed notice that holds the element with this id, so an in-page link can reach it.
 *
 * @returns The element, or undefined when the page has no element with this id.
 */
function revealTarget(id: string) {
  const target = id ? document.getElementById(id) : null;
  const details = target?.closest("details");
  if (details) details.open = true;
  return target ?? undefined;
}

/** Opens the collapsed notice before the browser follows a link to an anchor inside it. */
function revealOnClick(event: MouseEvent) {
  const href = (event.target as Element).closest("a")?.getAttribute("href");
  if (href?.startsWith("#")) revealTarget(decodeURIComponent(href.slice(1)));
}

export function PolicyPage({ page }: PolicyPageProps) {
  const t = useT();
  const policy = policies[page];
  const updated = new Intl.DateTimeFormat(getIntlTag(), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(policy.updatedAt));

  useEffect(() => {
    revealTarget(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }, []);

  return (
    <div className="mx-auto flex min-h-svh max-w-measure flex-col gap-10 px-4 py-12 md:px-8">
      <Link to="/" className="w-fit">
        <Logo className="text-lg" />
      </Link>
      <main onClick={revealOnClick}>
        <PageHeader
          title={policy.title}
          description={`${t.payments.policy.version(policyVersion)} ${t.payments.policy.lastChange(updated)}`}
        />
        {page === "privacy" && (
          <div className="mb-10 space-y-6">
            <p className="-mt-4">
              <a
                href={`#${washingtonSectionId}`}
                className="font-medium underline underline-offset-4"
              >
                {t.payments.policy.washingtonLink}
              </a>
            </p>
            <nav
              aria-label={t.payments.policy.contents}
              className="space-y-2 rounded-xl border bg-card p-5"
            >
              <h2 className="font-medium">{t.payments.policy.contents}</h2>
              <ol className="grid gap-x-6 text-sm sm:grid-cols-2">
                {policy.sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="flex min-h-11 items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline md:min-h-8"
                      dangerouslySetInnerHTML={{ __html: section.title }}
                    />
                  </li>
                ))}
              </ol>
            </nav>
          </div>
        )}
        <div className="space-y-10">
          {policy.sections.map((section) => (
            <section
              key={section.id}
              id={section.id || undefined}
              className="scroll-mt-6 space-y-3"
            >
              {section.heading && (
                <h2
                  className="text-xl font-medium"
                  dangerouslySetInnerHTML={{ __html: section.heading }}
                />
              )}
              <div className={prose} dangerouslySetInnerHTML={{ __html: section.body }} />
              {section.regions.length > 0 && (
                <div className="divide-y rounded-xl border bg-card">
                  {section.regions.map((region) => (
                    <details key={region.id} id={region.id} className="group scroll-mt-6">
                      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-5 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                        <h3
                          className="font-medium [&_[id]]:scroll-mt-6"
                          dangerouslySetInnerHTML={{ __html: region.heading }}
                        />
                        <ChevronDown
                          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                          aria-hidden
                        />
                      </summary>
                      <div
                        className={`${prose} px-5 pb-5`}
                        dangerouslySetInnerHTML={{ __html: region.body }}
                      />
                    </details>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      </main>
      <footer className="mt-auto flex flex-col gap-3 border-t pt-6">
        <Disclaimer />
        <nav aria-label={t.shell.footer.nav}>
          <ul className="-mx-1 text-sm text-balance text-muted-foreground md:whitespace-nowrap">
            <li className="inline">
              <a href={env.landingUrl} className={footerLink}>
                {t.shell.footer.about}
              </a>
            </li>
            {policyLinks.map((link) => (
              <li key={link.page} className="inline">
                <Link to={link.to} className={footerLink}>
                  {t.payments.policyLinks[link.page]}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </footer>
    </div>
  );
}
