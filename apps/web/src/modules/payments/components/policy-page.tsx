import { policyVersion } from "@mediwise/shared";
import { Link, useLocation } from "@tanstack/react-router";
import { ChevronDown } from "lucide-react";
import {
  type MouseEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { Logo } from "@/common/components/brand/logo";
import { Disclaimer } from "@/common/components/disclaimer";
import { PageHeader } from "@/common/components/page-header";
import { getIntlTag, useT } from "@/common/hooks/use-locale";
import { env } from "@/config/env";
import { cn } from "@/lib/utils";
import {
  contact,
  policies,
  policyLinks,
  type PolicyPage as Page,
  type PolicySection,
  sectionsHolding,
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

/** Decodes a raw `#fragment` from an href, and keeps the text as it is when it is not valid percent-encoding. */
function decodeFragment(fragment: string) {
  try {
    return decodeURIComponent(fragment);
  } catch {
    return fragment;
  }
}

type Disclosure = {
  isOpen: (id: string) => boolean;
  toggle: (id: string) => void;
  reveal: (id: string) => void;
};

/**
 * Hides a closed panel with `hidden="until-found"` and opens it when browser find matches text in it.
 *
 * @remarks
 * React renders `hidden` only as a boolean attribute, so the ref sets the `until-found` value.
 */
function useUntilFound(open: boolean, onMatch: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    if (open) {
      panel.removeAttribute("hidden");
      return;
    }
    panel.setAttribute("hidden", "until-found");
    panel.addEventListener("beforematch", onMatch);
    return () => panel.removeEventListener("beforematch", onMatch);
  }, [open, onMatch]);
  return ref;
}

type DisclosureSectionProps = {
  id: string;
  heading: string;
  level: "h2" | "h3";
  disclosure: Disclosure;
  buttonClassName: string;
  panelClassName: string;
  children: ReactNode;
};

function DisclosureSection({
  id,
  heading,
  level: Heading,
  disclosure,
  buttonClassName,
  panelClassName,
  children,
}: DisclosureSectionProps) {
  const open = disclosure.isOpen(id);
  const panel = useUntilFound(open, () => disclosure.reveal(id));
  return (
    <div id={id} data-disclosure className="scroll-mt-6">
      <Heading className="[&_[id]]:scroll-mt-6">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          onClick={() => disclosure.toggle(id)}
          className={cn(
            "flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 py-3 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
            buttonClassName,
          )}
        >
          <span dangerouslySetInnerHTML={{ __html: heading }} />
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
            aria-hidden
          />
        </button>
      </Heading>
      <div ref={panel} id={`${id}-panel`} className={panelClassName}>
        {children}
      </div>
    </div>
  );
}

function SectionBody({ section, disclosure }: { section: PolicySection; disclosure: Disclosure }) {
  return (
    <>
      <div className={prose} dangerouslySetInnerHTML={{ __html: section.body }} />
      {section.regions.length > 0 && (
        <div className="divide-y rounded-xl border bg-card">
          {section.regions.map((region) => (
            <DisclosureSection
              key={region.id}
              id={region.id}
              heading={region.heading}
              level="h3"
              disclosure={disclosure}
              buttonClassName="rounded-xl px-5 font-medium"
              panelClassName="px-5 pb-5"
            >
              <div className={prose} dangerouslySetInnerHTML={{ __html: region.body }} />
            </DisclosureSection>
          ))}
        </div>
      )}
    </>
  );
}

/**
 * Holds the open policy sections and opens every section while the page prints.
 *
 * @remarks
 * The print flag flushes at once because the browser lays out the printout right after `beforeprint`.
 */
function useDisclosure(sections: PolicySection[], hash: string) {
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set(sectionsHolding(sections, hash)),
  );
  const [openedFor, setOpenedFor] = useState(hash);
  const [printing, setPrinting] = useState(false);
  const reveal = (id: string) =>
    setOpen((current) => new Set([...current, ...sectionsHolding(sections, id)]));

  if (hash !== openedFor) {
    setOpenedFor(hash);
    reveal(hash);
  }

  useEffect(() => {
    if (hash) document.getElementById(hash)?.scrollIntoView();
  }, [hash]);

  useEffect(() => {
    const start = () => flushSync(() => setPrinting(true));
    const end = () => setPrinting(false);
    window.addEventListener("beforeprint", start);
    window.addEventListener("afterprint", end);
    return () => {
      window.removeEventListener("beforeprint", start);
      window.removeEventListener("afterprint", end);
    };
  }, []);

  const disclosure: Disclosure = {
    isOpen: (id) => printing || open.has(id),
    reveal,
    toggle: (id) =>
      setOpen((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
  };

  /** Opens the collapsed section before the browser follows a link to an anchor inside it. */
  const revealOnClick = (event: MouseEvent) => {
    const href = (event.target as Element).closest("a")?.getAttribute("href");
    if (href?.startsWith("#")) flushSync(() => reveal(decodeFragment(href.slice(1))));
  };

  return { disclosure, revealOnClick };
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

  const { disclosure, revealOnClick } = useDisclosure(policy.sections, hash);

  return (
    <PolicyFrame>
      <main onClick={revealOnClick}>
        <PageHeader
          title={policy.title}
          description={`${t.payments.policy.version(policyVersion)} ${t.payments.policy.lastChange(updated)}`}
        />
        {page === "privacy" && (
          <p className="-mt-4 mb-10 flex flex-col items-start gap-3">
            <a
              href={`#${washingtonSectionId}`}
              className="font-medium underline underline-offset-4"
            >
              {t.payments.policy.washingtonLink}
            </a>
            <Link to="/delete-account" className="font-medium underline underline-offset-4">
              {t.payments.deletion.title}
            </Link>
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
                <SectionBody section={section} disclosure={disclosure} />
              </section>
            ))}
          </div>
        ) : (
          <div className="divide-y border-y">
            {policy.sections.map((section) =>
              section.heading ? (
                <DisclosureSection
                  key={section.id}
                  id={section.id}
                  heading={section.heading}
                  level="h2"
                  disclosure={disclosure}
                  buttonClassName="rounded-sm text-lg font-medium"
                  panelClassName="space-y-3 pb-6"
                >
                  <SectionBody section={section} disclosure={disclosure} />
                </DisclosureSection>
              ) : (
                <div key={section.id} className="space-y-3 py-6">
                  <SectionBody section={section} disclosure={disclosure} />
                </div>
              ),
            )}
          </div>
        )}
      </main>
    </PolicyFrame>
  );
}

export function PolicyFrame({ children }: { children: ReactNode }) {
  const t = useT();
  return (
    <div className="safe-area-cover mx-auto flex min-h-svh max-w-measure flex-col gap-10 px-4 pt-[calc(--spacing(12)+var(--safe-top))] pb-12 md:px-8">
      <Link to="/" className="w-fit">
        <Logo className="text-lg" />
      </Link>
      {children}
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
          {t.payments.policy.copyright(new Date().getFullYear(), contact.businessName)}
        </p>
      </footer>
    </div>
  );
}
