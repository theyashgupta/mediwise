# MediWise design foundation

A calm health tool. Low saturation, warm neutrals, borders instead of shadows, one accent. Every token lives in `packages/design-tokens/tokens/*.json`, and `apps/web/src/styles/globals.css` imports the CSS the package builds. Components use token classes only (`bg-card`, `text-muted-foreground`). `packages/design-tokens/src/color.test.ts` fails when a text token drops under 4.5:1 on its surfaces. See [Design v2](#design-v2-tokens-and-glass).

The kitchen sink (`/dev/kitchen-sink`, dev builds only) shows every primitive and common component in both themes side by side.

## Theme mechanics

- Each colour token is declared once with `light-dark(light, dark)`. The nearest `color-scheme` picks the value.
- `[data-theme="light" | "dark"]` sets `color-scheme` on any element. The root carries the user's choice. No attribute means "match system".
- `index.html` applies the stored choice before first paint, so a page load does not flash. The choice is stored per browser in `localStorage` under `theme`. Settings and the user menu both change it.
- The `dark:` variant follows the closest `[data-theme]`, for one nested panel at most. Do not nest themes deeper than root plus one panel.
- Print is always black on white.

## Palette

| Token | Light | Dark | Use |
| - | - | - | - |
| background | `#FBFAF7` | `#181715` | Page |
| card / popover | `#FFFEFD` | `#1E1D1B` / `#232120` | Raised surfaces |
| sidebar | `#F7F5F1` | `#141211` | Side and bottom navigation |
| panel | `#F6F3EF` | `#181715` | Desktop content panel under the top bar (MEDI-209) |
| muted / secondary | `#F2F0EC` | `#262523` | Quiet fills, skeletons |
| accent | `#EFECE8` | `#2D2B29` | Hover fill |
| border | `#E0DDDA` | `#32302E` | Cards, dividers, outline buttons |
| input | `#8F8B87` | `#716E6B` | Edge of inputs, selects, textareas, checkboxes and switches, 3:1 or higher on every surface (MEDI-191) |
| field | card | `#232120` | Fill of inputs, selects and textareas |
| foreground | `#201C19` | `#ECEBE8` | Text |
| muted-foreground | `#68625E` | `#A8A49F` | Secondary text |
| primary | `#176B6B` | `#76C8C7` | The one accent: actions, links, active nav, score ring |
| primary-hover | `#055C5C` | `#8BD7D6` | Primary button hover |
| ring | `#2D8A8A` | `#56A8A7` | Focus rings |
| destructive | `#B63132` | `#F47B74` | Delete actions and form errors only |
| chart-1 to chart-5 | `#176B6B` `#568999` `#5E617A` `#7B6F66` `#99B4B4` | `#76C8C7` `#74A8B8` `#9EA2C4` `#A69C95` `#567979` | Chart series, never status |

Status scale, for results only (a marker, a pattern, a score change):

| Status | Text and mark, light / dark | Soft fill, light / dark |
| - | - | - |
| optimal | `#31693F` / `#89D298` | `#E1F5E4` / `#1F3423` |
| watch | `#875814` / `#EDBF71` | `#FDECD1` / `#3E2D15` |
| risk | `#A63C0C` / `#F99C7C` | `#FEE9E2` / `#48261A` |
| unknown | `#5D646C` / `#A7AFB7` | `#EBEFF2` / `#2B2E32` |

Each status colour passes 4.5:1 on its soft fill, the background and the card, in both themes (lowest is 5.2:1).

Why these choices:

- **Teal, not sage.** Sage sits next to the "optimal" green, so a sage button reads as a good result. Teal (hue 195) stays clinical and calm, and it is clearly apart from every status hue.
- **Warm stone neutrals.** Pure grey reads as a default template. A hue of about 70 with very low chroma feels like paper and keeps text crisp.
- **Lifted charcoal in dark.** Pure black makes bright text glow and hides borders. `#181715` keeps edges visible and is easier on the eyes at night.
- **Risk is red-orange (hue 40), destructive is red (hue 25).** A delete button must not look like a lab result.

## Type

| Token | Size / line height | Use |
| - | - | - |
| `text-display` + `font-display` | 36 / 40, Instrument Serif | The one page title (`PageHeader`) |
| `text-3xl` | 30 / 36 | Score numbers |
| `text-2xl` | 24 / 32 | Verdict line |
| `text-xl` | 20 / 28 | Section titles |
| `text-lg` | 17 / 26 | Lead text |
| `text-base` | 15 / 24 | Body |
| `text-sm` | 14 / 20 | Labels, secondary text, controls |
| `text-xs` | 12 / 16 | Captions |

- **Inter** for the UI. Body text uses tabular numbers, so columns of values line up.
- **JetBrains Mono** (`font-mono`) for values and units. Give the unit `text-muted-foreground`.
- **Instrument Serif** for at most one heading per screen. `PageHeader` already uses it, so do not add another.
- Fonts are self-hosted: the latin and latin-ext woff2 files of Inter, Instrument Serif and JetBrains Mono are in `apps/web/public/fonts`, with `@font-face` rules in `globals.css`. No request goes to Google (MEDI-165).

## Spacing and layout

- 4 px grid (Tailwind spacing). Inside a component: 2, 3 or 4. Between blocks in a section: 6. Between sections: 10 or 12.
- Content width `max-w-content` (1600 px), padding 16 px on mobile and 32 px from `md`. See [Layout widths](#layout-widths).
- Prose blocks use `max-w-measure` (72ch). Do not use `max-w-prose`, Tailwind fixes it at 65ch.
- Auth column width `max-w-auth` (420 px). On a phone the column is full width with 16 px gutters.
- From `md` one 64 px top bar holds the navigation (MEDI-209). Below `md`, a bottom tab bar replaces it. See [Navigation](#navigation).
- Radius scale (MEDI-191, see [component-layer.md](research/component-layer.md)): `rounded-lg` (12 px) for buttons, inputs, selects and menu items, `rounded-xl` (16 px) for cards, panels, popovers and empty states, `rounded-2xl` (24 px) for dialogs and sheets. One approved exception (Yash, MEDI-209): the desktop content panel under the top bar uses 32 px top corners, for this one frame only. `sm` is 8 and `md` is 10. Badges and avatars keep `rounded-full`. Use the step names: `cn` merges only Tailwind's own names, so a named alias would not replace a caller's class.
- Control heights: `h-8` (32 px), `h-10` (40 px, the default), `h-12` (48 px, one main action), `size-11` (44 px, the smallest target under `md`).
- Focus: a solid 2 px outline in `--ring` with a 2 px offset on every control. The ring passes 3:1 on every surface in both themes.

## Elevation

- Surfaces separate with a 1 px border or ring, never a shadow. `shadow-xs` and `shadow-sm` render nothing.
- Only overlays (menus, select lists, toasts, sheets) use `shadow-md` and up, which map to one soft overlay shadow.
- A card is one step lighter than the page in both themes. In dark, a popover is one more step lighter.
- Glass panels (`GlassCard`, the glass `PageHeader`, `GlassDialogContent`) use `shadow-(--shadow-glass)`: a lit top edge and one soft shadow. Glass bars (the phone header) have no shadow. The desktop top bar is solid `bg-card` (MEDI-209). The phone tab bar floats over the page, so it also uses `shadow-(--shadow-glass)`.

## Do and do not

| Do | Do not |
| - | - |
| `className="bg-card text-muted-foreground"` | `className="bg-[#fff] text-gray-500"` |
| `<StatusBadge status="watch" />` next to a marker | `text-optimal` on a success toast, a button or a "saved" message |
| `font-mono` for `5.42 mmol/L` | Serif on a section title or a card title |
| `variant="destructive"` for delete | `bg-risk` on a delete button |
| A border to separate a card | `shadow-lg` on a card |
| `IconAction` with a tooltip and an `aria-label` for a secondary action with a clear icon (compare, export, share, print) | A row of labelled outline buttons for secondary actions |
| Delete as a `destructive` item in `OverflowMenu`, then the confirm dialog | A delete button next to the other actions, one tap from a mistake |
| A text label on every primary action (Read my report, Send, Save, Buy) | An icon-only primary action |

**Action rule (MEDI-170).** Secondary actions with a clear icon are icon buttons with a tooltip. Destructive actions live in an overflow menu. Primary actions keep their label. `IconAction` and `OverflowMenu` in `common/components/icon-action.tsx` carry the rule: 44 px targets under `md`, 36 px from `md`, and the tooltip label is the `aria-label`. Touch does not open a tooltip, so a phone reads the `aria-label`. `PageHeader tools` puts the group at the top right. The kitchen sink shows the pattern.

Screenshots on 2026-10-15, web dev server on `mediwise-dev`, the demo account. A script checked 88 combinations of report and trend pages at 390 and 1280 px, in both themes for the reports. No crumb wrapped and no page scrolled sideways.

| Report header | Light | Dark |
| - | - | - |
| 1280 px | [light](design/screenshots/medi-170-report-header-1280-light.png) | [dark](design/screenshots/medi-170-report-header-1280-dark.png) |
| 390 px | [light](design/screenshots/medi-170-report-header-390-light.png) | [dark](design/screenshots/medi-170-report-header-390-dark.png) |
| 1280 px, tooltip and menu | [tooltip](design/screenshots/medi-170-report-header-1280-light-tooltip.png) | [menu](design/screenshots/medi-170-report-header-1280-light-menu.png) |
| Marker crumb, three levels | [1280 px](design/screenshots/medi-170-marker-crumb-1280-light.png) | [390 px](design/screenshots/medi-170-marker-crumb-390-light.png) |

**Large text and the crumb (MEDI-177).** The Trends list switches to its wide columns by the width of the list, not the width of the screen, so 200 percent text gets the phone layout. Header action rows wrap. A marker name stays whole in the crumb at 390 px, and the report title truncates. Screenshots on 2026-10-16, web dev server on `mediwise-dev`, the demo account: [marker page at 390 px](design/screenshots/medi-177-marker-crumb-390-light.png), [Trends at 390 px with Improving and Risk](design/screenshots/medi-177-trends-improving-risk-390-light.png).

**Profile switch is a workspace switch (MEDI-199).** A report, marker or episode page makes its own profile the active profile, so the switcher always names the profile of the page. A switch on one of these pages opens the reports of the new profile, or home when it has no reports. A list page stays and shows the new profile. Screenshots on 2026-11-16, web dev server on `mediwise-dev`, the demo account, on a marker page of Meera Mehta: [switcher open at 390 px](design/screenshots/medi-199-switch-marker-390-light.png), [after the switch at 1280 px](design/screenshots/medi-199-switch-landed-1280-light.png), dark versions beside them.

## Brand

The mark is a drop with a reading line: a blood sample and the value read from it. The maintainer chose it on 2026-10-13 from three candidates, see the [renders](design/logo/candidates/).

| Part | Source |
| - | - |
| Mark | `apps/web/public/favicon.svg`, a 20 x 20 grid. `common/components/brand/logo.tsx` carries the same path. Change both together. |
| Wordmark | "MediWise" in Inter SemiBold, letter spacing -0.025em. `docs/design/logo/wordmark.svg` holds the outlines for raster files. |
| Components | `LogoMark`, `Wordmark` and `Logo` (mark plus wordmark) in `common/components/brand/logo.tsx`. |
| Raster files | `node scripts/generate-brand-assets.mjs` writes `favicon.ico`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` and `og-image.png` in `apps/web/public`. Run it after the mark changes and commit the output. |

Why Inter for the wordmark: Instrument Serif is for one heading per screen, and `PageHeader` already uses it. The logo is on every screen, so a serif logo would make two. Inter SemiBold also stays clear at 15 px in the side navigation.

Rules:

- **Clear space.** Keep half the mark height free on every side. Between the mark and the wordmark, the gap is a third of the mark height (8 px next to a 24 px mark).
- **Minimum size.** The mark alone is 16 px tall. The mark with the wordmark is 20 px tall. At 16 px the reading line is 2 px thick and sits on whole pixels, also at 32 and 48 px.
- **Two colour versions.** Teal: `text-primary` (`#176B6B` light, `#76C8C7` dark). Neutral: `text-foreground` (`#201C19` light, `#ECEBE8` dark). Use teal by default and neutral where a second colour would be noise.
- **App icons** reverse the teal version: a mark in the background colour (`#FBFAF7`) on a full teal tile, so it shows on any wallpaper. The mark is 55% of the tile height, inside the safe zone of a maskable icon.
- **favicon.svg** switches to the dark teal with `prefers-color-scheme`. `favicon.ico` cannot switch, so it uses the ring teal (`#2D8A8A`), which shows on light and dark tab bars.
- **Theme colour.** `index.html` sets `theme-color` for light (`#FBFAF7`) and dark (`#181715`) from the system setting. A theme that the user selects in the app sets both tags to its colour, so the status bar of the installed app follows the app theme. `site.webmanifest` can hold one value only, so it uses the light background.

| Do | Do not |
| - | - |
| `<Logo />` or `<LogoMark />` | Copy the SVG path into a new file |
| Teal or neutral | A status colour (optimal, watch, risk) on the mark |
| The mark flat, one colour | A gradient, shadow, outline or second colour |
| The reading line as drawn | Remove, move or rotate the line, or stretch the drop |
| The wordmark in Inter SemiBold | The wordmark in Instrument Serif or any other font |
| The teal mark on the background, card or sidebar | The teal mark on a teal fill or a photo |

Screenshots on 2026-10-13, web dev server, no data loaded:

| Page | Light | Dark |
| - | - | - |
| Sign in | [light](design/logo/login-light.jpg) | [dark](design/logo/login-dark.jpg) |
| App shell | [light](design/logo/shell-light.jpg) | [dark](design/logo/shell-dark.jpg) |
| App shell, phone | [light](design/logo/shell-light-phone.jpg) | [dark](design/logo/shell-dark-phone.jpg) |
| Link preview | [og-image.png](../apps/web/public/og-image.png) | |

## Control layer (MEDI-191)

Every page uses the controls in `apps/web/src/common/components/controls`. They wrap the shadcn and Radix primitives and use tokens only. The decisions and the measured values are in [component-layer.md](research/component-layer.md).

- **Button.** Variants primary, secondary, outline, ghost, destructive and link. Sizes sm (32 px), md (40 px) and lg (48 px). `loading` keeps the width and blocks a second press.
- **IconButton.** The required `label` is the `aria-label` and the tooltip. It is 44 px under `md`.
- **Input, Textarea, Select and Field.** Field links the label, the hint and the error to its control.
- **Lint.** `pnpm lint` fails when a file imports `@/components/ui/button`, `input`, `select` or `textarea`. Only the layer and `components/ui` may import them.
- **Forms.** A react-hook-form field keeps `FormItem`, `FormLabel` and `FormMessage`. The layer control goes inside `FormControl`. A label and a control without react-hook-form use Field.
- **Overlays.** `globals.css` sets the radius of shadcn dialog content (24 px), menus (16 px) and menu items (12 px). The CLI files stay as generated.
- **Screenshots.** Every page is in `design/pages` at 390 and 1280 px, in both themes. The names start with `before-medi-191-` and `after-medi-191-`. [medi-191-pair-review.md](design/medi-191-pair-review.md) has the review of each pair. To take them again, run `SWEEP_LABEL=<label> pnpm --filter @mediwise/e2e sweep` against the dev server. `SWEEP_OUT=<folder>` writes them to another folder under the repo root, and `SWEEP_PAGES=<name,name>` takes only those pages. The sweep paints rows that use `content-visibility: auto` before each full-page shot.

## Primitives and libraries

The primitives in `src/components/ui` come from the shadcn CLI with the `vega` preset (`pnpm dlx shadcn@latest apply vega`): Lucide icons, Inter, the classic density. We did not install the preset's `@fontsource-variable/inter` package because the web serves its own font files. To regenerate a component, run `pnpm dlx shadcn@latest add <name> --overwrite` from `apps/web`.

We checked these collections on 2026-10-12 and adopted none. No primitive is missing, and each one fails at least one rule (free, no new runtime dependency, shadcn registry, Radix base).

| Library | Verdict |
| - | - |
| Origin UI (now coss) | Skip. Origin is a frozen snapshot, and coss ui is built on Base UI, not Radix. |
| affectui.com | Skip. The site shows no licence, repository or install path. |
| kobra.systems | Skip. Proprietary, the free tier is personal use only, and it needs `motion`. |
| uiarc.dev | Skip. Needs `motion`, Pro licence is restrictive, Tailwind v4 support is not stated. |
| evilcharts.com | Skip. MIT and current, but it ignores `--chart-*`, has no sparkline or reference band, and adds `motion`. |
| transitions.dev | Skip. Custom licence and its own CLI, not a shadcn registry. |
| beui.dev | Skip. `motion` is a core dependency. |
| boardui.com | Skip. Its own CLI, no shadcn registry, and it brings React Aria and TanStack Table. |

Charts: for the trend and marker charts in MEDI-35, prefer the shadcn `chart` component. It reads `--chart-1` to `--chart-5` and supports a reference band through Recharts `ReferenceArea`. Its Recharts dependency is a registry component dependency, so MEDI-35 names it in its report.

## Screenshots

Screenshots use the demo account (made-up profile "Arjun Mehta", the two sample reports in `apps/api/fixtures/golden`). Never capture a real report. Full page at 1440 px.

| Page | Screenshot |
| - | - |
| Dashboard, light | [after](design/after-dashboard-light.png) |
| Dashboard, dark | [after](design/after-dashboard-dark.png) |
| Report, light | [after](design/after-report-light.png) |
| Report, dark | [after](design/after-report-dark.png) |

Lighthouse accessibility on 2026-10-12 (desktop, dev server): 99 on `/` and the report page in both themes. The only failure was `role="img"` on the ScoreRing `<figure>`. After the fix, the report page in dark scores 100.

## Pages (MEDI-35)

Every screen uses the foundation above. The patterns below repeat across pages, so a new page starts from them.

- **Page title.** `PageHeader` on every page, with the actions on the right. The marker page and the auth card use the same display font for their title.
- **Section.** `Section` from `common/components` gives every section one header: a `text-xl` title, an optional one-line description and an optional action link.
- **Rows.** A list is one card with `divide-y`, rows at `px-4 py-3`, a status mark or badge, and the value right-aligned in `font-mono`.
- **Insight card.** Patterns and findings use `InsightCard`: title, status badge on the right, body, then marker chips. A chip shows the marker name and its value in `font-mono`.
- **Values.** `MarkerValue` writes every number in JetBrains Mono, with the unit in `text-muted-foreground`. Printed text values stay in Inter.
- **Status colour.** Status colours mark results only: marker status, pattern severity, trend direction, the score change since the last visit and the status meter on the dashboard. A notice that is not a result uses `bg-muted`.
- **Charts.** `ValueChart` in `common/components` draws the marker trajectory and the trend detail. It uses the shadcn `chart` component, the line is `--chart-1`, each dot has its status colour, and the optimal range is a `ReferenceArea` band. Sparklines draw with `stroke-chart-1`.
- **Sticky bars.** The marker filter on the report and the compare table header stick under the app header (`top-12`).
- **Footer.** The app shell and the auth pages show the disclaimer once, with links to the four policy pages.
- **Doctor export.** The export page sets `data-theme="light"`, so it stays black on white in both themes and in print.
- **Score ring (MEDI-78).** `ScoreRing` takes a `size`: `sm` (48 px), `md` (112 px, 144 px from the `sm` breakpoint) or `lg` (144 px, 160 px from the `sm` breakpoint). `sm` shows the score only and puts the tier under the ring in `text-xs`. `md` and `lg` show the tier inside. "Platinum" is the widest tier name in English and Hindi. It measures 48.8 px at 12 px, wider than the 48 px ring. The e2e spec `score-ring.spec.ts` measures the tier box against the inner circle at each size, in both languages, at 1280 px and 390 px.
- **Previous values on the export (MEDI-53).** The Move first and Markers tables get a Previous column between Value and Unit. It shows the value from the profile's previous done report, with ↑ or ↓ when the printed values differ. The mark has a screen reader label ("Higher now", "Lower now"). One line under the profile block names the previous report. A first report shows no column and no line. The page fits A4 portrait with the column.
- **Year in review (MEDI-60).** `/year-review` opens from a profile card (two reports or more) and from a card on Home under the latest report. The page shows the intro, three tiles (score, reports, labs), then Markers that moved, Markers still at risk and Markers measured once. The window ends at the latest report and starts 13 months before it, so a yearly test that comes a few weeks late still counts. A profile with fewer than two visits in the window gets a 404 from the API and shows no card. Print hides the app top bar, header and tab bar, so every app page prints black on white with its content only.
- **Year in review cost (MEDI-60).** The intro is one claude-haiku-5-5 call with the narrative validator, cached on the profile under a hash of the model, prompt and facts. Measured on the demo profile on 2026-10-13, 4 runs: 578 input tokens, 1,131 cached prompt tokens and 287 to 328 output tokens, 0.021 to 0.023 cents a call. Every run passed the validator on the first try. With no prompt cache and one retry, the worst case is about 0.07 cents, under the 0.2 cent limit. A second open costs nothing.

Decisions:

- **We capped the score** was in the watch colour. It is not a result, so it is now a neutral note with an info icon.
- **Recharts** came in as the dependency of the shadcn `chart` registry component. It is the only new runtime dependency.
- **Settings** puts each title and description on the left and the controls in a card on the right, from `md`.

Screenshots: the demo account (made-up profile "Arjun Mehta", the two sample reports in `apps/api/fixtures/golden`), report "Sunrise Diagnostics, 9 Mar 2024". Desktop is a full page at 1440 px. Phone is a full page at 390 px. At 390 px no page scrolls sideways.

| Page | Light | Dark | Phone |
| - | - | - | - |
| Dashboard | [after](design/pages/after-dashboard-light.jpg) | [after](design/pages/after-dashboard-dark.jpg) | [after](design/pages/after-dashboard-light-phone.jpg) |
| Home, Your family (MEDI-51), 1440 and 1920 px, phone at 390 px; with only the self profile: [light](design/pages/after-family-self-light-1440.jpg), [phone](design/pages/after-family-self-light-390.jpg) | [after](design/pages/after-family-light-1440.jpg), [1920](design/pages/after-family-light-1920.jpg) | [after](design/pages/after-family-dark-1440.jpg), [1920](design/pages/after-family-dark-1920.jpg) | [light](design/pages/after-family-light-390.jpg), [dark](design/pages/after-family-dark-390.jpg) |
| Home, Due for retest (MEDI-54). The demo report has HbA1c and ACR in range, so the two rows are added to the dashboard response in the browser for the capture | [after](design/pages/after-retest-light.jpg) | [after](design/pages/after-retest-dark.jpg) | [light](design/pages/after-retest-light-phone.jpg), [dark](design/pages/after-retest-dark-phone.jpg) |
| Report with findings and studies (29 Mar 2025) | [after](design/pages/after-report-studies-light.jpg) | | |
| Report | [after](design/pages/after-report-light.jpg) | [after](design/pages/after-report-dark.jpg) | [after](design/pages/after-report-light-phone.jpg) |
| Marker | [after](design/pages/after-marker-light.jpg) | [after](design/pages/after-marker-dark.jpg) | [after](design/pages/after-marker-light-phone.jpg) |
| Trends | [after](design/pages/after-trends-light.jpg) | [after](design/pages/after-trends-dark.jpg) | [after](design/pages/after-trends-light-phone.jpg) |
| Trend detail | [after](design/pages/after-trend-light.jpg) | [after](design/pages/after-trend-dark.jpg) | [after](design/pages/after-trend-light-phone.jpg) |
| Compare | [after](design/pages/after-compare-light.jpg) | [after](design/pages/after-compare-dark.jpg) | [after](design/pages/after-compare-light-phone.jpg) |
| Year in review (MEDI-60), 9 Mar 2024 to 29 Mar 2025, no marker moved status; [print](design/pages/after-year-review-print.jpg) | [after](design/pages/after-year-review-light.jpg) | [after](design/pages/after-year-review-dark.jpg) | [light](design/pages/after-year-review-light-phone.jpg), [dark](design/pages/after-year-review-dark-phone.jpg) |
| Home, the last full panel leads with "New since" above it (MEDI-74), dense history fixture, 1440 and 1920 px | [after](design/pages/after-home-lead-light-1440.jpg), [1920](design/pages/after-home-lead-light-1920.jpg) | | [after](design/pages/after-home-lead-light-390.jpg) |
| Home, Year in review card (MEDI-60) | [after](design/pages/after-year-review-home-light.jpg) | [after](design/pages/after-year-review-home-dark.jpg) | [after](design/pages/after-year-review-home-light-phone.jpg) |
| Home, Confirm your family profiles (MEDI-61). Two made-up family profiles with the consent dates cleared for the capture | [after](design/pages/after-consent-home-prompt-light.jpg) | | [after](design/pages/after-consent-home-prompt-light-phone.jpg) |
| Home, the health overview (MEDI-159): see a doctor, patterns across reports, and habits and questions for your doctor above the latest report card, 1440 px, phone at 390 px | [after](design/pages/after-home-overview-light-1440.jpg) | [after](design/pages/after-home-overview-dark-1440.jpg) | [light](design/pages/after-home-overview-light-390.jpg), [dark](design/pages/after-home-overview-dark-390.jpg) |
| Reports | [after](design/pages/after-reports-light.jpg) | [after](design/pages/after-reports-dark.jpg) | [after](design/pages/after-reports-light-phone.jpg) |
| Reports, score ring with the tier under it (MEDI-78); Hindi: [before](design/pages/before-reports-ring-light-1440-hi.jpg), [after](design/pages/after-reports-ring-light-1440-hi.jpg), [phone dark before](design/pages/before-reports-ring-dark-390-hi.jpg), [after](design/pages/after-reports-ring-dark-390-hi.jpg) | [before](design/pages/before-reports-ring-light-1440.jpg), [after](design/pages/after-reports-ring-light-1440.jpg) | [before](design/pages/before-reports-ring-dark-1440.jpg), [after](design/pages/after-reports-ring-dark-1440.jpg) | light [before](design/pages/before-reports-ring-light-390.jpg), [after](design/pages/after-reports-ring-light-390.jpg), dark [before](design/pages/before-reports-ring-dark-390.jpg), [after](design/pages/after-reports-ring-dark-390.jpg) |
| Home and report with the large rings, unchanged (MEDI-78) | [home](design/pages/after-home-ring-light-1440.jpg), [report](design/pages/after-report-ring-light-1440.jpg) | [home](design/pages/after-home-ring-dark-1440.jpg), [report](design/pages/after-report-ring-dark-1440.jpg) | light [home](design/pages/after-home-ring-light-390.jpg), [report](design/pages/after-report-ring-light-390.jpg), dark [home](design/pages/after-home-ring-dark-390.jpg), [report](design/pages/after-report-ring-dark-390.jpg) |
| Upload; with a photo warning (MEDI-55): [light](design/pages/after-upload-warning-light.jpg), [phone](design/pages/after-upload-warning-light-phone.jpg) | [after](design/pages/after-upload-light.jpg) | [after](design/pages/after-upload-dark.jpg) | [after](design/pages/after-upload-light-phone.jpg) |
| Profiles | [after](design/pages/after-profiles-light.jpg) | [after](design/pages/after-profiles-dark.jpg) | [after](design/pages/after-profiles-light-phone.jpg) |
| Add a family member, a child saved without the two ticks (MEDI-61), viewport only | [after](design/pages/after-consent-child-form-refused-light.jpg) | | |
| Privacy policy with family, children and deletion records (MEDI-61) | [after](design/pages/after-consent-privacy-light.jpg) | | |
| Settings | [after](design/pages/after-settings-light.jpg) | [after](design/pages/after-settings-dark.jpg) | [after](design/pages/after-settings-light-phone.jpg) |
| Credits | [after](design/pages/after-credits-light.jpg) | [after](design/pages/after-credits-dark.jpg) | [after](design/pages/after-credits-light-phone.jpg) |
| Doctor export with previous values (29 Mar 2025, previous 9 Mar 2024, MEDI-53) | [after](design/pages/after-export-light.jpg) | [after](design/pages/after-export-dark.jpg) | [after](design/pages/after-export-light-phone.jpg) |
| Report, Notes for this visit after a save (MEDI-63), 29 Mar 2025 | [after](design/pages/after-visit-note-report-light.jpg) | | |
| Doctor export with the visit note under the visit dates (MEDI-63) | [after](design/pages/after-visit-note-export-light.jpg) | | |
| Share-with-doctor page with the visit note (MEDI-63). The link was ended after the capture | [after](design/pages/after-visit-note-share-light.jpg) | | |
| Sign in | [before](design/pages/before-login-light.jpg), [after](design/pages/after-login-light.jpg) | [before](design/pages/before-login-dark.jpg), [after](design/pages/after-login-dark.jpg) | [after](design/pages/after-login-light-phone.jpg) |
| Create account | [before](design/pages/before-signup-light.jpg), [after](design/pages/after-signup-light.jpg) | [before](design/pages/before-signup-dark.jpg), [after](design/pages/after-signup-dark.jpg) | [after](design/pages/after-signup-light-phone.jpg) |
| Forgot password | [before](design/pages/before-forgot-password-light.jpg), [after](design/pages/after-forgot-password-light.jpg) | [before](design/pages/before-forgot-password-dark.jpg), [after](design/pages/after-forgot-password-dark.jpg) | [after](design/pages/after-forgot-password-light-phone.jpg) |
| Reset password | [before](design/pages/before-reset-password-light.jpg), [after](design/pages/after-reset-password-light.jpg) | [before](design/pages/before-reset-password-dark.jpg), [after](design/pages/after-reset-password-dark.jpg) | [after](design/pages/after-reset-password-light-phone.jpg) |
| Ask, the chat with cited chips, the fact card in the right column from 1280 px and a bottom sheet below it, a worry answer with its facts first (MEDI-77), two real answers on Haiku, 1440 and 1920 px | [after](design/pages/after-ask-light-1440.jpg), [1920](design/pages/after-ask-light-1920.jpg) | [after](design/pages/after-ask-dark-1440.jpg), [1920](design/pages/after-ask-dark-1920.jpg) | [light](design/pages/after-ask-light-390.jpg), [dark](design/pages/after-ask-dark-390.jpg) |

Lighthouse accessibility on 2026-10-12 (desktop, dev server, Lighthouse 12.8.2): 100 on `/`, the report page and `/trends`, in both themes. The first run gave the report page 96 in light, because the inactive tab label (`text-foreground/60` in the vega `TabsTrigger`) was 4.26:1. The report page now passes `text-muted-foreground` to its tabs.

## Navigation

The app shell lives in `src/layouts`. The four places are Home, Reports, Trends and Profiles, and Settings is in the profile menu. `layouts/nav.ts` holds them, their shortcut keys and the page titles for the breadcrumb.

- **Top bar, from 768 px (MEDI-209).** `AppTopBar`, 64 px, sticky, `bg-card` and no blur. The page frame is `bg-card` too, and the content is a `bg-panel` panel with 32 px top corners (`rounded-t-[2rem]`), so at the top of a page the curve is the edge and the bar has no border. `panel` is a warm tint below `card` in light (oklch 0.965 0.006 78), so the bar and the cards stand out from it, and it equals `background` in dark. Once the page scrolls the bar shows its bottom border; a sentinel and an IntersectionObserver set the state, with no scroll listener. It uses the content container (`max-w-content`, 32 px gutters). Left: the logo. Centre: Home, Reports, Trends and Profiles, a 20 px icon over a 12 px label, each item at least 64 by 48 px. The active place has `bg-primary/10`, `text-primary`, the 15% icon fill and `aria-current="page"`, and it is the strongest teal in the bar. Right: Upload a report as a small outline button ("Upload" under `lg`), hidden on the upload page, then the profile menu. There is no side navigation. Screenshots: [docs/design/desktop-top-bar/pages](design/desktop-top-bar/pages).
- **Profile menu, from 768 px.** The trigger shows the initial of the active profile, and the name from `xl` (1280 px). Below `xl` the name is in a tooltip and in the accessible name. The menu lists every profile as one radio group (the MEDI-199 switch rules apply), then Manage profiles, Settings, Report credits with the count left, Theme (a submenu with Light, Dark and Same as system, the row shows the current choice), the account line and Sign out.
- **Page title and breadcrumb.** The page title is in the content. An inner page shows its parent crumbs above the title; from `md` the current page is left out of the crumb because the title follows it. A top place shows no crumb.
- **Phone header, under 768 px.** 48 px: the mark, the profile switcher, the theme toggle and the user menu. A border shows only after the page scrolls.
- **User menu, phone only.** The avatar opens it: the account line, Settings, the theme choice and sign out (MEDI-173). It is the way to Settings, two taps from any page.
- **Breadcrumb names.** A page names its own crumb with `useCrumbLabel(path, label)`, for example the lab name of a report. Without a label, the crumb uses the title in `nav.ts`.
- **Phone, under 768 px.** A floating tab bar with Home, Reports, Trends and Profiles, and the upload action in the middle (MEDI-173). Settings is in the user menu. The breadcrumb of an inner page moves above the page title. See [Phone tab bar](#phone-tab-bar-medi-152).
- **Keyboard.** `G` then `H`, `R`, `T`, `P` or `S` goes to a destination. `?` opens the shortcuts dialog. The `[` key left with the sidebar (MEDI-209). Shortcuts do not fire while focus is in a text field. Focus rings use `ring-ring/50` at 3 px.
- **Overlays.** Dialogs, menus and toasts follow the page theme, as before.

Screenshots on 2026-10-13, web dev server, the demo account (made-up profile "Arjun Mehta", the two sample reports in `apps/api/fixtures/golden`). Desktop is 1440 x 900.

| Shell | Light | Dark |
| - | - | - |
| Desktop, expanded | [light](design/pages/after-shell-light.jpg) | [dark](design/pages/after-shell-dark.jpg) |
| Desktop, collapsed | [light](design/pages/after-shell-light-collapsed.jpg) | [dark](design/pages/after-shell-dark-collapsed.jpg) |
| Header after scroll, report | [light](design/pages/after-shell-light-scrolled.jpg) | |
| Shortcuts dialog | | [dark](design/pages/after-shell-dark-shortcuts.jpg) |
| Phone tab bar (before MEDI-152) | [light](design/pages/after-shell-light-phone.jpg) | [dark](design/pages/after-shell-dark-phone.jpg) |

Lighthouse accessibility on 2026-10-13 (desktop, dev server, Lighthouse 12.8.2): 100 on `/`, the report page and `/trends`, in both themes, with the sidebar expanded. With the sidebar collapsed, `/` and the report page also score 100 in both themes.

### Phone tab bar (MEDI-152)

- **Shape.** The bar floats 16 px from the left, the right and the bottom, plus the safe-area insets, and is at most 448 px wide, centred (MEDI-169). It is 64 px tall and fully round. It uses `GlassSurface layer="bar"` (the bar tint and the 12 px blur), a 1 px border and `shadow-(--shadow-glass)`.
- **Ask launcher.** The launcher sits above the bar at the right edge, 92 px from the bottom plus the safe-area inset, so it never covers a tab (MEDI-169). The bar no longer keeps a free corner.
- **Items.** Each item shows its icon and a one-word label under it, 11 px, medium weight, one line (MEDI-169). The labels are `shell.tabs` in the message files: Home, Reports, Upload, Trends, Family. Settings left the bar for the user menu (MEDI-173), so Upload has two tabs on each side and sits in the exact centre of the bar. The routes and the accessible names did not change. Upload is a 48 px primary circle that rises 28 px out of its slot, with its label in line with the other labels. Its accessible name stays "Upload a report".
- **Active item.** A 16 px rounded `bg-primary/10` square holds the icon and the label, both in `text-primary`. The icon keeps the 15% fill and the heavier stroke. The dot is gone (MEDI-169).
- **Hover and press.** A `foreground/5` fill on hover (pointer devices only). The item scales to 90% while pressed, only when the system allows motion (MEDI-178). With reduced motion the item does not move and the transitions are off.
- **Hide on scroll.** The bar slides down when the page scrolls down and comes back when it scrolls up or reaches the top (`useScrollingDown`, steps under 8 px do not count). A step that comes with a new page height does not count either, because the browser makes it when rows above the view render (MEDI-178). It stays in view while focus is in it.
- **Dialogs and sheets.** The bar slides down while a dialog, a sheet or a menu locks the page scroll (`data-scroll-locked` on `body`).
- **Room under the bar.** The page content has 164 px of bottom padding plus the safe-area inset on every page, so the last row scrolls clear of the bar and the launcher (MEDI-169, MEDI-176, was `7rem`). The Ask composer sits 88 px from the bottom, above the bar.
- **Long lists on a phone.** Trends rows skip rendering off screen (`content-visibility: auto`) with a size estimate per row: 4.5rem on a phone and 3rem from `md`. Rows have no suggestion line since MEDI-203 (MEDI-178). The measured averages at 390 px are 157 px and 93 px. The old 5rem estimate fits only from `sm` (79 px) and moved the page end by 1600 px after a scroll to the bottom.

Screenshots on 2026-10-15, web dev server on the local e2e stack, the made-up dense history fixture (`db:seed-history`), 390 x 844.

| Page | Light | Dark |
| - | - | - |
| Home | [after](design/pages/after-tab-bar-home-light-390.jpg) | [after](design/pages/after-tab-bar-home-dark-390.jpg) |
| Trends | [after](design/pages/after-tab-bar-trends-light-390.jpg) | [after](design/pages/after-tab-bar-trends-dark-390.jpg) |

Measured on 2026-10-15 with `pnpm perf` on this 8 GB Mac, production build, dense history fixture:

| Gate | Result |
| - | - |
| INP on `/trends` at 390 px, 4x CPU throttle | 176 ms (136, 208, 176), budget 250 ms |
| INP on `/trends` at 1440 px, 4x CPU throttle | 144 ms (136, 200, 144), budget 250 ms |
| Lighthouse on Home, phone preset | performance 92, accessibility 100, best practices 100, SEO 63 |
| Lighthouse on Trends, phone preset | performance 99, accessibility 100, best practices 100, SEO 63 |

The INP check now also runs at 390 px, because the tab bar and its blur render only under 768 px.

Screenshots for MEDI-169 on 2026-10-15, web dev server against `mediwise-dev`, the demo account, Home with the Ask launcher on.

| Width | Light | Dark |
| - | - | - |
| 360 x 800 | [light](design/screenshots/medi-169-tab-bar-light-360.png) | [dark](design/screenshots/medi-169-tab-bar-dark-360.png) |
| 390 x 800 | [light](design/screenshots/medi-169-tab-bar-light-390.png) | [dark](design/screenshots/medi-169-tab-bar-dark-390.png) |
| 360 x 800, Hindi | [light](design/screenshots/medi-169-tab-bar-hindi-light-360.png) | |

Measured for MEDI-169: the bar is 328 px wide at 360 px and 358 px at 390 px. The widest label is "Settings", 43 px in a 52 px slot at 360 px. The launcher bottom is 10 px above the bar top.

Screenshots for MEDI-173 on 2026-10-16, web dev server against `mediwise-dev`, the demo account, Home with the Ask launcher on.

| View | Light | Dark |
| - | - | - |
| Tab bar, 360 x 800 | [light](design/screenshots/medi-173-tab-bar-light-360.png) | [dark](design/screenshots/medi-173-tab-bar-dark-360.png) |
| Tab bar, 390 x 800 | [light](design/screenshots/medi-173-tab-bar-light-390.png) | [dark](design/screenshots/medi-173-tab-bar-dark-390.png) |
| User menu with Settings, 360 x 800 | [light](design/screenshots/medi-173-avatar-menu-light-360.png) | [dark](design/screenshots/medi-173-avatar-menu-dark-360.png) |

Measured for MEDI-173: the tabs left of Upload span 125.6 px and the tabs right of it span 125.6 px at 360 px, and 137.6 px on each side at 390 px. The Upload centre is within 0.01 px of the bar centre. The e2e check allows 2 px.

Screenshots for MEDI-178 on 2026-10-16, web dev server against `mediwise-dev`, the demo account, light theme.

| View | Screenshot |
| - | - |
| Trends at the bottom, 390 x 844 | [light](design/screenshots/medi-178-trends-bottom-390.png) |
| Operator totals, 320 x 800 | [light](design/screenshots/medi-178-operator-320.png) |

Measured for MEDI-178: on Trends at 390 px the last footer link ends at 720 px, the bar starts at 762 px and the launcher at 696 px on the right. At 320 px the operator total "1,23,640" fits its 104 px tile on one line, and a ten-digit total wraps to two lines.

### Ask chat widget (MEDI-151)

- **Launcher.** A 56 px round button with the idle mascot at 48 px. It uses the bar glass, a 1 px border and `shadow-(--shadow-glass)`, as the tab bar does. On a phone it sits above the tab bar, 16 px from the right edge (MEDI-169). From `md` it is 16 px from the right and the bottom. Its accessible name is "Open the chat".
- **When it shows.** On every app page when `GET /me` has the assistant on. It does not show when the assistant is off, on `/ask` (the page has its own mascot) or offline.
- **Room for the launcher.** Phone pages have 152 px of bottom padding. Desktop pages now have 96 px (was 48 px), so the last row of a page can scroll clear of the launcher.
- **Panel.** From `md`, a 400 x 600 px glass surface (`GlassSurface layer="surface"`, 24 px radius) at the launcher corner. It grows from the bottom-right corner. Under `md`, a bottom sheet with the full height of the screen and round top corners. The scrim dims the page on a phone and is clear on desktop.
- **Keyboard and screen readers.** The panel is a modal dialog. Focus stays in the panel, Escape closes it and focus goes back to the launcher. The input gets focus when the panel opens. The thread is a `log` region named "Questions and answers". The mascot stays hidden from screen readers, and "MediWise is writing the answer." is the text status.
- **Scroll.** The page does not scroll under the panel. The thread scrolls inside the panel, and the tab bar slides down while the panel is open.
- **Mascot state.** Listening while the input has text, thinking while the question runs, talking for 2.4 s when the answer comes in, idle at other times. The panel header shows the mascot. The launcher stays idle.
- **Thread.** The same container renders the panel and `/ask`. A question is a `primary/10` bubble on the right. An answer is a solid card on the left with the citation chips under each sentence, because answers hold values. Send is the only primary button. "Use 1 credit" is now `secondary`.
- **Entry points.** The Home suggestions and "Ask a question" open the widget with the question in the input. "Open the chat in a full page" in the panel header opens `/ask` with the same thread, the open report and the typed text. The report page link still opens `/ask`.
- **Weight.** The thread code loads when the chat opens for the first time. The app shell grows by 1.8 kB gzip.

Screenshots on 2026-10-15, web dev server against `mediwise-dev`, the demo account (made-up profile "Arjun Mehta"), light theme. The question is "Which values are in the watch range?", answered on Haiku.

| State | 390 x 844 | 1440 x 900 |
| - | - | - |
| Closed | [390](design/pages/ask-widget-closed-light-390.jpg) | [1440](design/pages/ask-widget-closed-light-1440.jpg) |
| Open | [390](design/pages/ask-widget-open-light-390.jpg) | [1440](design/pages/ask-widget-open-light-1440.jpg) |
| Thinking | [390](design/pages/ask-widget-thinking-light-390.jpg) | [1440](design/pages/ask-widget-thinking-light-1440.jpg) |
| Answer | [390](design/pages/ask-widget-answer-light-390.jpg) | [1440](design/pages/ask-widget-answer-light-1440.jpg) |

## Layout widths

Every page fits the window from 390 px to 1920 px, with no sideways scroll.

- **Content area.** Fluid up to 1600 px, with 32 px gutters from `md`. Before, it stopped at 1100 px and left wide empty margins.
- **Grids.** Patterns, findings, follow-ups and studies on the report use 2 columns from `md` and 3 from `2xl` (1536 px). Unmeasured markers use 3 from `xl` (1280 px) and 4 from `2xl`. Profiles use 3 from `xl` and 4 from `2xl`.
- **Tables and charts** take the full content width.
- **Prose** stays at 72ch (`max-w-measure`).
- **Forms.** Settings stops at 1024 px (`max-w-5xl`), so a text field is not 1200 px wide.
- **768 to 1023 px.** With no sidebar (MEDI-209) the content is 704 to 959 px wide. Page headers put their actions under the title until `lg`. The compare table keeps the phone columns until `lg`. Settings puts each title above its card until `lg`.

Checked on 2026-10-13 at 390, 768, 1024, 1440 and 1920 px: Home, Reports, report, marker, Trends, trend, Compare, Upload, Profiles, Settings and Credits.

| Page | 390 px | 1440 px | 1920 px |
| - | - | - | - |
| Dashboard | [after](design/pages/after-width-dashboard-light-phone.jpg) | [after](design/pages/after-width-dashboard-light.jpg) | [after](design/pages/after-width-dashboard-light-1920.jpg) |
| Report | [after](design/pages/after-width-report-light-phone.jpg) | [after](design/pages/after-width-report-light.jpg) | [after](design/pages/after-width-report-light-1920.jpg) |

## Landing page (MEDI-41)

`apps/landing` is the public page at `https://mediwise.theyashgupta.me`. It imports its tokens from `@mediwise/design-tokens` and uses the same fonts and logo as the app. The research behind it is in [landing-research.md](design/landing-research.md).

Sections, in order (MEDI-206): navigation, hero with the facts row, how it works, the comparison table, features, the marker catalog, trust, pricing, FAQ, the last call to action and the footer. The section map is in [design/landing.md](design/landing.md).

Rules:

- **Real screens, made-up data.** Every phone on the page shows a screen from the app, captured at 390 px on the demo account. The people, labs and values are made up (MEDI-87). Never capture a real profile.
- **Numbers come from code.** Prices come from `payments.config.ts`. Counts (137 markers, 15 patterns, 80 sources, 20 files, 8 profiles) come from the engine and `@mediwise/shared` when the page builds. `src/lib/facts.test.ts` fails when a number on the page and its source differ.
- **Words.** "Built to follow the DPDP Act 2023", never "compliant". No free first read, because a new account has 0 credits. No user counts and no testimonials until real ones exist.
- **One serif.** Instrument Serif is used for the hero headline only. Section titles use Inter.
- **Navigation bar.** 56 px tall from `md`, 52 px on a phone. Every item is 14 px text. The logo mark is 24 px. "Read my report" is 32 px tall with 12 px side padding. "Sign in" is a text link 16 px to its left. The bar is sticky. Its glass background and bottom border show only after the page scrolls, as in the app header.
- **Section spacing.** A section has 48 px padding at the top and bottom on a phone, and 80 px from `md`. The marker catalog band has 48 px and 64 px. A section is only as tall as its content. Each report story step has 48 px padding from `lg`, not a viewport height. A full-page capture at 1200 px has no blank stretch taller than 120 px.
- **The rupee sign.** A local font face covers only U+20B9. Without it, the sign alone downloads about 100 kB of latin-ext font files.

Motion:

- Every animation moves `transform` or `opacity` only. JavaScript sets data attributes, and CSS does the motion.
- The hero has no motion (MEDI-206). On a phone the first screen holds text only, so the LCP element is text on `/` and `/hi` (`apps/e2e/perf/landing-lcp.spec.ts`).
- The navigation backdrop uses a CSS scroll-driven animation (`animation-timeline`) behind `@supports`. Where a browser does not support it, the backdrop stays on.
- **Content shows before motion.** A section fade fills forwards only, so an element below the screen keeps full opacity until its range starts. No JavaScript hides content. A full-page capture and a browser without JavaScript show every section.
- **Pause motion** (under the story phone) sets `data-motion="paused"` on the root and keeps the choice in `localStorage`. It stops every animation. The OS reduced-motion setting does the same.

Libraries:

- Magic UI and Launch UI are MIT (licences checked on GitHub on 2026-10-13). We used their patterns (marquee, number ticker, device frame, stats, FAQ) but copied no code. Their versions need `motion`, hard-coded greys or `tailwind-merge`, and the page could not afford them.
- The FAQ uses native `<details>` (MEDI-206). The landing has no `radix-ui` dependency.
- No Aceternity, no GSAP, no Lenis, no video.

Performance on 2026-10-13 (production build served with compression by `npx serve`, Lighthouse 12.8.2, mobile, devtools throttling: slow 4G and 4x CPU, 3 runs per theme):

| | Light | Dark |
| - | - | - |
| Performance (median, range) | 90 (81 to 99) | 91 (70 to 99) |
| Accessibility, best practices, SEO | 100, 100, 100 in every run | 100, 100, 100 in every run |
| LCP (median, range) | 2.1 s (2.1 to 2.2 s) | 2.1 s (2.0 to 2.8 s) |
| CLS | 0.001 | 0.001 |

The low runs had 700 ms to 2.2 s of blocking time while other sessions loaded the machine (load average 5). The quiet runs scored 99. First-load JavaScript is 145 kB gzipped, of which Next.js and React are 134 kB. The CSS is inlined in the HTML (`experimental.inlineCss`), which took the light LCP from 2.6 to 2.9 s down to 2.1 s.

Screenshots, full page with motion paused (MEDI-41):

| Width | Light | Dark |
| - | - | - |
| 1440 px | [light](design/pages/landing-light.jpg) | [dark](design/pages/landing-dark.jpg) |
| 390 px | [light](design/pages/landing-light-phone.jpg) | [dark](design/pages/landing-dark-phone.jpg) |

Screenshots before and after MEDI-56, full page with motion on, production build. The before shots show the blank sections and the 64 px bar with 40 px buttons.

| Width | Light | Dark |
| - | - | - |
| 390 px | [before](design/pages/landing-light-390-before.jpg), [after](design/pages/landing-light-390-after.jpg) | [before](design/pages/landing-dark-390-before.jpg), [after](design/pages/landing-dark-390-after.jpg) |
| 768 px | [before](design/pages/landing-light-768-before.jpg), [after](design/pages/landing-light-768-after.jpg) | [before](design/pages/landing-dark-768-before.jpg), [after](design/pages/landing-dark-768-after.jpg) |
| 1280 px | [before](design/pages/landing-light-1280-before.jpg), [after](design/pages/landing-light-1280-after.jpg) | [before](design/pages/landing-dark-1280-before.jpg), [after](design/pages/landing-dark-1280-after.jpg) |
| 1920 px | [before](design/pages/landing-light-1920-before.jpg), [after](design/pages/landing-light-1920-after.jpg) | [before](design/pages/landing-dark-1920-before.jpg), [after](design/pages/landing-dark-1920-after.jpg) |

Lighthouse after MEDI-56 (Lighthouse 12.8.2, mobile, 3 runs per theme, before and after builds on the same server):

| | Before | After |
| - | - | - |
| Performance (median, light and dark) | 73, 73 | 73, 73 |
| Accessibility | 100 in every run | 100 in every run |
| CLS | 0.001 or less | 0.001 or less |

That server sends files without compression, so LCP is 6.2 s in both builds. Compare these runs with each other, not with the MEDI-41 table. First-load JavaScript is 145 kB gzipped before and after, without the `nomodule` polyfill.

### Screens refresh (MEDI-87)

Every phone screen was captured again after design v2, the new navigation, report titles, episodes, the Settled block and Hindi. The landing code kept every file name and added three screens: `settled`, `episode` and `hindi`.

- **Data.** The demo account `arjun.demo@example.com` on `mediwise-dev`. Arjun Mehta has the two sample reports in `apps/api/fixtures/golden`. A made-up partner profile, Meera Mehta, has the five reports in `apps/api/fixtures/episode`, read through the normal upload. They model a workup: a 34 mm ovarian cyst on 10 Feb 2025, a 6 mm thyroid nodule on 24 Feb 2025, and a repeat pelvis ultrasound on 17 Mar 2025 that settles the cyst. The five reports form the episode "Hormone tests".
- **Sign-in.** A script makes a magic-link token with the service role key and trades it for a session. It writes the session to a local file and prints no key and no token.
- **Capture.** Playwright, 390 x 844 at 2x, one viewport scrolled to the section, resized to 600 x 1299 WebP at quality 80. The hero screen uses quality 74, so it is smaller than the old one (34.6 kB and 33.7 kB against 36.7 kB and 35.2 kB). Hindi screens set the account language in the session.
- **Demo GIF.** A Chrome DevTools screencast saves a PNG only when the screen changes. The read wait is cut, the rest plays at 1.25x, 10 frames a second, 960 px wide, 96 colours, no dither. The result is 20 seconds and 842 kB. The VP8 video that Playwright records made a 2.7 to 4.6 MB GIF.
- **OCR.** Tesseract on all 200 GIF frames, the 22 landing screens and the four page captures finds only made-up names: Arjun Mehta, Meera Mehta, Dr. A. Sample and the Made-up labs. No email shows.

Lighthouse before and after (production build served with compression by `serve`, Lighthouse 12.8.2, mobile, simulated throttling). Another session loaded the machine, so the two builds ran in turns in each round. The after build has the final hero image.

| | Light, before | Light, after | Dark, before | Dark, after |
| - | - | - | - | - |
| Runs | 7 | 7 | 3 | 3 |
| Performance (median, range) | 92 (92 to 96) | 92 (84 to 96) | 92 (76 to 96) | 96 (92 to 96) |
| LCP (median) | 3.26 s | 3.27 s | 3.22 s | 2.69 s |
| Accessibility, best practices, SEO | 100, 100, 100 in every run | 100, 100, 100 in every run | 100, 100, 100 in every run | 100, 100, 100 in every run |
| CLS | 0.001 | 0.001 | 0.001 | 0.001 |

LCP is the hero image in both builds. It takes one of two values, about 2.7 s or 3.3 s, in both builds. First-load JavaScript is 145,233 bytes gzipped before and after, without the `nomodule` polyfill. The new section is server-rendered and adds no JavaScript.

Screenshots, full page with reduced motion (MEDI-87):

| Width | Light | Dark |
| - | - | - |
| 1440 px | [after](design/pages/landing-light-1440-medi87.jpg) | [after](design/pages/landing-dark-1440-medi87.jpg) |
| 390 px | [after](design/pages/landing-light-390-medi87.jpg) | [after](design/pages/landing-dark-390-medi87.jpg) |

## Auth pages (MEDI-46)

The sign in, create account and password reset pages show the brand first, then one card.

- **Logo.** `AuthLayout` shows `<LogoLink size="large" />`, centred above the card. The mark is 48 px from `md` and 32 px on a phone. The wordmark is `text-3xl` from `md` and `text-xl` on a phone, so it keeps the 24 px to 15 px ratio of the default logo. The gap between the mark and the wordmark is a third of the mark height. The mark is the teal version in both themes.
- **Space to the card.** 24 px on a phone, 32 px from `md` (`gap-6`, `md:gap-8`).
- **Card.** `max-w-auth` (420 px). The title is `font-display text-display`, the same size as the `PageHeader` title. One line of help text follows at `gap-2`. Then the Google button, the "or use your email" divider and the form, `gap-6` apart.
- **Footer.** The disclaimer and the policy links use the card width.

Screenshots on 2026-10-13, web dev server, signed out. Full page at 390 px and 1440 px. At 390 px no auth page scrolls sideways.

| Page | Light, 390 px | Light, 1440 px | Dark, 390 px | Dark, 1440 px |
| - | - | - | - | - |
| Sign in | [before](design/pages/auth-login-light-390-before.jpg), [after](design/pages/auth-login-light-390-after.jpg) | [before](design/pages/auth-login-light-1440-before.jpg), [after](design/pages/auth-login-light-1440-after.jpg) | [before](design/pages/auth-login-dark-390-before.jpg), [after](design/pages/auth-login-dark-390-after.jpg) | [before](design/pages/auth-login-dark-1440-before.jpg), [after](design/pages/auth-login-dark-1440-after.jpg) |
| Create account | [before](design/pages/auth-signup-light-390-before.jpg), [after](design/pages/auth-signup-light-390-after.jpg) | [before](design/pages/auth-signup-light-1440-before.jpg), [after](design/pages/auth-signup-light-1440-after.jpg) | [before](design/pages/auth-signup-dark-390-before.jpg), [after](design/pages/auth-signup-dark-390-after.jpg) | [before](design/pages/auth-signup-dark-1440-before.jpg), [after](design/pages/auth-signup-dark-1440-after.jpg) |
| Forgot password | [before](design/pages/auth-forgot-password-light-390-before.jpg), [after](design/pages/auth-forgot-password-light-390-after.jpg) | [before](design/pages/auth-forgot-password-light-1440-before.jpg), [after](design/pages/auth-forgot-password-light-1440-after.jpg) | [before](design/pages/auth-forgot-password-dark-390-before.jpg), [after](design/pages/auth-forgot-password-dark-390-after.jpg) | [before](design/pages/auth-forgot-password-dark-1440-before.jpg), [after](design/pages/auth-forgot-password-dark-1440-after.jpg) |

Lighthouse accessibility on 2026-10-13 (desktop, dev server, Lighthouse 12.8.2): 100 on `/login` in light and in dark.

## Design v2: tokens and glass

MEDI-47, 2026-10-13. The research, the seven products and the derivation of each value are in [research-design-v2.md](design/research-design-v2.md).

Verdict: MediWise uses **frosted glass on the frame, solid surfaces on the results**. Glass goes on the navigation layer and on frames that hold no result. A number, a score, a status, a chart or a list of results stays on a solid surface. Glass is at least 88% opaque, so the page reads as calm paper with a lit, layered frame, not as a see-through dashboard.

### One token source

`packages/design-tokens` holds every token as DTCG JSON (`$type`, `$value`, colours as `oklch` objects): colour, spacing, radius, type scale, shadow, blur and motion, light and dark.

| Output | File | Used by |
| - | - | - |
| CSS custom properties | `build/tokens.css` | `apps/web`, through `@import "@mediwise/design-tokens/tokens.css"` in `globals.css` |
| TypeScript | `build/tokens.ts` (`import { tokens } from "@mediwise/design-tokens"`) | The Expo app later. Colours are hex or `rgba()`, sizes are px numbers, durations are ms numbers, and each theme is its own object, because React Native reads neither `oklch()` nor `light-dark()`. |

- **Change a token:** edit `tokens/*.json`, then run `pnpm --filter @mediwise/design-tokens build` and commit `build/`. A test fails when `build/` does not match the JSON. `pnpm build` also runs it before the web build.
- **Names did not change.** Every variable shadcn and `globals.css` used before (`--background`, `--primary`, `--radius`, `--shadow-overlay`, `--text-*`, `--font-*`) has the same name and value, so every component works as before.
- **Status colours did not change.** A test fails when a status colour or its soft fill gets an alpha.
- **Style Dictionary 5.5.5** is a dev dependency of the token package only. It reads the JSON and resolves references. Two small formats in `src/formats.ts` write the CSS and the TypeScript. `apps/web` has no new runtime dependency.
- The landing page (`apps/landing`) still keeps its own copy of the type scale. Moving it to the package is a follow-up.

New tokens:

| Token | Light | Dark | Use |
| - | - | - | - |
| `glass-tint-surface` | `card` at 92% | `card` at 88% | `GlassCard`, glass `PageHeader` |
| `glass-tint-bar` | `background` at 92% | `background` at 88% | Phone header, phone tab bar |
| `glass-tint-overlay` | `popover` at 92% | `popover` at 90% | `GlassDialogContent` |
| `ambient-1`, `ambient-2` | soft teal, warm stone | dark teal, dark stone | The wash behind the shell and the auth pages |
| `blur-glass-bar`, `blur-glass-surface` | 12 px, 16 px | same | With `saturate(140%)` |
| `shadow-glass` | lit top edge, soft shadow | same, darker | Glass panels |
| `duration-fast`, `-base`, `-slow` | 150, 200, 300 ms | same | Hover fills, panels, sheets |
| `ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | same | Every transition |

### Glass mechanics

- **Solid by default.** `--glass-surface`, `--glass-bar` and `--glass-overlay` resolve to the solid card, background and popover. They turn translucent, with blur, only inside `@supports (backdrop-filter: blur(1px))`.
- **Fallbacks.** Solid when the browser has no `backdrop-filter` (Safari 17 and older), when `prefers-reduced-transparency: reduce` is on, when `index.html` marks the device slow (`navigator.deviceMemory` under 4 GB sets `data-glass="off"` on the root), and in print.
- **Contrast rule.** Text on glass must pass 4.5:1 with the tint composited over pure black (light theme) or pure white (dark theme), whatever is behind it. `src/color.test.ts` checks foreground, muted-foreground and primary on every tint.
- **No colour wash (MEDI-203).** The page background is plain paper. The two radial washes behind the shell and the auth pages are gone. The `ambient-1` and `ambient-2` tokens stay, because the mascot uses `ambient-1`.
- **No glass on glass.** A control on glass uses `GlassButton` (a transparent outline button with a hover fill), not a second glass layer. Dialogs have no blur of their own, because the shadcn scrim already blurs the page.
- **At most two blurred layers in one view:** the phone header after scroll and one panel. The desktop top bar has no blur.
- **Motion.** The glass never animates. The header fill fades in 150 ms when the page scrolls. `motion-reduce` turns transitions off.

### Components

They live in `apps/web/src/common/components/surface/`, not in a `packages/ui` package. The structure rules put reusable non-shadcn components in `common/components`, and the Expo app cannot reuse DOM components, so a package would share nothing that the tokens do not already share.

| Component | Built on | Use |
| - | - | - |
| `GlassSurface` | a `div`, or any element with `asChild` | `layer="bar"`, `"surface"` or `"overlay"`. The phone tab bar uses `layer="bar"`. |
| Desktop top bar | `AppTopBar` | `bg-card` and a bottom border, no blur (MEDI-209, MEDI-204). The sidebar is gone. |
| `GlassCard` | shadcn `Card` | A frame with no result in it: the sign-in card. |
| Glass top bar | `AppHeader` | Clear over the wash at the top. It takes the bar glass and its border after the page scrolls. |
| `GlassDialogContent` | shadcn `DialogContent` | The keyboard shortcuts dialog. |
| `GlassButton` | shadcn `Button`, `outline` | Actions on a glass surface: Ask about this report on the report header. `IconAction` uses it for the icon group. |
| `GlassBadge` | shadcn `Badge`, `outline` | Labels on glass that are not a result. A status always uses `StatusBadge`. |
| `StatTile` | `dt` and `dd` in a `dl` | One number with a label, an optional unit and an optional status mark. Always solid. The dashboard shows the marker counts by status with it. |
| `PageHeader glass` | `GlassSurface` | The report page header. |

`/design` (dev builds only) shows every component in both themes, over a backdrop with content under the glass. "Show the solid fallback" turns glass off for the page, the same way a slow device does.

| Do | Do not |
| - | - |
| `GlassSurface` on a bar, a frame or a dialog | Glass on a card that shows a score, a value, a status or a chart |
| `StatTile` for a count or a value | A translucent status fill, or `bg-optimal/50` |
| `GlassButton` on glass | `GlassCard` inside a `GlassCard` |
| `text-muted-foreground` on glass | A new tint opacity without the contrast test |

### Proof on three screens

Screenshots use the demo account (made-up profile "Arjun Mehta", the two sample reports in `apps/api/fixtures/golden`). Dashboard is a full page, the report and sign in are the first screen. The before shots of the dashboard and the report showed real data, so they are gone.

| Page | Light, 390 px | Light, 1440 px | Dark, 390 px | Dark, 1440 px |
| - | - | - | - | - |
| Dashboard | [after](design/pages/after-v2-dashboard-light-phone.jpg) | [after](design/pages/after-v2-dashboard-light.jpg) | [after](design/pages/after-v2-dashboard-dark-phone.jpg) | [after](design/pages/after-v2-dashboard-dark.jpg) |
| Report header | [after](design/pages/after-v2-report-light-phone.jpg) | [after](design/pages/after-v2-report-light.jpg) | [after](design/pages/after-v2-report-dark-phone.jpg) | [after](design/pages/after-v2-report-dark.jpg) |
| Sign in | [before](design/pages/before-v2-login-light-phone.jpg), [after](design/pages/after-v2-login-light-phone.jpg) | [before](design/pages/before-v2-login-light.jpg), [after](design/pages/after-v2-login-light.jpg) | [before](design/pages/before-v2-login-dark-phone.jpg), [after](design/pages/after-v2-login-dark-phone.jpg) | [before](design/pages/before-v2-login-dark.jpg), [after](design/pages/after-v2-login-dark.jpg) |
| `/design` | | [after](design/pages/after-v2-design-light.jpg) | | [after](design/pages/after-v2-design-dark.jpg) |

At 390 px and 1440 px no page scrolls sideways.

### Measured gates (2026-10-13)

| Gate | Target | Result |
| - | - | - |
| Text on glass | 4.5:1 or better, both themes | Lowest is muted-foreground: 4.82:1 on the bar tint in light, 4.73:1 on the surface tint in dark. Foreground is 9.84:1 or better. `src/color.test.ts` checks every pair. |
| Lighthouse accessibility | 100 on the dashboard, the report page and sign in | 100 on all three, in light and in dark (desktop preset, dev server, Lighthouse 12.8.2). |
| INP, dashboard, 4x CPU throttle | Not worse than before | Light: median 88 ms against 92 ms before (18 runs each). Dark: median 80 ms against 80 ms before (15 runs each). |

How INP was measured: a production build (`vite preview`) at 1440 x 900, Chrome with a 4x CPU throttle. Each run does the same 9 interactions: collapse and expand the sidebar, open and close the profile menu, open and close the user menu, scroll, open and close the shortcuts dialog. INP is the longest interaction of the run (Event Timing). Other work ran on the same 8 GB Mac, so the old and the new build ran in turns, one run each per round, under the same load.

Two changes came from the measurement:

- **Dialogs have no blur of their own.** With a 24 px dialog blur, opening and closing the shortcuts dialog took 120 to 136 ms against about 80 ms before.
- **The sidebar has the glass tint but no blur.** With the blur, dark was 92 ms against 80 ms before (18 runs each). Only the fixed wash sits behind the sidebar, so the blur did not change how it looks. It cost a full-height filter on every frame of the collapse animation and under the dialog scrim.

## Performance budgets (MEDI-88)

CI runs Lighthouse and an INP check on every push, in the `perf` job. How to read a failure and how to change a budget is in [testing.md](testing.md#performance-budgets). The bundle size check is in [testing.md](testing.md#bundle-size).

The ticket targets were performance 85, accessibility 100, best practices 95 and SEO 95 on the app, and performance 95 on the landing. Today's numbers are lower on every page.

- **Performance budget:** 10 points under the lowest CI median of two runs. Lighthouse performance on the GitHub runners moves by about 7 points between runs of the same build, so 5 under one median failed the second run (trends 65 against 67).
- **Accessibility, best practices, SEO:** these did not move between runs. Accessibility stays at 100, best practices is the target of 95, and SEO is 5 under 63 on the app and the target of 95 on the landing.

| Page | Performance | Accessibility | Best practices | SEO |
| - | - | - | - | - |
| Home | 76 | 100 | 95 | 58 |
| Report | 78 | 100 | 95 | 58 |
| Trends | 77 | 100 | 95 | 58 |
| Landing | 75 | 100 | 95 | 95 |

MEDI-92 raised the app performance budgets from 58, 51 and 55. The numbers are in [Report page performance](#report-page-performance-medi-92).

The two CI runs of 2026-10-13, GitHub `ubuntu-latest`. Each cell is the median of 3 Lighthouse runs, with the runs in brackets. Accessibility, best practices and SEO were the same in both runs: 100, 100, 63 on the app and 100, 100, 100 on the landing.

| Page | Run 1, `b002947` (index 2378, 4.76x) | Run 2, `ee61446` (index 2636, 5.27x) | Lowest median |
| - | - | - | - |
| Home | 68 (70, 68, 68) | 68 (73, 68, 68) | 68 |
| Report | 61 (61, 60, 63) | 62 (63, 62, 60) | 61 |
| Trends | 72 (72, 73, 67) | 65 (65, 65, 67) | 65 |
| Landing | 85 (85, 85, 85) | 85 (88, 85, 85) | 85 |
| INP on `/trends`, 4x throttle | 192 ms (208, 192, 192) | 176 ms (184, 176, 168) | |

INP: the ticket limit is 200 ms. The test fails at 250 ms, because run 1 had one page load at 208 ms, so 200 ms would fail on noise.

The bundle sizes in both runs matched `scripts/bundle-size.json` within 0.1%: web first load 473.0 kB, landing first load 145.2 kB.

Job times in run 1: `perf` 5 min 34 s, `e2e` 4 min 4 s, `check` 2 min 35 s. Run 2: `perf` 5 min 32 s, `e2e` 3 min 53 s, `check` 3 min 13 s.

The same build on this 8 GB Mac on 2026-10-13, with another session loading it (load average 5 to 29): Home 56 to 67, report 44 to 61, trends 61 to 70, landing 92 in each pass. These numbers did not set the budgets.

The `perf` job took 5 min 34 s, the `e2e` job 4 min 4 s and the `check` job 2 min 35 s.

- **The CPU slowdown is calibrated.** Lighthouse simulates CPU time as the real CPU time times the slowdown, so with a fixed 4x the same build scored 34 on Home in a busy pass and 68 in a quiet one. The test measures the machine with the Lighthouse benchmark (best of 3) and uses 4x at an index of 2000, scaled in proportion. This Mac measured 2500 to 2900 (5.0x to 5.9x), the CI runners 2378 and 2636.
- **SEO 63 on the app is a baseline for a signed-in app, not a target.** `robots.txt` closes the signed-in pages to crawlers, so the `is-crawlable` audit fails. Do not open them to raise the score.
- **Why the app scores low.** Home loads 473 kB of gzipped JavaScript and CSS before the first render, with the `trends` chunk (141 kB, it holds Recharts) in the first load. FCP is about 3.9 s and LCP about 4.2 s on simulated slow 4G. Splitting Recharts out of the first load is the next step, and the budgets go up with it.
- **Change a budget from CI numbers only.** The CI runner is not loaded by other sessions. Set a performance budget 10 under the lowest CI median of at least two runs, and update these tables.

## Report page performance (MEDI-92)

Target: Lighthouse performance 75 or more on a phone for the report page, Home and trends, in all three CI runs.

### Before

CI run [38462186996](https://github.com/theyashgupta/mediwise/actions/runs/38462186996) on `main` at `1215491` (benchmark index 2588, 5.18x). Each cell is the median of 3 runs, with the runs in brackets.

| Page | Performance | FCP | LCP | TBT | CLS |
| - | - | - | - | - | - |
| Home | 78 (75, 78, 88) | 0.7 s | 1.2 s | 470 to 614 ms | 0.201, 0.201, 0 |
| Report | 74 (79, 73, 74) | 0.7 s | 2.1 s | 784 to 873 ms | 0, 0.154, 0.154 |
| Trends | 79 (82, 79, 79) | 0.7 s | 1.2 to 1.7 s | 469 to 581 ms | 0.154 in each run |

Lighthouse opens its tab in the signed-in browser with `disableStorageReset`, so each JavaScript file comes from the HTTP cache (0 kB transferred). The network is not the bottleneck. The score is lost on CLS, TBT and the LCP render delay.

### Top five causes

| # | Cause | Evidence | Estimated saving |
| - | - | - | - |
| 1 | The shell footer moves when the page content arrives. | The footer sits 64 px under the loading state, inside the first screen. Layout shift 0.154 (report, trends) and 0.201 (Home). On the report the web fonts that load after first paint add to the same shift. | CLS to 0. Home run 3 had CLS 0 and scored 88 against 75 and 78. About 6 to 12 points. |
| 2 | Each module and Recharts load before the first render. | The route files import their search validators from module barrels (`@/modules/reports`). The route tree is in the entry, and the web package has no `sideEffects` field, so the bundler keeps each barrel export: the 87-byte route chunks are empty, and `chart` (98 kB) and `trends` (47 kB, the containers of reports, episodes, trends and profiles) are in the first load. First load is 480 kB gzip. The entry chunk runs 1,079 ms of script on the report. | First load 480 kB to 272 kB, the report page 330 kB with no Recharts. Most of the TBT of 780 to 870 ms. |
| 3 | The LCP element waits for the data and a large render. | LCP is the verdict heading at 2.1 s: TTFB 459 ms, render delay 1,651 ms. The report request starts at 311 ms and ends at 346 ms; the rest is script and render. | Comes with causes 2 and 5. |
| 4 | The API sends JSON with no compression. | `uses-text-compression`: 28 kB for the report, 5 kB for the report list. | 32 KiB, 300 ms by the Lighthouse estimate. |
| 5 | The report page renders 2,287 elements. | `dom-size`: 2,287 elements. Style and layout 506 ms, rendering 113 ms. | Part of the render delay of cause 3. |

Other audits did not cost points: render-blocking CSS is 160 ms (our CSS) and 0 ms (the Google Fonts CSS), and `unused-javascript` and `unused-css-rules` found nothing over the threshold.

### Changes

| Cause | Change |
| - | - |
| 1 | The page area under the header is at least one screen high (`min-h-svh`), so the footer starts under the first screen. Home also showed two shifts of its own: the install banner (Chrome fires `beforeinstallprompt` at any time) and the family list (its own request) came in above or beside the loading state. Both now show when the dashboard request is done. |
| 2 | `apps/web/package.json` has `"sideEffects": ["**/*.css"]`. The bundler then drops each barrel export that a route file does not use, and each route loads its own code. First load is 272 kB (was 481 kB). Recharts loads only on the pages that draw a chart. |
| 3, 5 | The report renders the header and the summary first. The sections under the summary render after the first paint (`AfterFirstPaint`, `useDeferredValue` with an initial value), so React splits that work into short tasks. The LCP element is in the summary. |
| 4 | The API compresses responses (`hono/compress`, gzip) and allows a browser to keep a CORS preflight for 10 minutes (`maxAge: 600`). |

Not done, because the measurement did not show a need: a second request for the study text and the translations (the report request takes 35 ms), lazy dialogs, preconnect (each script comes from the cache), font changes (the web fonts did not shift the page after change 1), image sizes and unused CSS (both audits pass).

### After

The two CI runs after the changes. Each cell is the median of 3 runs, with the runs in brackets.

| Page | Before | Run 2, `bc74f27` (index 2650, 5.30x) | Run 3, `de63a49` (index 2651, 5.30x) | Lowest median | Budget |
| - | - | - | - | - | - |
| Home | 78 (75, 78, 88) | 86 (86, 87, 85) | 89 (80, 90, 89) | 86 | 76 |
| Report | 74 (79, 73, 74) | 90 (90, 89, 92) | 88 (90, 88, 87) | 88 | 78 |
| Trends | 79 (82, 79, 79) | 87 (87, 91, 87) | 92 (91, 92, 92) | 87 | 77 |
| Landing | 88 (88, 89, 85) | 85 (89, 84, 85) | 85 (85, 85, 85) | 85 | 75 |

Report page metrics, before and after (run 3): LCP 2.1 s to 1.4 s, TBT 784 to 873 ms to 418 to 495 ms, CLS 0.154 to 0.001. INP on `/trends` stays at 192 ms. Accessibility stays at 100 on each page.

The MEDI-88 runs of 2026-10-13 scored the report 60 to 63 on an earlier build, and the "before" run above scored 74. The CI runners differ from day to day, so compare runs of one day only.

## Taste pass (MEDI-203)

Yash approved the direction on 2026-12-01. The audit, the direction, the six mockups and the choices are in [design/taste-pass](design/taste-pass/index.html).

- **One job per screen.** Home answers "what needs me now", the report "how did this report go", the marker "where does this value sit and where is it going".
- **Lists start short.** `CappedList` in `common/components/capped-list.tsx` shows the first rows and a "Show all <count>" button that reveals the rest in place and moves focus to the first new row. Home attention: 3 rows, 5 from `lg`. Trends: 3 watch rows and 10 trend rows. Report findings: 2.
- **One status signal per row.** The `StatusBadge` or a status dot. Direction is quiet text ("Worsening, +27 since 9 Mar 2024"). No coloured side bars, no second pill.
- **The disclaimer shows once**, in the footer. Page bodies do not repeat it. Legal pages keep their text word for word.
- **Titles name the place.** Home is "Home". No greeting.
- **Home.** The latest report summary with the ring and one line of counts leads. See a doctor, Patterns across reports, Habits, Questions for your doctor and Due for retest share one Next steps card with tabs. Family, Recent reports and More sit in one row from `lg`.
- **Report.** The verdict leads with a small ring on the right. The sections are one list of collapsed rows with counts. Rename is in the more menu.
- **Trends filters.** On a phone one Filter button opens a bottom sheet. From `md` the body systems are one chip row and "Sort and filter" opens the rest. The button shows the active filter count.
- **Signature.** A 2 px teal tick marks where a value sits: on the marker range bar, under the current point of the value chart, and on the last point of a sparkline. Nowhere else.
- **Motion.** The idle mascot is still. Listening, thinking and talking keep their motion.
