# MEDI-203 direction: one look for the whole web app

Written in the unslop format (unslop by Damir Sokolovsky, [@heydamir](https://x.com/heydamir), CC BY 4.0). The rules of the card win over unslop: the radius scale stays 12, 16 and 24 px, the control layer stays, and the tokens and fonts in `docs/DESIGN.md` stay unless Yash approves an option below.

## The five lines

- **Product.** MediWise reads a person's lab reports, says in plain words which values need attention, and follows each value across reports for them and their family.
- **Character.** Steady, plain-spoken, careful.
- **World.** A printed lab report in a paper folder on a kitchen table: warm off-white paper, black type, a reference range column, and one teal pen mark next to the value that matters.
- **Moments.** Two, and only where the data is: (1) the range bar, the value placed on its lab range and on the calibrated range, drawn large on the marker page and small in rows; (2) the trend line of one marker across reports, on its optimal band. The score ring stays the one figure on the report.
- **Signature.** The reading line from the logo: a short teal tick that marks where a value sits. It shows on the range bar, on the last point of a trend, and nowhere else.

## What this means on every screen

1. **One job per screen, above the fold.** Home answers "what needs me now". The report answers "how did this report go". The marker answers "where does this value sit and where is it going". Everything else is one tap away, never removed.
2. **Three items, then "Show all".** A list on an overview screen shows its first three items. The full list is one tap away on the same screen or on its own page. Counts stay visible in the section title.
3. **One status signal per row.** A row shows status once: the dot and the word in the badge. The coloured stripe on the left and the second "Worsening" badge go. Direction ("up 27 since 9 Mar 2024") becomes quiet text after the date.
4. **Quiet chrome.** No colour wash behind the page (option C1). The sidebar, the header and the tab bar stay neutral. Teal marks the primary action, the active nav item and the signature tick only.
5. **Titles name the place.** "Home", the report name, the marker name. No greeting headline (option C3).
6. **Disclaimer once.** The footer carries "MediWise is for information. Ask your doctor before you act on this." Section bodies do not repeat it. Where a section must carry it by law or by an earlier decision, it is one muted line at the end of the section.
7. **Copy.** STE rules from `.claude/rules/copy.md`. Section descriptions that repeat the title go. Labels are short. Hindi changes in the same commit as English.
8. **Spacing.** 4 px grid. Rows 56 px with a 12 px inner gap on a phone, 48 px on desktop. 40 px between sections on desktop, 32 px on a phone.
9. **Type.** Inter for the UI, JetBrains Mono for values, Instrument Serif for the one page title. Weights 400 and 500, 600 only for the wordmark. No uppercase tracked labels.
10. **Motion.** Colour and surface steps on hover, 150 ms, the token easing. The mascot keeps its states, the idle breathing loop stops (it is not live).

## What stays

- Every feature, every section, every route. Nothing is invented, nothing is deleted.
- The radius scale 12, 16, 24. The control layer. The token values. The fonts.
- The glass on the frame (top bar, tab bar, sign-in card), solid surfaces on results.

## Choices for Yash

These have more than one good answer. Each option is a screenshot in `options/` (source: `options/options.html`). The mockups show the recommended option.

| Id | Choice | Options | Recommended |
| - | - | - | - |
| C1 | The colour wash behind the shell and the auth pages | A: keep it ([light](options/c1-a.png), [dark](options/c1-a-dark.png)). B: plain paper ([light](options/c1-b.png), [dark](options/c1-b-dark.png)). | B. A radial colour wash behind content is an unslop sign, and it shows on every page. |
| C2 | The Home "Needs attention" list | A: first 3 rows, then "Show all 14" ([png](options/c2-a.png)). B: a status line (6 risk, 8 watch, 8 worsening) above the first 3 rows ([png](options/c2-b.png)). C: grouped by status, collapsed ([png](options/c2-c.png)). | A. The summary card above it already shows the counts. |
| C3 | The Home title | A: "Home" ([png](options/c3-a.png)). B: the profile name ([png](options/c3-b.png)). C: keep the greeting ([png](options/c3-c.png)). | A. The phone header already shows the profile name, so B shows it twice. C is a greeting headline. |
| C4 | The top of the report page | A: ring and verdict side by side in one card ([png](options/c4-a.png)). B: the verdict leads, a small ring on the right ([png](options/c4-b.png)). | B. The verdict is the answer, the ring supports it. |
| C5 | Token option, not applied before approval: the dark page background one step deeper (`background` oklch 0.205 to 0.18, `sidebar` 0.185 to 0.165) | A: keep ([png](options/c5-a.png)). B: deeper ([png](options/c5-b.png)). | A. The cards already separate, and B needs a new contrast check on every glass tint. |
| C6 | The Trends filters (21 chips in four rows today) | A: one Filter button, the filters in a sheet ([png](options/c6-a.png)). B: body systems in one scrolling row, sort and direction in a sheet ([png](options/c6-b.png)). | A on a phone, B on desktop. |
