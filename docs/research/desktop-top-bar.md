# Desktop top bar (MEDI-209)

Research on 2026-12-02 for one desktop top bar with the main places in the centre and one profile menu. The mockups and the choices for Yash are in [docs/design/desktop-top-bar/index.html](../design/desktop-top-bar/index.html).

## Patterns

| Pattern | Seen in | Source |
| - | - | - |
| Main places as icon and label in the top bar, the account menu at the far right | LinkedIn (Home, My Network, Jobs, Messaging, Notifications, Me) | [LinkedIn blog, 2017](https://blog.linkedin.com/2017/january/19/linkedin-desktop-redesign-puts-conversations-and-content-at-the-center) |
| Main places as centred icons in the top bar | Facebook web (Home, Watch, Marketplace, Groups, Gaming) | [Engadget, 2020](https://www.engadget.com/facebook-web-browser-redesign-interview-133006571.html) |
| One avatar at the top right opens the account switcher, the current account first | Google | [Google Account Help](https://support.google.com/accounts/answer/1721977?hl=en), [9to5Google, 2023](https://9to5google.com/2023/08/09/google-account-switcher-web-material-you/) |
| The profile picture at the top right switches the profile | Netflix (up to 5 profiles) | [Netflix help](https://help.netflix.com/node/10421) |
| The team switcher is in the header | Vercel | [Vercel changelog](https://vercel.com/changelog/improved-experience-for-moving-between-your-teams-and-projects) |
| The page header (title, breadcrumb, actions) is the top of the page content, not part of the global bar | Atlassian | [Atlassian page header](https://atlassian.design/components/page-header) |

Not verified: the active-item style on Facebook and LinkedIn, the label behaviour of LinkedIn at narrow widths, and a profile count after which a switcher list must scroll. Disney+ allows 7 profiles (third-party source only). No product found shows 8 profiles in one menu.

## Guidance

- **Labels.** "A text label must be present alongside an icon." A label that shows only on hover is not enough. [NN/g, icon usability](https://www.nngroup.com/articles/icon-usability/)
- **Width classes.** Material 3: compact under 600 dp, medium 600 to 839 dp, expanded 840 dp and up. Material has no top-bar class, so the switch width is a product choice. [Android, window size classes](https://developer.android.com/develop/adaptive-apps/guides/use-window-size-classes)
- **Content width.** No standard. Common practice is a fluid content area with a cap, and a bar that uses the same cap so the edges line up.
- **Landmark.** One `nav` with a label. `aria-current="page"` on one link only. The breadcrumb is a second `nav` with its own label. [MDN, aria-current](https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Reference/Attributes/aria-current)
- **Menu button.** The trigger has `aria-haspopup` and `aria-expanded`. Enter or Space opens the menu and moves focus to the first item. Esc closes it and returns focus to the trigger. [WAI-ARIA APG, menu button](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/). Radix `DropdownMenu` (shadcn) does this, with `RadioGroup` for one choice of many and `Sub` for a submenu. [Radix docs](https://www.radix-ui.com/primitives/docs/components/dropdown-menu)

## Decision for MediWise

1. **Switch width: 768 px (`md`), as today.** The phone layout keeps its exact range. Every `md:` rule in the pages stays correct. From 768 to 1023 px the centre items show the icon only, with a tooltip and an accessible name.
2. **Icon and label from 1024 px (`lg`).** NN/g: a label is necessary. Four places fit with labels in English and Hindi.
3. **One profile menu.** The trigger shows the initial of the active profile, and the name from 1280 px (`xl`). MEDI-199 rule A says the switcher names the profile of the page, so the name is in the trigger where it fits and in the tooltip and accessible name where it does not. The menu lists every profile as a radio item (8 rows fit with no scroll), then Manage profiles, Settings, Credits, the theme, the account and Sign out.
4. **Breadcrumb in the content.** The top bar holds places, not the page title. On an inner page the breadcrumb sits above the page title, as on a phone today (Atlassian pattern).
5. **Content width stays fluid to 1600 px with 32 px gutters** (MEDI-39 decision by Yash). The bar uses the same container, so the logo lines up with the page title and the profile menu with the right edge of the content.
