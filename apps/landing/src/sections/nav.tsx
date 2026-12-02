import { Logo } from "@/components/logo";
import { LanguageSwitch } from "@/components/language-switch";
import { localePages, messages, type Locale } from "@/config/messages";
import { appLinks } from "@/lib/site";

export function Nav({ locale }: { locale: Locale }) {
  const t = messages[locale].site;
  const home = localePages[locale].path;
  const links = [
    { href: `${home}#how-it-works`, label: t.nav.howItWorks },
    { href: `${home}#pricing`, label: t.nav.pricing },
    { href: `${home}#faq`, label: t.nav.faq },
  ];
  return (
    <header className="sticky top-0 z-40">
      <div
        aria-hidden
        className="nav-backdrop absolute inset-0 border-b bg-(--glass-tint-bar) backdrop-blur-(--blur-glass-bar)"
      />
      <nav
        aria-label={t.nav.label}
        className="relative mx-auto flex h-13 max-w-content items-center gap-4 px-4 text-sm max-[359px]:gap-2 max-[359px]:px-3 md:h-14 md:gap-8 md:px-8"
      >
        <a
          href={`${home}#top`}
          className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          <Logo className="text-sm" />
        </a>
        <ul className="hidden gap-6 text-muted-foreground md:flex">
          {links.map((link) => (
            <li key={link.href}>
              <a href={link.href} className="transition-colors hover:text-foreground">
                {link.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-2 min-[360px]:gap-3 sm:gap-4">
          <LanguageSwitch current={locale} compact />
          <a
            href={appLinks.signIn(locale)}
            className="inline-flex h-8 items-center rounded-md font-medium whitespace-nowrap transition-colors hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-4"
          >
            {t.signIn}
          </a>
          <a
            href={appLinks.signUp(locale)}
            className="inline-flex h-8 items-center rounded-md bg-primary px-2.5 whitespace-nowrap min-[360px]:px-3 font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {t.readReport}
          </a>
        </div>
      </nav>
    </header>
  );
}
