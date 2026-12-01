# MEDI-203 audit: every route of the web app

Phase 1 of the taste pass. Method: the unslop sign list (`references/signs.md` of unslop by Damir Sokolovsky, @heydamir, CC BY 4.0) plus density, on the before sweep of 2026-12-01: 25 routes at 390 and 1280 px, light and dark, in [pages/](pages/) as `before-<route>-<theme>-<width>.jpg`. The web dev server ran against `mediwise-dev` with the demo account (made-up profile Arjun Mehta). Paths are relative to `apps/web/src` unless they start with `apps/` or `packages/`.

Density verdict:

- **good:** a first-time user sees the one job of the screen in the first viewport, and nothing repeats.
- **dense:** content repeats, or the screen has more than about 5 sections.
- **too dense:** the first viewport is mostly secondary content, or the page is longer than about 4 phone screens (844 px each) of mostly lists, or a list shows more than 10 rows by default.

"Remove" is only for repeated or decorative content. Everything else is "Merge" or "Move behind a tap". No feature is removed and nothing is invented.

## Rules added after the review of both audit halves

- **Legal text stays word for word.** The privacy policy, terms, refund policy and contact pages change layout only (a contents list, collapsed regional sections). This card does not edit legal wording or remove a legal sentence, also where it repeats the footer.
- **Capture gaps.** Episode: the demo profile Arjun Mehta has no episode link on `/profiles`, so the sweep found none. Share: needs a share token, the sweep never makes one. Admin: the demo account is not an operator, so the capture shows the not-found card. Reset password: no reset token, so the capture shows the invalid-link card. Ask: the assistant is off for the demo account, so the capture shows the unavailable state and no launcher. These are audited from source and marked so.
- **Trends was re-captured.** The trend list uses `content-visibility: auto`, so the first full-page capture left the rows blank. The sweep now forces every row to paint before the screenshot (`apps/e2e/sweep/pages.spec.ts`), and the four Trends shots were taken again.
- **Open choices win over this list.** A line here that matches a choice in [direction.md](direction.md) (C1 the wash, C2 the Home list, C3 the Home title, C4 the report top, C5 the dark background, C6 the Trends filters) is applied only as Yash answers it.
- **One sign on every route:** the `ambient` colour wash behind the top of the page (`layouts/app-shell.tsx:104`, `layouts/auth-layout.tsx`). It is choice C1 in [direction.md](direction.md).

## Summary

