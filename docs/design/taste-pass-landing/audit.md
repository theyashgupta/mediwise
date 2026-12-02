# MEDI-206 audit: the landing page

Phase 1 of the landing taste pass. Method: the unslop sign list (`references/signs.md` of unslop by Damir Sokolovsky, @heydamir, CC BY 4.0) on the production build of 2026-12-02 (`main` at 383f914), served with gzip as Cloudflare Pages serves it. Paths are relative to `apps/landing/src`. Direction: [direction.md](direction.md).

## Captures

Full page, reduced motion, so every section shows its final frame.

| Page | 390 px | 1280 px | Height at 390 and 1280 px |
| - | - | - | - |
| `/` | [light](pages/before-en-light-390.jpg), [dark](pages/before-en-dark-390.jpg) | [light](pages/before-en-light-1280.jpg), [dark](pages/before-en-dark-1280.jpg) | 11,970 px, 6,851 px |
| `/hi` | [light](pages/before-hi-light-390.jpg), [dark](pages/before-hi-dark-390.jpg) | [light](pages/before-hi-light-1280.jpg), [dark](pages/before-hi-dark-1280.jpg) | 11,578 px, 6,781 px |

## Why `/hi` scores about 20 points less than `/`

**Cause: on a phone, the LCP element of `/hi` is the hero phone image. On `/` it is the hero paragraph.** The Devanagari font is a smaller, second cost.

At the Lighthouse phone size (412 x 823 px), the Hindi paragraph wraps to 104 px against 156 px in English, so the phone sits 30 px higher. The visible part of the phone image (48,120 px²) is then larger than any text block (headline 42,311 px², paragraph 39,520 px²), and Chrome picks the image. On `/` the paragraph (59,280 px²) is larger than the image (39,827 px²). Lighthouse simulates the text paint at first contentful paint, but the image paint at about 4.4 s, so `/hi` loses most of the LCP score.

Proof. Lighthouse 13.6, mobile, simulated throttling, one Chrome, the builds served side by side and run in turns. The machine had a load average of 4 to 5 from a second session, so TBT moves between runs. LCP does not.

| Build of `/hi` | Performance (3 runs) | LCP | LCP element |
| - | - | - | - |
| Today | 72, 82, 84 | 4.43 s in each run | phone image |
| Today, second round | 52, 57, 73 | 4.47 to 5.06 s | phone image |
| A: no preload of the Devanagari font | 65, 65, 70 | 4.59 to 4.77 s | phone image |
| B: system Devanagari font, no web font | 59, 75, 80 | 3.93 to 4.00 s | phone image |
| C: today's font, phone moved below the first phone screen | 84, 87, 100 | 1.16 to 1.26 s | Hindi headline |
| `/` today, for reference | 87, 96, 100 | 0.96 to 1.57 s | English paragraph |

- C is the fix: when the image is not in the first phone screen, `/hi` scores like `/`. A test can hold it: at 412 x 823 px the first LCP entry on `/` and `/hi` is text.
- The font is real but small. `/hi` preloads `Noto Sans Devanagari` (120,411 bytes, the full variable font, high priority) next to the hero image. Without any web font (B) the image LCP is 0.5 s earlier, but the image stays the LCP element. Turning off the preload alone (A) changes nothing measurable.
- Phase 3 does both: the layout of choice L9 and `preload: false` on the Devanagari font (same font, same look). The CI budget of 75 does not change.

## JavaScript budget

First load today: 148,700 bytes of the 150,000 byte limit (the card). The pass must remove more than it adds. Candidates, measured gzip sizes of today's chunks:

- The FAQ accordion: `radix-ui` Accordion and its chunk, 11,283 bytes. A native `<details>` shows the same CMS text with no JavaScript.
- `NumberTicker`, `formatTicker` and the count-up observer in `components/motion.tsx`, used only by the numbers band (L5).
- `loopVignettes` hover replay in `components/motion.tsx`, if L4 B drops the hover loop on the compact drawings.
- The marquee needs no JavaScript today, so L6 changes no bytes.

## Sections

Verdicts: **keep** (no change), **quiet** (same content, less decoration), **merge** (content moves into another section), **remove** (repeated or decorative only). Items Yash picked in November (rule 1 of the card) get a keep and a change option in phase 2 and are marked "choice".

### Shared parts

