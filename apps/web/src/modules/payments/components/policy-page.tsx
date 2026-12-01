import { policyVersion } from "@mediwise/shared";
import { Link, useLocation } from "@tanstack/react-router";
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
  type PolicySection,
  washingtonSectionId,
} from "../config/policies";

type PolicyPageProps = {
  page: Page;
};

const prose =
  "space-y-3 [&_a]:font-medium [&_a]:underline [&_a]:underline-offset-4 [&_ol]:list-decimal [&_ol]:pl-6 [&_ul]:list-disc [&_ul]:pl-6";

const footerLink =
  "inline-block rounded-sm px-1 py-1 underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 data-[status=active]:text-foreground";

const openPages: Page[] = ["refunds", "contact"];

/**
 * Opens every collapsed section and notice that holds the element with this id, so an in-page link can reach it.
 *
 * @returns The element, or undefined when the page has no element with this id.
 */
function revealTarget(id: string) {
  const target = id ? document.getElementById(id) : null;
  let details = target?.closest("details");
  while (details) {
    details.open = true;
    details = details.parentElement?.closest("details");
  }
  return target ?? undefined;
}

/** Opens the collapsed section before the browser follows a link to an anchor inside it. */
function revealOnClick(event: MouseEvent) {
  const href = (event.target as Element).closest("a")?.getAttribute("href");
  if (href?.startsWith("#")) revealTarget(decodeURIComponent(href.slice(1)));
}

function SectionBody({ section }: { section: PolicySection }) {
  return (
    <>
      <div className={prose} dangerouslySetInnerHTML={{ __html: section.body }} />
      {section.regions.length > 0 && (
        <div className="divide-y rounded-xl border bg-card">
          {section.regions.map((region) => (
            <details key={region.id} id={region.id} className="group/region scroll-mt-6">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-5 py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                <h3
                  className="font-medium [&_[id]]:scroll-mt-6"
                  dangerouslySetInnerHTML={{ __html: region.heading }}
                />
                <ChevronDown
                  className="size-4 shrink-0 text-muted-foreground transition-transform group-open/region:rotate-180"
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
    </>
  );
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

  const hash = useLocation({ select: (location) => location.hash });

  useEffect(() => {
    revealTarget(decodeURIComponent(hash))?.scrollIntoView();
  }, [hash]);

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
          <p className="-mt-4 mb-10">
            <a
              href={`#${washingtonSectionId}`}
              className="font-medium underline underline-offset-4"
            >
              {t.payments.policy.washingtonLink}
            </a>
          </p>
        )}
        {openPages.includes(page) ? (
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
                <SectionBody section={section} />
              </section>
            ))}
          </div>
        ) : (
          <div className="divide-y border-y">
            {policy.sections.map((section) =>
              section.heading ? (
                <details key={section.id} id={section.id} className="group/section scroll-mt-6">
                  <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-sm py-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
                    <h2
                      className="text-lg font-medium"
                      dangerouslySetInnerHTML={{ __html: section.heading }}
                    />
                    <ChevronDown
                      className="size-4 shrink-0 text-muted-foreground transition-transform group-open/section:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  <div className="space-y-3 pb-6">
                    <SectionBody section={section} />
                  </div>
                </details>
              ) : (
                <div key={section.id} className="space-y-3 py-6">
                  <SectionBody section={section} />
                </div>
              ),
            )}
          </div>
        )}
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
        <p className="text-xs text-muted-foreground">
          {t.payments.policy.copyright(new Date().getFullYear())}
        </p>
      </footer>
    </div>
  );
}