| Route | Verdict | Page height |
| - | - | - |
| [home](#home) | too dense | 5804 px at 390, 3751 px at 1280 |
| [reports](#reports) | dense | 1277 px at 390, 1133 px at 1280 |
| [upload](#upload) | dense | 1317 px at 390, 1133 px at 1280 |
| [trends](#trends) | too dense | 16285 px at 390, 8003 px at 1280 |
| [trend](#trend) | dense | 1421 px at 390, 1133 px at 1280 |
| [compare](#compare) | too dense | 10627 px at 390, 7617 px at 1280 |
| [ask](#ask) | good | 1317 px at 390, 1133 px at 1280 |
| [year-review](#year-review) | dense | 2222 px at 390, 1461 px at 1280 |
| [credits](#credits) | good | 1491 px at 390, 1133 px at 1280 |
| [profiles](#profiles) | good | 1277 px at 390, 1133 px at 1280 |
| [shell](#shell) | dense | n/a |
| [report](#report) | too dense | 4201 px at 390, 2794 px at 1280 |
| [export](#export) | too dense | 8062 px at 390, 6590 px at 1280 |
| [marker](#marker) | dense | 2847 px at 390, 2243 px at 1280 |
| [settings](#settings) | dense | 3444 px at 390, 2656 px at 1280 |
| [admin](#admin) | too dense (from source) | 1277 px at 390, 1133 px at 1280 |
| [design](#design) | good (dev-only gallery) | 8721 px at 390, 4295 px at 1280 |
| [kitchen-sink](#kitchen-sink) | good (dev-only gallery) | 12926 px at 390, 6328 px at 1280 |
| [login](#login) | good | 873 px at 390, 873 px at 1280 |
| [signup](#signup) | good | 910 px at 390, 890 px at 1280 |
| [forgot-password](#forgot-password) | good | 844 px at 390, 800 px at 1280 |
| [reset-password](#reset-password) | good | 844 px at 390, 800 px at 1280 |
| [privacy](#privacy) | too dense | 7803 px at 390, 5955 px at 1280 |
| [terms](#terms) | dense | 2087 px at 390, 1703 px at 1280 |
| [refunds](#refunds) | good | 1415 px at 390, 1175 px at 1280 |
| [contact](#contact) | good | 844 px at 390, 800 px at 1280 |
| [episode](#episode) | too dense (from source) | not captured |
| [share](#share) | too dense (from source) | not captured |

## App routes

### home
Path: `/`. Page height: 5804 px at 390, 3751 px at 1280.
Signs:
- Greeting headline "Good evening, Arjun" with a weekday line under it (modules/dashboard/components/dashboard-greeting.tsx:16, config/messages/en/dashboard.ts:13-17)
- Colour wash behind the top of the page (layouts/app-shell.tsx:104, styles/globals.css:249-258)
- Status shown three times in each attention row: a coloured side bar, a "Worsening" pill and a "Risk"/"Watch" pill (modules/dashboard/components/attention-list.tsx:45-51, 59-68, 81)
- "Worsening" pill uses the same red as the "Risk" pill, so two equal pills sit in one row (modules/trends/config/trends.ts:18)
- Needs attention shows 14 rows with no cap (modules/dashboard/components/attention-list.tsx:122-128)
- Same disclaimer "MediWise is for information. Ask your doctor before you act on this." repeated 3 times in the body, and the footer has one too (modules/dashboard/components/doctor-list.tsx:41, pattern-trend-list.tsx:61, habit-list.tsx:40; footer config/messages/en/common.ts:5)
- "Open trends" link repeated on 4 sections (attention-list.tsx:97, doctor-list.tsx:18, pattern-trend-list.tsx:32, habit-list.tsx:26)
- Every section has a "From ..." source line under its title, 4 times (config/messages/en/dashboard.ts:76, 81, 91, 103)
- Doctor card: side bar plus "Soon" pill, so status shows twice (modules/dashboard/components/doctor-list.tsx:21-36)
- Pattern rows carry two pills, "Risk" + "New" and "Watch" + "Worsening" (modules/dashboard/components/pattern-trend-list.tsx:43-53)
- Same marker in two number formats on one screen: Non-HDL "143 mg/dL" in the attention row and "142.7 mg/dL" in the habit chip (modules/dashboard/components/marker-chip-list.tsx:22 passes the raw value, no precision)
- Latest report card shows the date twice: in the meta line and again in the title (modules/dashboard/components/latest-report-card.tsx:76, 80)
- "→ No change" set as a mono pill for a zero change (modules/dashboard/components/latest-report-card.tsx:44-52)
- Score 89 shown 4 times: the latest card ring, the family row, and both recent report rows (latest-report-card.tsx:71, family-list.tsx:54-60, recent-reports.tsx:53-59)
- Recent reports: the first row is the same report as the Latest report card. The title truncates at 390 and the date repeats under it (modules/dashboard/components/recent-reports.tsx:41-50)
- Year in review card lists empty facts: "Score 89 → 89 · 0 markers moved" (modules/year-review/components/year-review-card.tsx:18-24)
- The main summary (score card) sits at about 70% of the page height, under 4 suggestion sections (modules/dashboard/containers/dashboard-container.tsx:127-146)
- At 1280 the section action link changes position: right-aligned on full-width sections, wrapped under the description in half-width columns (common/components/section.tsx:16)
- Needs attention on Home is the same list as Keep an eye on in Trends (attention-list.tsx vs modules/trends/components/watch-list.tsx)
- Dark: the status side bars render bright salmon and amber, so they read as neon on the dark card (screen: home dark 390, first list)
Verdict: too dense
Remove, merge or move:
- Remove: the greeting headline and weekday line (decorative; the header already names the page)
- Remove: the `ambient` wash div (decorative colour wash)
- Remove: the 3 in-section disclaimers (the footer carries the disclaimer)
- Remove: 3 of the 4 "Open trends" links, keep the one on Needs attention (same link repeated)
- Remove: the coloured side bar in attention and doctor rows (the status pill already shows status)
- Merge: the "Worsening" pill into the change text as coloured text, for example "+27 since 9 Mar 2024" in the risk colour (a second pill for one row)
- Remove: the latest report's row from Recent reports when the Latest report card shows it (repeated content)
- Move behind a tap: Needs attention rows after the first 5, under "Show 9 more", the same pattern as watch-list.tsx:19 (the list is longer than 10 rows)
- Move behind a tap: the 4 "From ..." source lines into an info popover on each title (secondary copy on every section)
- Move behind a tap: the Habits and questions cards, collapsed to their titles with the body on expand (4 long text cards push the score card down)

### reports
Path: `/reports`. Page height: 1277 px at 390, 1133 px at 1280.
Signs:
- Status repeated: the group heading says "Ready" and every row also has a "Ready" pill (modules/reports/components/report-list.tsx:24-26, 71)
- Group heading is inset 4 px (`px-1`), so it does not line up with the card edge or the page title (modules/reports/components/report-list.tsx:24)
- Row title truncates at 390 ("29 Mar 2025 · blo...") and the file name takes the second line (modules/reports/components/report-list.tsx:55-69)
- Header title "Reports" repeats the h1 "Reports" at 1280 (screen: top bar)
- Colour wash behind the top of the page (layouts/app-shell.tsx:104)
Verdict: dense
Remove, merge or move:
- Remove: the "Ready" pill on rows inside the Ready group (the group heading says it)

### upload
Path: `/reports/upload`. Page height: 1317 px at 390, 1133 px at 1280.
Signs:
- Consent card body repeats its title: "Give your consent before you upload a report" / "MediWise needs your consent before it reads a report." (config/messages/en/me.ts:24-25, modules/me/components/consent-gate.tsx:23-25)
- Phone breadcrumb "Reports > Upload a report" repeats the h1 directly under it (layouts/app-shell.tsx breadcrumb, screen: 390 top)
- Phone tab bar marks Reports as active although the Upload tab exists (screen: 390 tab bar)
- Checkbox rows have different heights: `min-h-11` on a one-line row and a two-line row, so the gaps differ (modules/me/components/consent-gate.tsx:32)
- The disabled Continue button is a pale teal fill, so it reads as a weak primary (screen: consent card)
- Colour wash behind the top of the page (layouts/app-shell.tsx:104)
Verdict: dense
Remove, merge or move:
- Remove: the consent card description when it only restates the title (keep `gateChanged`, which adds new information)

### trends
Path: `/trends`. Page height: 16285 px at 390, 8003 px at 1280 (re-captured with every row painted).
Signs:
- Every trend row carries a suggestion line that ends with "Ask your doctor before you act on this.", so the disclaimer repeats on each of about 84 rows (modules/trends/components/trend-list.tsx, screen: every row)
- A stable marker gets a steep sparkline, because each sparkline scales to its own two points (modules/trends/components/sparkline.tsx)
- All 84 or so markers render by default with no cap (modules/trends/containers/trends-container.tsx:100)
- Filter rows: 17 category chips, plus 2 sort, 3 direction and 3 status chips, so 25 chips in all (modules/trends/components/trend-controls.tsx:44-113)
- A sparkline in every row (modules/trends/components/trend-list.tsx:63-66)
- Status shown three ways in a row: a direction pill, a sparkline dot in the status colour, and change text in the direction colour (modules/trends/components/trend-list.tsx:59-61, 63-66, 78)
- Keep an eye on rows: side bar plus "Worsening" pill plus "Risk" pill, and "Worsening" uses the risk red (modules/trends/components/watch-list.tsx:37-40, 48-57, 68; modules/trends/config/trends.ts:18)
- Keep an eye on is the same list as Needs attention on Home (watch-list.tsx vs dashboard attention-list.tsx)
- Colour wash behind the top of the page (layouts/app-shell.tsx:104)
Verdict: too dense
Remove, merge or move:
- Remove: the repeated disclaimer at the end of each row suggestion (the footer has it)
- Move behind a tap: the suggestion line into the row detail (it doubles the row height)
- Move behind a tap: the 17 category chips into one "Category" select or sheet (more than 6 chips in one row)
- Move behind a tap: the Direction and Status chip groups into a "Filters" sheet, and keep Sort visible (secondary controls fill the first viewport on phones)
- Move behind a tap: trend rows after the first 10, under "Show all" (the list is longer than 10 rows and the page is 18 phone screens)
- Remove: the side bar in Keep an eye on rows (the status pill already shows status)

### trend
Path: `/trends/$markerKey` (captured: Urine albumin). Page height: 1421 px at 390, 1133 px at 1280.
Signs:
- "All trends" back button repeats the "Trends" breadcrumb link above it (modules/trends/containers/trend-container.tsx:23-33, 81)
- Change line shows the direction three times: a red arrow, red text and a red "Worsening" pill (modules/trends/containers/trend-container.tsx:85-96)
- Trailing period on the label fragment "since the report before." (config/messages/en/trends.ts:72)
- Suggestion card repeats the disclaimer "Ask your doctor before you act on this." that the footer already carries (modules/trends/containers/trend-container.tsx:106, text from the API)
- Two date formats on one screen: chart axis "9 Mar 24", table "9 Mar 2024" (common/components/value-chart.tsx vs modules/trends/components/trend-points.tsx:49)
- At 390 the values table overflows: the Status column is cut off at the right edge and dates wrap to 3 lines (modules/trends/components/trend-points.tsx:21-37, `p-4` cells)
- The status shows on the chart dots and again as a pill in the table, for the same 2 values (trend-points.tsx:64)
- Dark: the chart axis numbers (314, 150, 0) are low-contrast grey on the dark card (screen: trend dark 1280)
Verdict: dense
Remove, merge or move:
- Remove: the "All trends" button (the breadcrumb already links to Trends)
- Merge: the "Worsening" pill into the change line colour (the arrow and the text already show the direction)

### compare
Path: `/compare`. Page height: 10627 px at 390, 7617 px at 1280.
Signs:
- All 110 rows show by default; "Changed only" starts off (modules/trends/containers/compare-container.tsx:24)
- Status repeated in every row: a status pill on side A, the same pill on side B, and a "Same" verdict pill (modules/trends/components/compare-groups.tsx:40, 114, 143)
- "Same" pill on 106 rows, and the summary line already says "106 same" (compare-groups.tsx:45-58, compare-container.tsx:87)
- Mixed number formats: "0.68" next to "0.7", "+4 mg/dL" next to "+2.6 mg/dL" and "-4.03 mg/dL", "< 10.0" next to "<2.0" (modules/reports/components/marker-value.tsx, ChangeLabel, screen: Liver and Lipids groups)
- Printed text values in mixed case: "NON REACTIVE" and "Non Reactive", plus uppercase "ABSENT" and "PALE YELLOW" with an "Unknown" pill (screen: Other and Urine groups)
- At 390 the marker names break with hyphens ("Fasting glu-cose", "choles-terol") in a 40% column (modules/trends/components/compare-groups.tsx:67, 110)
- At 390 the Change column is hidden, so the one number that answers "what changed" is missing on phones (modules/trends/components/compare-groups.tsx:79, 132)
- Colour wash behind the top of the page (layouts/app-shell.tsx:104)
Verdict: too dense
Remove, merge or move:
- Move behind a tap: unchanged rows. Start with "Changed only" on and give the toggle a "Show all 110" label (the list is longer than 10 rows and the page is 12 phone screens)
- Remove: the side-B status pill when it equals side A, and let the verdict carry "Same" (one status shown three times per row)
- Move behind a tap: each category group, collapsed to its header with its count (17 groups of rows)

### ask
Path: `/ask`. Page height: 1317 px at 390, 1133 px at 1280.
Signs:
- Captured in the off state only. The page is one dashed box, "The assistant is not available now. Try again later.", with no h1 (modules/assistant/containers/ask-thread-container.tsx:103-108)
- The dashed border makes the notice look like a drop zone or an empty slot (modules/assistant/containers/ask-thread-container.tsx:105)
- The mascot loops when the assistant is on and idle: breathe and blink run without end and nothing is live (modules/mascot/components/mascot.tsx:10-11, styles/globals.css:107-108); the launcher shows it on every page (modules/assistant/components/ask-launcher.tsx:17)
- `transition-all` on the mascot parts (modules/mascot/components/mascot.tsx:6)
- Colour wash behind the top of the page (layouts/app-shell.tsx:104)
Verdict: good

### year-review
Path: `/year-review`. Page height: 2222 px at 390, 1461 px at 1280.
Signs:
- Section descriptions restate their titles: "Markers that moved" / "These markers have a different status...", "Markers still at risk" / "These markers have risk status...", "Markers measured once" / "These markers have one value..." (config/messages/en/year-review.ts:22-35)
- The intro paragraph lists the same markers as the "still at risk" list under it (modules/year-review/components/year-review-view.tsx:113 vs 158-160)
- The "Score 89 → 89" tile repeats the first intro sentence, "Your score stayed at 89" (modules/year-review/components/year-review-view.tsx:102-108, 127)
- Status repeated: a "Risk" pill on both sides of every row inside a section titled "still at risk" (modules/year-review/components/year-review-view.tsx:42, 74-76)
- An empty section shows a title, a description and an empty line, 3 lines that say "nothing moved" (modules/year-review/components/year-review-view.tsx:141-151)
- The same date "29 Mar 2025" repeats on every "measured once" row (modules/year-review/components/year-review-view.tsx:179)
- Mixed precision on one row: "11.8 ng/mL → 13 ng/mL" (screen: Vitamin D row)
- At 390, Homocysteine wraps the arrow and the second value onto a new line, so it does not match the other rows (modules/year-review/components/year-review-view.tsx:73)
- Breadcrumb parent is "Profiles", although the entry point is the Home card (screen: top bar)
- Colour wash behind the top of the page (layouts/app-shell.tsx:104)
Verdict: dense
Remove, merge or move:
- Remove: the 3 section descriptions that restate their titles
- Remove: the "Risk" pills inside the "Markers still at risk" rows (the section title already says it)
- Merge: the empty "Markers that moved" section into the stats row as a "Moved 0" tile or line (a full section for a zero)
- Merge: the shared row date into the "Markers measured once" heading when all rows share it (the same date repeats)

### credits
Path: `/credits`. Page height: 1491 px at 390, 1133 px at 1280.
Signs:
- Three equal pack cards side by side, each with a full-width primary "Buy" button, so nothing leads (modules/payments/components/pack-list.tsx:16, 27-37)
- Two nouns for one thing: the title says "Report credits" and the balance says "25 reports left" (config/messages/en/credits.ts:7, 10)
- The balance is a semibold text line, not a figure, and it has the same weight as the section titles (modules/credits/components/credits-info.tsx:15)
- Price set in mono semibold (modules/payments/components/pack-list.tsx:24)
- Breadcrumb parent is "Settings" (screen: top bar)
- Colour wash behind the top of the page (layouts/app-shell.tsx:104)
Verdict: good

### profiles
Path: `/profiles`. Page height: 1277 px at 390, 1133 px at 1280.
Signs:
- The delete icon has an extra `ml-2`, so the icon gaps differ (modules/profiles/components/profile-card.tsx:75)
- The red destructive icon stays visible on every family card (modules/profiles/components/profile-card.tsx:73-81)
- At 1280 the cards have different heights and the name truncates ("Meera M...") because 3 columns are squeezed next to the sidebar (modules/profiles/containers/profiles-container.tsx:74, `xl:grid-cols-3`)
- The CSV caption "230 rows" sits next to the button at 390 and drops under it at 1280 (modules/profiles/components/profile-card.tsx:84-89)
- An icon-only calendar button opens Year in review and has no visible label (modules/profiles/components/profile-card.tsx:59-68)
- One place, three names: "Profiles" (sidebar, h1), "Family" (tab bar) and "Your family" (Home) (config/messages/en/profiles.ts:70, shell tabs, dashboard.ts:132)
- The empty Episodes section has a title, a description and an empty line (config/messages/en/episodes.ts:9)
- Colour wash behind the top of the page (layouts/app-shell.tsx:104)
Verdict: good

## Shell, report, marker, settings, auth, legal and dev pages

### shell
Path: every /_app route, plus AuthLayout and the policy pages. Page height: n/a.
Signs:
- Radial colour wash behind content, two teal/peach blobs (layouts/app-shell.tsx:104, layouts/auth-layout.tsx:11, styles/globals.css:249-258)
- The same person shows twice in the phone header row: profile switcher "A Arjun Mehta" and user avatar "A" (layouts/app-header.tsx:49-51 and :64)
- At 1280 the person shows twice again: sidebar footer "Arjun Mehta / You" and header avatar "A" (layouts/app-sidebar.tsx:70, layouts/app-header.tsx:64)
- Header breadcrumb repeats the page H1 at 1280 ("Settings" over "Settings", full report title twice) (layouts/app-header.tsx:52, layouts/app-breadcrumb.tsx)
- "Menu" label above the only nav group says nothing (layouts/app-sidebar.tsx:44-46, config/messages/en/shell.ts:40)
- Same route named "Profiles" in the sidebar and "Family" in the tab bar (config/messages/en/shell.ts:6 and :14)
- Accent used for every active nav item, the raised Upload disc and every primary button, so nothing leads (layouts/app-sidebar.tsx:56, layouts/mobile-tab-bar.tsx:13 and :62)
- Raised Upload disc carries the glass shadow on a solid primary fill (layouts/mobile-tab-bar.tsx:62)
- Press scale is 90%, more than a tiny press (layouts/mobile-tab-bar.tsx:10, modules/assistant/components/ask-launcher.tsx:14)
- Ask launcher mascot loops a breathe and a blink while idle, not live (modules/assistant/components/ask-launcher.tsx:17, modules/mascot/components/mascot.tsx:10-11, styles/globals.css:107-108); launcher not in the captures, assistant is off for the demo
- Glass surfaces carry a white inner highlight (packages/design-tokens/build/tokens.css:80, common/components/surface/glass.tsx:14)
- `min-h-svh` on the outlet wrapper pushes the footer a full screen down on short pages, about 600 px of empty space on /admin (layouts/app-shell.tsx:128)
- Two footers: the app footer has "About MediWise" and no copyright line, the policy footer has a copyright line and no About link (layouts/site-footer.tsx:19-45, modules/payments/components/policy-page.tsx:53-72)
- Centred footer drops links to text-xs at sm while the disclaimer stays text-sm (layouts/site-footer.tsx:28)
Verdict: dense
Remove, merge or move:
- Remove: the `ambient` div in AppShell and AuthLayout (decorative wash)
- Remove: the Ask launcher idle breathe and blink loop, keep the enter animation (not live)
- Remove: the "Menu" label in the sidebar (one group needs no label)
- Merge: phone header profile switcher and user avatar into one control (same person twice in one row)
- Merge: the policy-page footer into SiteFooter (one footer, one link set)

### report
Path: /reports/$reportId. Page height: 4201 px at 390, 2794 px at 1280.
Signs:
- Three different marker totals on one screen: "(109 markers)" in the title, "67 of 81 markers" in the verdict, "Markers 107" in the fold (report-title, modules/reports/components/report-summary.tsx:27, modules/reports/containers/report-container.tsx:101 and :142)
- Tier "Platinum" shows twice: badge next to coverage and inside the ring (modules/reports/components/report-summary.tsx:30 and :57, common/components/score-ring.tsx:55-60)
- Verdict headline repeats as the "What your report says" fold summary (modules/reports/containers/report-container.tsx:166-167)
- Move first description restates its title: "The markers to work on first, in order." (config/messages/en/report.ts:123-124, modules/reports/components/move-first-list.tsx:62)
- Findings header shows the count twice: "6" and "6 Risk" (modules/reports/components/fold-section.tsx:36-47, modules/reports/containers/report-container.tsx:122-123)
- Each finding states its status three times: the title ("has risk status"), the body ("It is in risk status"), the Risk badge (modules/reports/components/finding-list.tsx:25-26, finding copy from the API)
- Finding card title and body say the same change twice ("136 mg/dL in Mar 2024, 150 mg/dL in Mar 2025" then "rose from 136 to 150 mg/dL") (modules/reports/components/finding-list.tsx:25-26)
- Marker chip repeats the marker already named in the card title (modules/reports/components/finding-list.tsx:39-45)
- Urine albumin, homocysteine and potassium appear in Move first and again as Findings cards (modules/reports/containers/report-container.tsx:387 and :126)
- Uppercase tracked narrative headings (modules/reports/components/report-narrative.tsx:47)
- Section nav tab strip overflows at 1280, "Linked reports" cut to "Linl" (modules/reports/components/section-nav.tsx:25)
- Episode form is the only always-open block among 11 folds, and its field label "Episode" repeats the section title (modules/episodes/components/report-episode.tsx:42 and :71)
- Title card is a glass surface on top of the wash, the only glass card on the page (modules/reports/containers/report-container.tsx:285, common/components/page-header.tsx:54)
- Glass verdict card and Move first share one card while every other section is a fold, two patterns on one page (modules/reports/containers/report-container.tsx:384)
- Dark: the ambient wash shows as a teal haze behind the title card (screen top, before-report-dark-390)
Verdict: too dense
Remove, merge or move:
- Remove: the "Platinum" badge next to the coverage line (the ring already shows the tier)
- Remove: the Move first description (restates the title)
- Remove: the plain count next to "Findings" when StatusCounts shows the same number (same number twice)
- Remove: the "What your report says" fold summary line (repeats the verdict headline)
- Merge: the finding card title link and the marker chip, so the title opens the marker and the chip goes (chip repeats the title)
- Move behind a tap: Findings, show the first 3 cards with "Show all 6" (fold opens by default, 6 tall cards push the rest below 3 screens)
- Move behind a tap: the Episode form into a fold like the other sections (only always-open form)

### export
Path: /reports/$reportId/export. Page height: 8062 px at 390, 6590 px at 1280.
Signs:
- Two buttons for one action: Printer icon and "Download PDF" both call onPrint (modules/reports/components/report-export.tsx:205-211)
- Finding title ends with "(Risk)" and the body says "It stays in risk status" (modules/reports/components/report-export.tsx:304-306)
- One value printed in two formats: "Vitamin B12 380.2 pg/mL" in Patterns, "380" in the table (modules/reports/components/report-export.tsx:280 vs :128)
- Mixed precision in one column: albumin "4" and "5", total protein "7.2", calcium "9" next to "8.8" (modules/reports/config/export valueText, table at report-export.tsx:128)
- "< 10.0" next to "<2.0", spacing differs (lab text passed through, report-export.tsx:128)
- Lab text casing mixed in one column: "ABSENT", "Non Reactive", "NON REACTIVE" (lab data passed through, report-export.tsx:128)
- At 390 the table is wider than the screen, so Unit, ranges and Status, the key column, sit behind a sideways scroll (modules/reports/components/report-export.tsx:98 `min-w-[42rem]`)
- Words break mid-word at 390: "NEGATIV E", "Normocy tic", "examine d" (modules/reports/components/report-export.tsx:40 `break-words`)
- Uneven row heights: empty bands after Rheumatoid factor, Urea, RBC count, WBC count and every urine row (screen, Markers table)
- Empty "Reported on -" field printed (modules/reports/components/report-export.tsx:171 and :223)
- The LDL change prints five times: Move first, Findings title, Findings body, Questions, Markers (report-export.tsx:254, :304, :306, :349, :366)
- Report title repeats the collection date shown one field over ("29 Mar 2025 · blood panel" and "Collected on 29 Mar 2025") (report-export.tsx:168-170)
Verdict: too dense
Remove, merge or move:
- Remove: the Printer icon button (same action as Download PDF)
- Remove: the "(Risk)"/"(Watch)" suffix on a finding title when its body states the status (status twice)
- Remove: the "Reported on" row when it has no value (empty field)
- Move behind a tap: on screen only, the Markers table categories collapse behind "Show all 107 markers"; the paged print copy keeps every row (8 phone screens of rows)

### marker
Path: /reports/$reportId/markers/$markerKey. Page height: 2847 px at 390, 2243 px at 1280.
Signs:
- Retest card prints the "Why it matters" text word for word, and its "Next:" line prints "What moves it" word for word (modules/reports/components/follow-up-list.tsx:26-30 vs modules/markers/components/marker-knowledge.tsx:12-13)
- Status said three times above the fold: Risk badge, "above the watch range", "well outside your calibrated range" (modules/markers/components/marker-header.tsx:32, config/messages/en/markers.ts:10, follow-up why)
- "Speak with a doctor about this value." repeats the footer disclaimer and the card's "Take both reports to your doctor" (config/messages/en/markers.ts:10)
- Tietz citation printed under the range bar and again first in Sources (modules/markers/components/where-you-sit.tsx:136-151, modules/markers/containers/marker-container.tsx:121-123)
- Date formats differ: "9 Mar 2024" in the trajectory sentence, "9 Mar 24" on the chart axis (config/messages/en/markers.ts:29, common/components/value-chart.tsx:121)
- Odd y-axis top tick "314" (common/components/value-chart.tsx)
- Range bar labels scatter: "19" above, "200" below, "1.9" under a second thin bar (modules/markers/components/where-you-sit.tsx:72)
- "Your Urine albumin" capitalised mid-sentence (config/messages/en/markers.ts:10)
- At 1280 the single Retest card fills half the width and leaves the right half empty (modules/reports/components/follow-up-list.tsx:15)
- Dark: the Watch band is the brightest colour on the bar, brighter than Risk, so the eye goes to the wrong band (before-marker-dark-1280, where-you-sit.tsx)
Verdict: dense
Remove, merge or move:
- Merge: the Retest card why and next text with The knowledge blocks, keep one copy (same sentences twice)
- Remove: "Speak with a doctor about this value." from the status sentence (footer and card already say it)
- Remove: the source line under the range bar (Sources lists it first)

### settings
Path: /settings. Page height: 3444 px at 390, 2656 px at 1280.
Signs:
- Eight sections with a card each (modules/settings/containers/settings-container.tsx:45-106)
- About lists Terms, Privacy, Refund, Contact and the footer right below lists the same four (modules/settings/components/about-details.tsx:25-35, layouts/site-footer.tsx:36-42)
- About description "MediWise is a brand of Codegenix." repeats the Brand and Company rows (config/messages/en/settings.ts:25, modules/settings/components/about-details.tsx:14-17)
- Language card label "Language" with an icon repeats the section title (common/components/language-select.tsx:16-19)
- Three full-width filled primary buttons at 390 (Save name, Save profile, Save password), every block highlighted (modules/settings/components/name-form.tsx:72, modules/auth/components/password-form.tsx:65)
- Two download buttons in one card with different sizes and widths (modules/profiles/components/profile-csv-button.tsx:24 size sm, modules/settings/components/data-actions.tsx:17-19)
- Page description "Your account and your own profile." restates the section list (config/messages/en/settings.ts:3)
Verdict: dense
Remove, merge or move:
- Remove: the policy links in About (the footer below has the same four links)
- Remove: the About description (repeats the Brand and Company rows)
- Remove: the "Language" label inside the Language card (repeats the section title)
- Merge: Appearance and Language into one section (one select each, same "saves this choice on this device" copy)
- Merge: the CSV download and "Download my data" into one row at one button size (two styles for one kind of action)

### admin
Path: /admin. Page height: 1277 px at 390, 1133 px at 1280.
Signs:
- Captured state is the not-found card, the demo account is not an operator; the operator view is audited from source
- Footer sits about 600 px below the card on a short page (layouts/app-shell.tsx:128)
- Operator view: two event tables load up to 200 rows each, open by default (apps/api/src/modules/admin/admin.service.ts:9, modules/admin/components/credit-section.tsx:48-60)
- "The 200 newest events." repeats in both section descriptions (modules/admin/containers/admin-container.tsx:28, :42, :49)
- Five stat tiles in a row per section, equal cards side by side (modules/admin/components/credit-section.tsx:20-22)
- Copy is hard-coded English, not in config/messages/en (modules/admin/containers/admin-container.tsx:22-62)
Verdict: too dense (from source)
Remove, merge or move:
- Merge: "The 200 newest events." into one line under the filters (same sentence in both sections)
- Move behind a tap: each event table shows the 20 newest rows with "Show all" (up to 200 rows by default)

### design
Path: /design. Page height: 8721 px at 390, 4295 px at 1280.
Signs:
- Uppercase tracked "LIGHT" / "DARK" panel labels (modules/design-system/components/design-system.tsx:248)
- Radial wash baked into the glass demo frames (modules/design-system/components/design-system.tsx:57)
- Mascot demo loops in all four states at once (modules/mascot/components/mascot.tsx:10-31)
- Glass cards with white inner highlight in the GlassCard and PageHeader demos (shared, common/components/surface/glass.tsx:14)
- Status shown twice in the StatTile demo: tiles plus a chip row with the same counts (design-system StatTile block)
Verdict: good (dev-only gallery)

### kitchen-sink
Path: /dev/kitchen-sink. Page height: 12926 px at 390, 6328 px at 1280.
Signs:
- Uppercase tracked "LIGHT" / "DARK" panel labels (modules/kitchen-sink/components/kitchen-sink.tsx:502)
- ScoreRing shows the tier twice at md and lg when a tier badge sits next to it in the app (common/components/score-ring.tsx:55-60)
- Placeholder data reads fake: "Made-up Labs" (kitchen-sink Secondary actions demo)
- Status badges and status counts use five tinted fills on one screen (common/components/status-badge.tsx:15)
Verdict: good (dev-only gallery)

### login
Path: /login. Page height: 873 px at 390, 873 px at 1280.
Signs:
- "Sign in" three times: title, description "Sign in to see your reports.", button (config/messages/en/auth.ts:46-47)
- Colour wash behind the card (layouts/auth-layout.tsx:11)
- Glass card with white inner highlight (modules/auth/components/auth-card.tsx:20)
- Language select only here, not on signup or forgot password (modules/auth/containers/login-container.tsx:50)
Verdict: good

### signup
Path: /signup. Page height: 910 px at 390, 890 px at 1280.
Signs:
- Colour wash behind the card (layouts/auth-layout.tsx:11)
- Glass card with white inner highlight (modules/auth/components/auth-card.tsx:20)
Verdict: good

### forgot-password
Path: /forgot-password. Page height: 844 px at 390, 800 px at 1280.
Signs:
- Colour wash behind the card (layouts/auth-layout.tsx:11)
- Title "Reset your password" on the route named forgot password, the next screen is "Set a new password" (config/messages/en/auth.ts:61 and :71)
Verdict: good

### reset-password
Path: /reset-password. Page height: 844 px at 390, 800 px at 1280.
Signs:
- Captured state is the invalid-link card, there was no reset token
- "link" three times in three lines: title, body, action (config/messages/en/auth.ts:68-69)
- Colour wash behind the card (layouts/auth-layout.tsx:11)
Verdict: good

### privacy
Path: /privacy. Page height: 7803 px at 390, 5955 px at 1280.
Signs:
- Twenty sections of one-sentence paragraphs, nine phone screens, no contents list (apps/web/content/legal.en.json, modules/payments/components/policy-page.tsx:48-51)
- Mixed date formats in one line: "Version 2026-10-15. Last change: 12 November 2026." (modules/payments/components/policy-page.tsx:36)
- Lone "Washington state consumer health data" link at the top with no context (modules/payments/components/policy-page.tsx:38-47)
- The Contact block repeats on every policy page and again as /contact (apps/web/content/legal.en.json)
- "MediWise is a brand of Codegenix." in the Contact block and again in the footer copyright line (modules/payments/components/policy-page.tsx:69-71)
- Email in the Contact block is plain text, not a link (apps/web/content/legal.en.json)
Verdict: too dense
Remove, merge or move:
- Remove: the footer copyright line's "MediWise is a brand of Codegenix." (the Contact block says it)
- Move behind a tap: the regional notices (India, EU EEA and UK, United States, All other countries) into collapsed sections under "Where you live" (four regions most readers skip)

### terms
Path: /terms. Page height: 2087 px at 390, 1703 px at 1280.
Signs:
- Disclaimer sentence in the body and again in the footer (apps/web/content/legal.en.json "What MediWise does", modules/payments/components/policy-page.tsx:68)
- "Not a medical device" restates the paragraph above it (apps/web/content/legal.en.json)
- Mixed date formats in the version line (modules/payments/components/policy-page.tsx:36)
- "MediWise is a brand of Codegenix." in Contact and in the footer (modules/payments/components/policy-page.tsx:69-71)
Verdict: dense
Remove, merge or move:
- Keep: the terms body and the footer disclaimer (legal text, see the rule above)
- Remove: the footer copyright line's brand sentence (the Contact block says it)

### refunds
Path: /refunds. Page height: 1415 px at 390, 1175 px at 1280.
Signs:
- Mixed date formats in the version line (modules/payments/components/policy-page.tsx:36)
- "MediWise is a brand of Codegenix." in Contact and in the footer (modules/payments/components/policy-page.tsx:69-71)
- Email shown twice, in "How to ask for a refund" and in Contact, both plain text (apps/web/content/legal.en.json)
Verdict: good

### contact
Path: /contact. Page height: 844 px at 390, 800 px at 1280.
Signs:
- Title "Contact" then heading "Contact MediWise" (apps/web/content/legal.en.json, modules/payments/components/policy-page.tsx:34-37)
- A version and last-change line on a contact page (modules/payments/components/policy-page.tsx:36)
- "MediWise is a brand of Codegenix." in the body and in the footer (modules/payments/components/policy-page.tsx:69-71)
- Email and phone are plain text, not mailto or tel links (apps/web/content/legal.en.json)
Verdict: good

### episode
Not captured: the demo profile Arjun Mehta has no episode link on /profiles.
Path: /episodes/$episodeId. Page height: not captured.
Signs:
- Repeated markers show twice: cards with sparkline, values and direction badge, then "Since the episode started" with first to last value and the same direction badge (modules/episodes/components/episode-view.tsx:127-165 and :167-196)
- Sparkline on every repeated-marker card (modules/episodes/components/episode-view.tsx:145-148)
- "N values" caption repeats the count the arrow sequence already shows (modules/episodes/components/episode-view.tsx:149-157)
- "Repeated markers" description restates the title: "Markers with two values or more in this episode." (config/messages/en/episodes.ts:52-53)
- "Measured once" description ends "Talk to your doctor about them.", which the footer disclaimer covers (config/messages/en/episodes.ts:66-67)
- Three equal stat tiles in a row (modules/episodes/components/episode-view.tsx:79-87)
- Arbitrary offset `-left-[1.95rem]` on the timeline dot (modules/episodes/components/episode-view.tsx:100)
- Repeated-marker grid has no row cap (modules/episodes/components/episode-view.tsx:133-161)
- Seven sections plus settings on one page (modules/episodes/components/episode-view.tsx:72-273, modules/episodes/containers/episode-container.tsx:66)
Verdict: too dense (from source)
Remove, merge or move:
- Merge: "Since the episode started" into the repeated-marker cards, one row per marker with first to last value and one direction badge (same markers twice)
- Remove: the "N values" caption on each card (the arrow sequence shows it)
- Remove: the "Repeated markers" description (restates the title)
- Remove: "Talk to your doctor about them." from the Measured once description (footer has the disclaimer)
- Move behind a tap: repeated markers past the first 6 behind "Show all"

### share
Not captured: the page needs a share token.
Path: /share/$token. Page height: not captured.
Signs:
- Renders the export body, so every export sign applies: Printer and Download PDF for one action, status twice per finding, table wider than a phone, mid-word breaks (modules/reports/containers/shared-report-container.tsx:40-47, modules/reports/components/report-export.tsx:98, :205-211, :304)
- End-date notice sits in a filled muted box above the document header (modules/reports/containers/shared-report-container.tsx:37-39)
- Generated date comes from `toLocaleDateString` here, a different path from the export page (modules/reports/containers/shared-report-container.tsx:44)
Verdict: too dense (from source)
Remove, merge or move:
- Remove: the Printer icon button (same action as Download PDF)
- Merge: the end-date notice into the document header next to the actions (a second box above the header)
- Move behind a tap: on screen only, the Markers table categories behind "Show all"; print keeps every row
