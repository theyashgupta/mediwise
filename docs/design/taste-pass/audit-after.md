# MEDI-203 audit after: every route of the web app

Phase 4 of the taste pass, second audit. Method, verdict definitions and rules are the same as in [audit.md](audit.md): the unslop sign list (`references/signs.md` of unslop by Damir Sokolovsky, @heydamir, CC BY 4.0) plus density, on the after sweep of 2026-12-01 in [pages/](pages/) as `after-<route>-<theme>-<width>.jpg`. Every image is linked in [pages.md](pages.md). Paths are relative to `apps/web/src` unless they start with `apps/` or `packages/`.

Density verdict (unchanged from the first audit):

- **good:** a first-time user sees the one job of the screen in the first viewport, and nothing repeats.
- **dense:** content repeats, or the screen has more than about 5 sections.
- **too dense:** the first viewport is mostly secondary content, or the page is longer than about 4 phone screens (844 px each) of mostly lists, or a list shows more than 10 rows by default.

How this audit was done:

- Light 390 and light 1280 were viewed in full for home, report, marker, trends, trend, compare, upload, settings, reports, export, year-review, profiles, credits and privacy. Dark was spot-checked for each of them. The other routes got one look.
- The sweep clips each shot at the viewport width, so a page that scrolls sideways does not show as a wider image. Sideways scroll is judged from content cut at the right edge and from the source.
- The phone tab bar is fixed, so in a full-page shot it covers about 100 px of content near 780 px. That is a capture artifact, not a layout bug.
- Shell, episode and share have no capture of their own. They are audited from source, as in the first audit. Admin, reset password and ask show the same capture states as before (not-found card, invalid-link card, assistant off).

## Summary

