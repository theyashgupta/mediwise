# MEDI-206 direction: the landing page

The landing uses the direction that Yash approved for the web app in MEDI-203: [../taste-pass/direction.md](../taste-pass/direction.md). Product, character (steady, plain-spoken, careful), world (a printed lab report in a paper folder, one teal pen mark) and signature (the teal reading tick) do not change. This file adds only what that direction means for the landing.

## Landing

1. **One bright element per screen.** The hero carries the colour: the real report screen in the iPhone and the lab glassware (as Yash picks in L1). Everything around it is paper, ink and hairlines. No colour wash, no glow, no teal band.
2. **Each fact once.** A number shows in one place only. The catalog counts (markers, patterns, sources, files) sit in one quiet row under the hero. Prices show in the hero line and in Pricing. Nothing counts up.
3. **Titles carry the section.** No uppercase label above a heading. The heading names the section in plain words.
4. **The moments are the product.** The phone screens (hero and How it works) and the compare table are the content people remember. The feature drawings support them and do not compete (L4).
5. **Quiet type.** Instrument Serif for the hero headline only (Noto Sans Devanagari on `/hi`). Section titles in Inter 500, not 600. Mono only for values and prices, never for labels or a fake typewriter column.
6. **Motion that explains.** The How it works stepper keeps its auto-advance, because the steps are a sequence. Loops that explain nothing stop: the blobs, the floating glassware (L1), the marquee (L5), the count-up. One Pause motion control is left, next to the stepper.
7. **Speed is design.** The pass removes more JavaScript than it adds. Static HTML wins over a client component when both show the same thing (FAQ with `<details>`, numbers without a ticker).
8. **Signature.** The teal reading tick marks the one value that matters in the hero row and the MediWise column of the compare table. Nowhere else.

The radius scale (12, 16, 24 px), the tokens and the fonts in `docs/DESIGN.md` stay. FAQ, security and legal text from the CMS stay word for word. English and Hindi change together.