Signs:
- Uppercase mono label with wide tracking above every heading: "HOW IT WORKS", "COMPARE", "FEATURES", "PRICING", "FAQ" (components/section-header.tsx:19, config/messages/en/*.ts eyebrow)
- Section titles at weight 600 with tight tracking, the template default (components/section-header.tsx:20, sections/trust.tsx:20, sections/footer.tsx:19, sections/marquee.tsx:53)
- Every section reveals with a fade and rise on scroll, also sections that hold only text (`data-reveal` in components/section-header.tsx:18, sections/pricing.tsx:25, sections/footer.tsx:16)
- Four section backgrounds in a row (paper, teal band, card band, sidebar band), so the page reads as stacked template blocks (sections/numbers.tsx:14, sections/marquee.tsx:50, sections/trust.tsx:16, sections/faq.tsx:9)

Verdict: quiet. One shared title style (Inter 500), no label above it, reveal only on the hero entrance.

### Navigation
Path: sections/nav.tsx.
Signs:
- A 1 px teal scroll progress line under the bar, decoration on every scroll (sections/nav.tsx:20, app/globals.css:715-730)
- The glass bar (`backdrop-blur` on a 56 px bar) is not full screen, so rule 7 does not apply. It stays.

Verdict: quiet. The progress line goes.

### Hero
Path: sections/hero.tsx.
Signs:
- Three drifting colour blobs behind the hero, two ambient washes and one teal glow (sections/hero.tsx:92-94, app/globals.css:184-218). Sign 5 of the card.
- Uppercase mono eyebrow "FOR EVERY LAB REPORT YOU GET" above the headline (sections/hero.tsx:145)
- Headline ends with a period, "Your lab report, explained marker by marker." and the Hindi danda (config/messages/en/hero.ts:3, config/messages/hi/hero.ts)
- Lab glassware in seven pieces around the whole hero, each floating on a loop, with waves, a rising level and a drip that repeat every 3 to 12 s (sections/hero.tsx:45-87, app/globals.css:235-420). Choice L1 (MEDI-185).
- A marker trend line with three floating marker chips (Vitamin B12, LDL cholesterol, Urine albumin) on one rising line. Three unrelated markers on one trend say nothing true, and the chips only show from 1280 px (sections/hero.tsx:100-131)
- A stat row under the hero ("20 files", "137 markers", "5 file types") that repeats in the teal band below, and 137 shows a third time in the marquee title (sections/hero.tsx:135-140, 180-190). Sign 3 of the card. Choice L5.
- A Pause motion button under the phone, a second one at the marquee (sections/hero.tsx:174, sections/marquee.tsx:58)
- An info icon before the disclaimer line (sections/hero.tsx:165)
- The phone shows the bottom of the report screen as an empty "Linked reports" form with blank selects (public/screens/report-*.webp). Choice L8.
- `/hi` shows the English app screens in both phones (components/phone.tsx:33). Not changed in this card: new Hindi captures need the web app on `mediwise-dev`. Listed as a residual.
- On a phone, the hero image is the LCP element on `/hi` (see above). Choice L9.

Verdict: quiet. Blobs, eyebrow, trend line, chips, info icon and the trailing period go. The stat row stays as the one place for the catalog facts (L5). The headline, body, actions, price line and disclaimer stay word for word. The disclaimer stays in the hero and the footer, because `docs/PRODUCT.md` says to always show it.

### How it works
Path: sections/how-it-works.tsx, sections/story-stepper.tsx.
Signs:
- Eyebrow "HOW IT WORKS" above the title (sections/how-it-works.tsx:27)
- "Step 1" to "Step 6" in teal mono on every step, so six accent labels compete with the active step (sections/story-stepper.tsx:85)
- The phone turns on the Y axis in 3D on every advance, every 4.5 s (sections/story-stepper.tsx:61-62, app/globals.css:652-678)
- Step titles at 600 with tight tracking (sections/story-stepper.tsx:86)
- The phone frame is a black bezel in a silver rim with side buttons and a Dynamic Island (app/globals.css:581-650). It meets rule 2 and stays.

Verdict: choice L2 (MEDI-184, MEDI-187). The recommended change keeps the phone, the six steps, the auto-advance, the progress bar and the copy, and drops the 3D turn and the teal labels.

### Numbers
Path: sections/numbers.tsx.
Signs:
- A full-width teal band with four large numbers, the loudest block on the page, between two quiet sections (sections/numbers.tsx:14)
- The numbers count up on scroll (sections/numbers.tsx:27, components/motion.tsx:217-280)
- Each number shows elsewhere too: 137 in the hero row and the marquee title, ₹29.95 in the hero price line, the compare table and pricing (sections/numbers.tsx:9-12)

Verdict: merge (choice L5). Patterns (15) and sources (86) move into the hero row. The lowest price already shows three times and leaves this row.

### Compare
Path: sections/comparison.tsx.
Signs:
- Eyebrow "COMPARE" (sections/comparison.tsx:26)
- The no marks are red (`text-destructive`), so a lab PDF reads as an error, not as less (sections/comparison.tsx:76)
- The lab PDF column is set in mono, a typewriter look for words that are not values (sections/comparison.tsx:41, 71)
- The MediWise column has a teal tint, a teal border and a teal title, three accents on one column (sections/comparison.tsx:48, 84)
- Uppercase tracked cell labels on a phone (sections/comparison.tsx:19)

Verdict: choice L3 (MEDI-189). The recommended change keeps the rows, the words and the yes and no marks, and makes the no mark muted, the PDF column Inter, and the MediWise column a hairline frame.

### Features
Path: sections/features.tsx, components/vignettes.tsx.
Signs:
- Eyebrow "FEATURES" (sections/features.tsx:50)
- Eight cards of equal size in a 4 by 2 grid, each with the same kind of drawing (the doctor and one object) (sections/features.tsx:51-66). Sign 4 of the card.
- On a phone the eight drawings stack at full width, 3,145 px of the 11,970 px page
- Each drawing replays on mouse hover after a 900 ms rest (components/motion.tsx:141-164)

Verdict: choice L4 (MEDI-186). The recommended change keeps all eight drawings and texts, with two lead items large and six compact.

### Marker marquee
Path: sections/marquee.tsx.
Signs:
- Two rows that scroll sideways for ever (90 s and 105 s loops), so a reader cannot read a name that moves (sections/marquee.tsx:62-71)
- A dot in one of five chart colours on every chip, colour that means only "category" (sections/marquee.tsx:8, 38)
- Uppercase mono category labels with wide tracking (sections/marquee.tsx:29)
- Every name in a pill (sections/marquee.tsx:36)
- A second Pause motion button (sections/marquee.tsx:58)

Verdict: choice L6. The recommended change shows the same names from the engine catalog as a still list by category.

### Trust
Path: sections/trust.tsx.
Signs:
- Teal icons, so five more accent marks on the page (sections/trust.tsx:27)
- Titles at 600 (sections/trust.tsx:20, 29)

Verdict: quiet. Icons take the muted text colour. The text comes from the message files and stays.

### Pricing
Path: sections/pricing.tsx.
Signs:
- Eyebrow "PRICING" (sections/pricing.tsx:16)
- Three equal pack cards, the template pricing row (sections/pricing.tsx:19-50)
- A teal pill badge "Lowest price per report" plus a teal border and ring on the same card (sections/pricing.tsx:29, 35)
- Prices come from `payments.config.ts` through `lib/facts.ts` and stay.

Verdict: choice L7. Quiet in both options.

### FAQ
Path: sections/faq.tsx, components/faq-list.tsx.
Signs:
- Eyebrow "FAQ" (sections/faq.tsx:11)
- A client-side Radix accordion for static text, 11,283 bytes of JavaScript (components/faq-list.tsx:4)
- The questions and answers come from the CMS snapshot (`content/<locale>.json`). Rule 4: the text stays.

Verdict: quiet. Same layout, native `<details>`, same text.

### Final call to action
Path: sections/footer.tsx (FinalCta).
Signs:
- A bordered card around a centred block, one more box on a page of boxes (sections/footer.tsx:16)
- Headline ends with a period, "Know what your next lab report says." (config/messages/en/site.ts:30)
- Title at 600 with tight tracking (sections/footer.tsx:19)

Verdict: quiet. No card, no period, same actions.

### Footer
Path: sections/footer.tsx (Footer).
Signs: none. The disclaimer and "Screens show sample data." stay.

Verdict: keep.

### Security page
Path: sections/security.tsx, `app/(en)/security`, `app/(hi)/hi/security`.
Signs: none in the layout. The text is from the CMS (rule 4).

Verdict: keep. It takes the shared title style only.

## Residuals found in the audit

- `/hi` shows English app screens in both phones. New Hindi captures need the web app and the demo account on `mediwise-dev`. Not in this card.
- `next build` printed a security advisory for Next.js 16.4.4 on 2026-12-02. Not in this card.

## Results after phase 3

Measured on 2026-12-02 on the 8 GB Mac with a second card running. CI is the judge for Lighthouse.

| Measure | Before | After |
|---|---|---|
| Landing first load JavaScript (gzip, `scripts/bundle-size.mjs` rule) | 148,696 bytes | 139,278 bytes |
| LCP element on `/hi` at 412x823 | phone image | headline |
| LCP element on `/` at 412x823 | paragraph | paragraph |
| Phone image top on `/hi` at 412x823 | inside the first screen | 891 px, below the first screen |
| Lighthouse `/` (performance, LCP, TBT) | 87 to 100, 1.0 to 1.6 s, 80 to 520 ms (3 runs) | 83, 1.3 s, 660 ms (1 run) |
| Lighthouse `/hi` (performance, LCP, TBT) | 67 to 82, 4.5 to 4.7 s, 170 to 640 ms (3 runs) | 79, 1.0 s, 950 ms (1 run) |
| Load average during the after run | 4 to 5 | 6.7 |

The LCP fix is structural: on a phone the facts row comes before the phone, so the image is not in the first screen. TBT changes with the machine load, so a single local run does not measure it. `apps/e2e/perf/landing-lcp.spec.ts` keeps the LCP element in the hero text on `/` and `/hi`.

The after captures are in `pages/after-*.jpg`, next to the `before-*.jpg` pairs.