| Route | Verdict before | Verdict after | Regression |
| - | - | - | - |
| [home](#home) | too dense | dense | no |
| [reports](#reports) | dense | good | no |
| [upload](#upload) | dense | good | no |
| [trends](#trends) | too dense | dense | no |
| [trend](#trend) | dense | good | no |
| [compare](#compare) | too dense | good | no |
| [ask](#ask) | good | good | no |
| [year-review](#year-review) | dense | dense | no |
| [credits](#credits) | good | good | no |
| [profiles](#profiles) | good | good | no |
| [shell](#shell) | dense | dense | no |
| [report](#report) | too dense | dense | no |
| [export](#export) | too dense | dense (after the fix round) | no |
| [marker](#marker) | dense | dense | no (light 1280 retaken, full page) |
| [settings](#settings) | dense | dense | no |
| [admin](#admin) | too dense (from source) | dense (from source, after the fix round) | no |
| [design](#design) | good (dev-only gallery) | good (dev-only gallery) | no |
| [kitchen-sink](#kitchen-sink) | good (dev-only gallery) | good (dev-only gallery) | no |
| [login](#login) | good | good | no |
| [signup](#signup) | good | good | no |
| [forgot-password](#forgot-password) | good | good | no |
| [reset-password](#reset-password) | good | good | no |
| [privacy](#privacy) | too dense | good (after the fix round) | no (copyright line restored) |
| [terms](#terms) | dense | good (after the fix round) | no (copyright line restored) |
| [refunds](#refunds) | good | good | no (copyright line restored) |
| [contact](#contact) | good | good | no (copyright line restored) |
| [episode](#episode) | too dense (from source) | dense (from source) | no |
| [share](#share) | too dense (from source) | dense (from source, after the fix round) | no |

**Fix round (2026-12-01).** This audit first found four routes still too dense (export, share, privacy, admin) and the copyright line gone from the policy pages. The fixes, then a retake of export, privacy, terms, refunds, contact, home and marker:

- Export and share: Findings shows 3 entries and the Markers table 10 rows on screen, then Show all. The print copy keeps every entry and row. Export at 390: 3516 to 2839 px.
- Privacy and terms: each section folds under its heading, the text is word for word, a link or URL hash opens its section. The contents list is gone. Privacy at 390: 7566 to 1313 px. Refunds and contact stay open (under 2 phone screens).
- The policy footer ends with "© <year> MediWise." again, without the brand sentence.
- Admin: event tables show 10 rows, then Show all (from source).
- Home: the Next steps tabs wrap onto two lines on a phone instead of scrolling.
- Charts: the axis labels use `muted-foreground` (5.96:1 light, 6.80:1 dark on the card).

**Done condition met after the fix round:** no route is too dense. The notes below are the first pass of this audit, kept as found.

- Export and share: the Findings list shows 12 entries and the Markers table 14 rows before "Show all". At 390 the export page is 3516 px (4.2 phone screens) of lists.
- Privacy: still 7566 px (9 phone screens) of one-sentence paragraphs, and the new contents list shows 15 rows. Legal text must stay word for word, so the only fix left within the rules is layout, for example each section collapsed under its heading.
- Admin (from source): each event table shows 20 rows by default. The first audit asked for 20, but the definition puts the line at 10.

## Regressions and flags

Regressions (something the before shot had that is gone or broken):

1. **Copyright line gone on the policy pages.** Before, the privacy, terms, refunds and contact footer ended with "© 2026 MediWise. MediWise is a brand of Codegenix." After, the whole line is gone, and `layouts/site-footer.test.tsx:29` asserts no "©". The first audit asked to remove only the brand sentence. Yash must confirm that dropping the © notice is intended.
2. **Marker light 1280 capture is a loading skeleton** (after-marker-light-1280.jpg: grey bars, no content). The dark 1280 shot of the same page renders, so this is a sweep timing problem, not a page bug. The light 1280 shot must be taken again before sign-off.

Flags (reachable, but changed outside the first audit's lines, or still broken from before):

3. Home at 390: the Next steps tab strip scrolls sideways inside its own box (`modules/dashboard/components/next-steps.tsx:30`, `overflow-x-auto`). "Habits" shows cut to "Ha" and "Questions for your doctor" is off screen, with no other cue. Before, both were on the page.
4. Report: the section nav tab strip is gone (`modules/reports/components/section-nav.tsx` no longer exists). The first audit did not list it. Every section is still one tap away in the "Report sections" fold list directly under Move first, so no content is lost.
5. Upload: the "This report is for" profile picker is now inside the consent gate (`modules/reports/containers/upload-report-container.tsx:111-116`). Before consent it does not show. After consent it shows above the submit button. Reachable, but moved.
6. Export and share at 390: the Move first and Markers tables still use `min-w-[42rem]` (`modules/reports/components/report-export.tsx:99`). Unit, ranges and Status, the key column, sit behind a sideways scroll inside the table. This was in the first audit and is not fixed. The page itself does not scroll sideways.
7. Dark contrast: the chart axis labels on trend and marker (314, 150, 0 and the dates) measure about #7e7d7b on #1e1d1b, about 4.1:1 at small size. That is below 4.5:1 (after-trend-dark-1280.jpg, after-marker-dark-1280.jpg, `common/components/value-chart.tsx`). This was in the first audit for trend and is not fixed.
8. Marker counts disagree on report and export: the title says "(109 markers)", the verdict "67 of 81", the Markers fold "107", and the export button "Show all 106 markers" (`modules/reports/components/report-export.tsx:213`).

Compare at 390 (1317 px after, 10627 px before) is the intended state, not an empty or loading state. The page shows both report pickers, the summary "0 improved, 0 worsened, 106 same, 4 new", a "Show all 110" button, and one group "Scans and ECG 4" with the 4 new rows (Liver, Spleen, Right kidney and Left kidney length, "Not measured" on side A). Source matches: `changedOnly` starts true (`modules/trends/containers/compare-container.tsx:24`) and filters out rows whose `verdictChange` is "same" (:66-72). 0 + 0 + 4 = 4 rows shown. The empty-state line `compare.noChange` is not shown. Dark 390 and both 1280 shots show the same 4 rows.

## App routes

### home
Path: `/`. Page height: before 5804 px at 390, 3751 px at 1280. After 2181 px at 390, 1542 px at 1280.
Signs:
- Arjun's score 89 and his latest date show in the summary card and again in the "Your family" row (modules/dashboard/components/family-list.tsx)
- Source line under Needs attention, "From the latest value of each marker in all your reports." (modules/dashboard/components/attention-list.tsx:116, config/messages/en/dashboard.ts:75)
- Source line at the top of the See a doctor tab, "From results well outside your calibrated range..." (modules/dashboard/components/next-steps.tsx:48, config/messages/en/dashboard.ts:82)
- "Soon" pill on the doctor card (config/messages/en/dashboard.ts:84, next-steps)
- At 390 the Next steps tab strip hides Habits and Questions for your doctor off the right edge (modules/dashboard/components/next-steps.tsx:30)
- Needs attention is the same list as Keep an eye on in Trends (attention-list.tsx vs modules/trends/components/watch-list.tsx)
- At 1280 the Recent reports row title truncates, "9 Mar 2024 · blood pa..." (modules/dashboard/components/recent-reports.tsx)
- At 1280 the header title "Home" repeats the h1 (layouts/app-header.tsx)
Verdict: dense. The first viewport now answers "what needs me now" (summary card and the first 3 attention rows). The page is 2.6 phone screens with 5 sections, and the score and date repeat in the family row.
Remove, merge or move:
- Remove the greeting headline and weekday line: done (title "Home", subtitle "Latest report 29 Mar 2025")
- Remove the `ambient` wash div: done
- Remove the 3 in-section disclaimers: done
- Remove 3 of the 4 "Open trends" links: done (one on Needs attention)
- Remove the side bar in attention and doctor rows: done
- Merge the "Worsening" pill into the change text: changed. "Worsening" is plain muted text in the meta line ("29 Mar 2025 · Worsening, +27 since 9 Mar 2024"), not risk-coloured
- Remove the latest report's row from Recent reports: done at 1280 (only the 9 Mar 2024 row). Changed at 390: Recent reports is one link row in "More", "2 reports, latest 29 Mar 2025"
- Needs attention after the first 5 under "Show 9 more": changed. 3 rows at 390 and 5 rows at 1280, then "Show all 14" (choice C2 A)
- The 4 "From ..." source lines into an info popover: changed. Two stay as plain lines (Needs attention, See a doctor tab), no popover. The others went with the tabs
- Habits and questions collapsed to their titles: changed. See a doctor, Patterns across reports, Habits and Questions for your doctor are tabs in one "Next steps" card, one open at a time

### reports
Path: `/reports`. Page height: before 1277 px at 390, 1133 px at 1280. After 1277 px at 390, 1133 px at 1280.
Signs:
- At 1280 the header title "Reports" repeats the h1 (layouts/app-header.tsx)
- Tier "Platinum" under every score ring (modules/reports/components/report-list.tsx)
Verdict: good
Remove, merge or move:
- Remove the "Ready" pill on rows inside the Ready group: done. The group heading now lines up with the card edge, and titles wrap instead of truncating at 390

### upload
Path: `/reports/upload`. Page height: before 1317 px at 390, 1133 px at 1280. After 1317 px at 390, 1133 px at 1280.
Signs:
- Phone breadcrumb "Reports > Upload a report" repeats the h1 under it (layouts/app-breadcrumb.tsx)
- Phone tab bar marks Reports as active, not Upload (layouts/mobile-tab-bar.tsx)
- At 1280 the gap between the two checkbox rows is larger than the gap inside them (modules/me/components/consent-gate.tsx)
- The disabled Continue button is a pale teal fill, in dark a dim teal fill (screen: consent card)
Verdict: good
Remove, merge or move:
- Remove the consent card description: done
- Not in the first audit: the "This report is for" picker moved inside the consent gate, see flag 5

### trends
Path: `/trends`. Page height: before 16285 px at 390, 8003 px at 1280. After 2032 px at 390, 1481 px at 1280.
Signs:
- Keep an eye on is the same list as Needs attention on Home (modules/trends/components/watch-list.tsx vs modules/dashboard/components/attention-list.tsx)
- Urine albumin shows in Keep an eye on and again in All markers on the same screen (screen: both lists)
- A sparkline in every row of All markers (modules/trends/components/trend-list.tsx)
- Status shown twice in a row: the coloured dot before the value and the direction word "Worsening" (trend-list.tsx)
- Unit printed as "10^3/µL" with a caret (screen: Absolute eosinophil count, lab unit passed through)
- Description line under Keep an eye on repeats what the title and rows show, "Markers at risk or watch on the latest value..." (config/messages/en/trends.ts:49)
Verdict: dense. All markers shows 10 rows, then "Show all 84". Keep an eye on shows 3, then "Show all 14". The page is 2.4 phone screens, and one marker shows in both lists.
Remove, merge or move:
- Remove the repeated disclaimer at the end of each row suggestion: done
- Move the suggestion line into the row detail: done (the trend page shows it)
- Move the 17 category chips into one select or sheet: changed. A "Filter" button at 390 (choice C6 A). At 1280 the categories are one scrolling chip row next to "Sort and filter" (choice C6 B)
- Move Direction and Status into a "Filters" sheet, keep Sort visible: done. Sort shows as "Biggest change first"
- Move trend rows after the first 10 under "Show all": done
- Remove the side bar in Keep an eye on rows: done

### trend
Path: `/trends/$markerKey` (captured: Urine albumin). Page height: before 1421 px at 390, 1133 px at 1280. After 1317 px at 390, 1133 px at 1280.
Signs:
- Suggestion card ends "Ask your doctor before you act on this." (modules/trends/containers/trend-container.tsx, text from the API)
- Two date formats on one screen: chart axis "9 Mar 24", table "9 Mar 2024" (common/components/value-chart.tsx vs modules/trends/components/trend-points.tsx)
- Status on the chart dots and again as a pill in the table (trend-points.tsx)
- Odd y-axis top tick "314" (common/components/value-chart.tsx)
- Dark: the chart axis labels are low contrast, about 4.1:1 (after-trend-dark-1280.jpg)
Verdict: good. At 390 the values table now fits, with the Status column visible.
Remove, merge or move:
- Remove the "All trends" button: done
- Merge the "Worsening" pill into the change line colour: done (arrow and "+27 mg/L (+11%)" in the risk colour)

### compare
Path: `/compare`. Page height: before 10627 px at 390, 7617 px at 1280. After 1317 px at 390, 1133 px at 1280.
Signs:
- At 390 the Change column is still hidden, below `lg` (modules/trends/components/compare-groups.tsx:76-78)
- At 1280 the Change column is empty for the 4 new rows, and the Status column says "New" (screen)
- Each row says "New" under the name, and the summary line says "4 new" (compare-groups.tsx:111)
- The Report B select truncates at 390, "...ultrasound, u" (screen)
Verdict: good. The default is the changed-only state, see the note above the route blocks.
Remove, merge or move:
- Start with "Changed only" on and label the toggle "Show all 110": done
- Remove the side-B status pill when it equals side A: done in source (`badge={row.statusB !== row.statusA}`, compare-groups.tsx:122). The default view has no same-status rows, so the shot cannot show it
- Collapse each category group to its header: not done. With changed only on, one group with 4 rows shows, so the need goes away in the default view

### ask
Path: `/ask`. Page height: before 1317 px at 390, 1133 px at 1280. After 1317 px at 390, 1133 px at 1280.
Signs:
- Captured in the off state only. The notice is now a solid card, not a dashed box. The page still has no h1 (modules/assistant/containers/ask-thread-container.tsx)
- The footer sits about 600 px below the notice (layouts/app-shell.tsx:127 `min-h-svh`)
Verdict: good

### year-review
Path: `/year-review`. Page height: before 2222 px at 390, 1461 px at 1280. After 1955 px at 390, 1281 px at 1280.
Signs:
- The intro paragraph lists the same markers as "Markers still at risk" under it (modules/year-review/components/year-review-view.tsx)
- The "Score 89 → 89" tile repeats the first intro sentence, "Your score stayed at 89" (year-review-view.tsx)
- Four equal stat tiles side by side (year-review-view.tsx)
- Mixed precision on one row: "11.8 ng/mL → 13 ng/mL" (screen: Vitamin D row)
- At 390 the count "4" of "Markers measured once, on 29 Mar 2025" sits alone at the right edge while the title wraps to two lines (common/components/section.tsx)
Verdict: dense. The intro and the score tile repeat the list and each other.
Remove, merge or move:
- Remove the 3 section descriptions: done
- Remove the "Risk" pills inside "Markers still at risk": done
- Merge the empty "Markers that moved" section into the stats row: done (a "Markers moved 0" tile)
- Merge the shared row date into the "Markers measured once" heading: done ("Markers measured once, on 29 Mar 2025"). The breadcrumb parent is now "Home"

### credits
Path: `/credits`. Page height: before 1491 px at 390, 1133 px at 1280. After 1317 px at 390, 1133 px at 1280.
Signs:
- Two nouns for one thing: the title says "Report credits" and the balance says "25 reports left" (config/messages/en/credits.ts)
- Breadcrumb parent is "Settings" (screen: top bar)
Verdict: good. The packs are now one list with outline "Buy" buttons, and the balance is a large figure.

### profiles
Path: `/profiles`. Page height: before 1277 px at 390, 1133 px at 1280. After 1277 px at 390, 1133 px at 1280.
Signs:
- The red delete icon stays visible on the family card (modules/profiles/components/profile-card.tsx)
- An icon-only calendar button opens Year in review and has no visible label (profile-card.tsx)
- One place, three names: "Profiles" (sidebar, h1), "Family" (tab bar) and "Your family" (Home) (config/messages/en/profiles.ts, shell tabs, dashboard.ts)
- The empty Episodes section has a title, a description and an empty line (config/messages/en/episodes.ts)
Verdict: good. At 1280 the cards are two equal columns and the names no longer truncate.

## Shell, report, marker, settings, auth, legal and dev pages

### shell
Path: every /_app route, plus AuthLayout and the policy pages. Page height: n/a.
Signs:
- The same person shows twice in the phone header row: profile switcher "A Arjun Mehta" and user avatar "A" (layouts/app-header.tsx)
- At 1280 the person shows twice again: sidebar footer "Arjun Mehta / You" and header avatar "A" (layouts/app-sidebar.tsx, layouts/app-header.tsx)
- At 1280 the header breadcrumb repeats the page h1 (Home, Reports, Settings) (layouts/app-header.tsx, layouts/app-breadcrumb.tsx)
- Same route named "Profiles" in the sidebar and "Family" in the tab bar (config/messages/en/shell.ts)
- Tab bar press scale is still 90% (layouts/mobile-tab-bar.tsx:10). The Ask launcher is now 97%
- Glass surfaces keep the white inner highlight (packages/design-tokens/build/tokens.css:80, the glass shadow token, common/components/surface/glass.tsx:14-15)
- `min-h-svh` on the outlet wrapper still pushes the footer far down on short pages (layouts/app-shell.tsx:127)
- Two footer components with the same content: SiteFooter and the policy-page footer (layouts/site-footer.tsx, modules/payments/components/policy-page.tsx:138-156)
Verdict: dense
Remove, merge or move:
- Remove the `ambient` div in AppShell and AuthLayout: done (no wash in any after shot, light or dark)
- Remove the Ask launcher idle breathe and blink loop: done. The idle pose has no animation (modules/mascot/components/mascot.tsx:10-15), and the enter animation stays. The mascot parts no longer use `transition-all`
- Remove the "Menu" label in the sidebar: done
- Merge the phone header profile switcher and user avatar into one control: not done
- Merge the policy-page footer into SiteFooter: changed. The policy pages now show the same disclaimer and link set as SiteFooter, but from their own markup, and the © line is gone (regression 1)

### report
Path: `/reports/$reportId`. Page height: before 4201 px at 390, 2794 px at 1280. After 2365 px at 390, 1914 px at 1280.
Signs:
- Three different marker totals on one screen: "(109 markers)" in the title, "67 of 81 markers" in the verdict, "Markers 107" in the fold (report title, modules/reports/components/report-summary.tsx, modules/reports/containers/report-container.tsx)
- Each finding states its status twice: the body "It stays in risk status." and the Risk badge. The title also says "worsening" (modules/reports/components/finding-list.tsx:33-49)
- Homocysteine shows in Move first and again as the second finding card (report-container.tsx)
- At 1280 the header breadcrumb repeats the full report title (layouts/app-header.tsx)
- Findings shows 2 cards before "Show all 6", where the first audit asked for 3 (finding-list.tsx `shownFirst`)
Verdict: dense. The first viewport is the title, the verdict with a small ring, and Move first. Every other section is one fold in "Report sections". The page is 2.8 phone screens. Homocysteine and the status still repeat.
Remove, merge or move:
- Remove the "Platinum" badge next to the coverage line: done (the tier shows once, under the ring)
- Remove the Move first description: done
- Remove the plain count next to "Findings" when StatusCounts shows the same number: done (the header shows "6" once)
- Remove the "What your report says" fold summary line: done
- Merge the finding title link and the marker chip: done. A single-marker finding links its title, and the chip shows only for multi-marker findings (finding-list.tsx:35-41, :51)
- Findings, first 3 cards with "Show all 6": changed. First 2 cards, then "Show all 6"
- Move the Episode form into a fold: done
- Not in the first audit: the section nav strip is gone, see flag 4. Rename moved into the more menu (report-container.tsx:318)

### export
Path: `/reports/$reportId/export`. Page height: before 8062 px at 390, 6590 px at 1280. After 3516 px at 390, 2808 px at 1280.
Signs:
- At 390 the Move first and Markers tables are wider than the screen. Unit, ranges and Status sit behind a sideways scroll inside the table (modules/reports/components/report-export.tsx:99 `min-w-[42rem]`)
- `break-words` on every cell still allows mid-word breaks (report-export.tsx:41)
- Findings shows 12 entries with no cap (screen: Findings)
- The Markers table shows 14 rows before "Show all 106 markers", and 106 does not match the report page's 107 (report-export.tsx:212-213, :389)
- The LDL change still prints in Move first, Findings, Questions for the doctor and Markers (screen)
- Value cells still print the lab value as stored, so the precision and casing signs of the first audit stay where those rows show (report-export.tsx:128)
- The dark shots are the same as light: the export page is always light (print document)
Verdict: too dense. A list shows more than 10 rows by default (Findings 12, Markers 14), and at 390 the page is 4.2 phone screens of lists.
Remove, merge or move:
- Remove the Printer icon button: done (Share and Download PDF remain)
- Remove the "(Risk)"/"(Watch)" suffix when the body states the status: done ("Fatty liver on the scan (Watch)" and the pattern titles keep it, they have no status body)
- Remove the "Reported on" row when it has no value: done
- Markers table categories behind "Show all 107 markers" on screen: done, labelled "Show all 106 markers". The paged print copy keeps every row (report-export.tsx:212 caps only when `onPrint` is set)

### marker
Path: `/reports/$reportId/markers/$markerKey` (captured: Urine albumin). Page height: before 2847 px at 390, 2243 px at 1280. After 2247 px at 390, 1133 px at 1280 light (loading skeleton), 1347 px at 1280 dark.
Signs:
- After light 1280 is a loading skeleton, regression 2
- Status said three times above the Knowledge section: Risk badge, "above the watch range", "well outside your calibrated range" (modules/markers/components/marker-header.tsx, config/messages/en/markers.ts, follow-up why)
- "Your Urine albumin" capitalised mid-sentence in the Retest card (follow-up text, modules/reports/components/follow-up-list.tsx)
- Date formats differ: "9 Mar 2024" in the trajectory line, "9 Mar 24" on the chart axis (common/components/value-chart.tsx)
- Odd y-axis top tick "314" (common/components/value-chart.tsx)
- Dark: the chart axis labels are low contrast, about 4.1:1 (after-marker-dark-1280.jpg)
- Seven sections: header, Where you sit, Trajectory, What this means for you, The knowledge, Sources, previous and next (modules/markers/containers/marker-container.tsx)
Verdict: dense. More than 5 sections, and the status repeats three times. Dark: the Watch band is now a muted tan below the Risk salmon, so the eye goes to Risk.
Remove, merge or move:
- Merge the Retest card why and next text with The knowledge: done. The Retest card has its own text, and the knowledge blocks are folds at 390 and open at 1280
- Remove "Speak with a doctor about this value." from the status sentence: done
- Remove the source line under the range bar: done (Tietz shows once, in Sources)

### settings
Path: `/settings`. Page height: before 3444 px at 390, 2656 px at 1280. After 2178 px at 390, 1600 px at 1280.
Signs:
- Seven sections plus Delete account: Identity, Your profile, Report credits, Security, Theme and language, Your data, About (modules/settings/containers/settings-container.tsx)
- The Brand and Company rows in About repeat the brand line of the policy Contact blocks (modules/settings/components/about-details.tsx)
Verdict: dense. More than 5 sections. The page is now rows with values and chevrons, and every form opens on tap.
Remove, merge or move:
- Remove the policy links in About: done
- Remove the About description: done
- Remove the "Language" label inside the Language card: done (one "Language" row in "Theme and language")
- Merge Appearance and Language: done ("Theme and language", a segmented Light, Dark, Match system control and a language select)
- Merge the CSV download and "Download my data" into one row style: done (two rows in "Your data", same icon and size)

### admin
Path: `/admin`. Page height: before 1277 px at 390, 1133 px at 1280. After 1277 px at 390, 1133 px at 1280.
Signs:
- Captured state is still the not-found card. The operator view is audited from source
- Footer sits about 600 px below the card (layouts/app-shell.tsx:127)
- Each event table shows the 20 newest rows by default (modules/admin/components/credit-section.tsx:19, :68)
- Failed reads list has no cap (modules/admin/components/failed-reads.tsx:25)
- Five stat tiles in a row per section at xl (credit-section.tsx:27)
- Copy is hard-coded English, not in config/messages/en (modules/admin/containers/admin-container.tsx:22-62)
Verdict: too dense (from source). A list shows more than 10 rows by default (20 per table, two tables).
Remove, merge or move:
- Merge "The 200 newest events." into one line under the filters: done (admin-container.tsx:39)
- Each event table shows the 20 newest rows with "Show all": done (credit-section.tsx:19, :95). 20 is still above the 10-row line

### design
Path: `/design`. Page height: before 8721 px at 390, 4295 px at 1280. After 8721 px at 390, 4295 px at 1280.
Signs:
- Unchanged: after and before differ in about 0.05% of pixels at 1280. Every sign of the first audit stays (uppercase LIGHT and DARK labels, the glass demos with the inner highlight, the StatTile demo with a second chip row)
Verdict: good (dev-only gallery)

### kitchen-sink
Path: `/dev/kitchen-sink`. Page height: before 12926 px at 390, 6328 px at 1280. After 12926 px at 390, 6328 px at 1280.
Signs:
- Unchanged: after and before differ in about 0.02% of pixels at 1280. Every sign of the first audit stays
Verdict: good (dev-only gallery)

### login
Path: `/login`. Page height: before 873 px at 390, 873 px at 1280. After 845 px at 390, 849 px at 1280.
Signs:
- "Sign in" twice: title and button. The description is gone (config/messages/en/auth.ts)
- Glass card with white inner highlight (modules/auth/components/auth-card.tsx)
- Language select only here, not on signup or forgot password (modules/auth/containers/login-container.tsx)
Verdict: good. No wash behind the card.

### signup
Path: `/signup`. Page height: before 910 px at 390, 890 px at 1280. After 910 px at 390, 894 px at 1280.
Signs:
- Glass card with white inner highlight (modules/auth/components/auth-card.tsx)
Verdict: good

### forgot-password
Path: `/forgot-password`. Page height: before 844 px at 390, 800 px at 1280. After 844 px at 390, 800 px at 1280.
Signs:
- Title "Reset your password" on the route named forgot password (config/messages/en/auth.ts)
Verdict: good

### reset-password
Path: `/reset-password`. Page height: before 844 px at 390, 800 px at 1280. After 844 px at 390, 800 px at 1280.
Signs:
- Captured state is the invalid-link card. "link" three times in three lines: title, body, action (config/messages/en/auth.ts)
Verdict: good

### privacy
Path: `/privacy`. Page height: before 7803 px at 390, 5955 px at 1280. After 7566 px at 390, 5602 px at 1280.
Signs:
- Fifteen sections of one-sentence paragraphs, about 9 phone screens (apps/web/content/legal.en.json, modules/payments/components/policy-page.tsx:94-136)
- The new "On this page" list shows 15 rows, one per row at 390, so it fills the first viewport under the title (policy-page.tsx:75-91)
- Mixed date formats in one line: "Version 2026-10-15. Last change: 12 November 2026." (policy-page.tsx:66)
- The Contact block repeats on every policy page and again as /contact (apps/web/content/legal.en.json)
- Email in the Contact block is plain text, not a link (apps/web/content/legal.en.json)
Verdict: too dense. Longer than 4 phone screens, and a list shows more than 10 rows by default. The legal text must stay word for word, so the next step is layout only, for example each section collapsed under its heading.
Remove, merge or move:
- Remove the footer copyright line's "MediWise is a brand of Codegenix.": changed. The whole line is gone, including "© 2026 MediWise." (regression 1)
- Move the regional notices into collapsed sections under "Where you live": done (India, EU EEA and UK, United States, All other countries as closed `details`. The Washington link opens its region, policy-page.tsx:33-38)

### terms
Path: `/terms`. Page height: before 2087 px at 390, 1703 px at 1280. After 2059 px at 390, 1675 px at 1280.
Signs:
- Disclaimer sentence in the body and again in the footer (legal text, kept by rule)
- "Not a medical device" restates the paragraph above it (legal text, kept by rule)
- Mixed date formats in the version line (modules/payments/components/policy-page.tsx:66)
Verdict: dense
Remove, merge or move:
- Keep the terms body and the footer disclaimer: done
- Remove the footer copyright line's brand sentence: changed. The whole © line is gone (regression 1)

### refunds
Path: `/refunds`. Page height: before 1415 px at 390, 1175 px at 1280. After 1387 px at 390, 1147 px at 1280.
Signs:
- Mixed date formats in the version line (modules/payments/components/policy-page.tsx:66)
- Email shown twice, in "How to ask for a refund" and in Contact, both plain text (apps/web/content/legal.en.json)
- The © line is gone from the footer (regression 1)
Verdict: good

### contact
Path: `/contact`. Page height: before 844 px at 390, 800 px at 1280. After 844 px at 390, 800 px at 1280.
Signs:
- Title "Contact" then heading "Contact MediWise" (apps/web/content/legal.en.json)
- A version and last-change line on a contact page (modules/payments/components/policy-page.tsx:66)
- Email and phone are plain text, not mailto or tel links (apps/web/content/legal.en.json)
- The © line is gone from the footer (regression 1)
Verdict: good

### episode
Not captured: the demo profile Arjun Mehta has no episode link on /profiles.
Path: `/episodes/$episodeId`. Page height: not captured.
Signs:
- Three equal stat tiles in a row (modules/episodes/components/episode-view.tsx:52-60)
- Arbitrary offset `-left-[1.95rem]` on the timeline dot (episode-view.tsx:73)
- The Measured once list and the timeline have no row cap (episode-view.tsx:68-93, :163-202)
- Six sections plus settings: summary, stats, Timeline, Repeated markers, Studies, Measured once (episode-view.tsx:44-206, modules/episodes/containers/episode-container.tsx)
Verdict: dense (from source). More than 5 sections. No list is capped above 10 by design, but Measured once can pass 10 rows with real data.
Remove, merge or move:
- Merge "Since the episode started" into the repeated-marker rows: done. One row per marker with every value, one status badge and the direction word (episode-view.tsx:100-129). The sparkline is gone
- Remove the "N values" caption: done
- Remove the "Repeated markers" description: done (config/messages/en/episodes.ts:52-55)
- Remove "Talk to your doctor about them." from the Measured once description: done (episodes.ts:64)
- Repeated markers past the first 6 behind "Show all": done (`CappedList first={6}`, episode-view.tsx:103)

### share
Not captured: the page needs a share token.
Path: `/share/$token`. Page height: not captured.
Signs:
- Renders the export body, so every export sign applies: the tables wider than a phone, mid-word breaks, Findings with no cap, 14 Markers rows before "Show all" (modules/reports/containers/shared-report-container.tsx:35-45, modules/reports/components/report-export.tsx:41, :99, :212)
- Generated date still comes from `toLocaleDateString`, a different path from the export page (shared-report-container.tsx:40)
Verdict: too dense (from source). Same reason as export.
Remove, merge or move:
- Remove the Printer icon button: done (report-export.tsx:222-229 has Download PDF only)
- Merge the end-date notice into the document header next to the actions: done (report-export.tsx:231, a muted line under the PDF hint)
- Markers table categories behind "Show all" on screen, print keeps every row: done (report-export.tsx:212)
