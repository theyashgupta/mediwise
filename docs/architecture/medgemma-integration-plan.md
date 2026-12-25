# MedGemma integration plan (MEDI-238)

Status: design, except phase P2. The printed-line check is in `packages/engine`. It is **NOT READY TO CONNECT**: see 12.1. Written 2026-12-25 on `origin/main` `22a5737a`.

Three inputs govern this plan. When they differ, the later one wins:

1. The design brief (`design.md`).
2. Addition 1 (`design-addition-cost.md`): the aim is a lower Claude cost per report. MedGemma is reader 1 and Claude is the fallback, in a chain of adapters.
3. Addition 2 (`design-addition-on-device-free-tier.md`): no hosted MedGemma. MedGemma runs only on the phone, as an optional download for high-end phones, and gives a free tier.

## 1. One screen

| | Free tier: read on this phone | Paid: read with Claude |
| --- | --- | --- |
| Who gets it | iPhone 16 Pro and newer Pro, Android phones that pass the device rule, after a 4.7 GB download | Everyone: web, other phones, and phone users who choose it |
| Reader | MedGemma 2 E4B on the phone. Claude only as a fallback | Claude Haiku 5.5 |
| What the user gets | Every value, the score, the engine verdict, "move first" and follow-ups | All of the free tier, plus the Claude narrative, findings, doctor questions and 5 assistant questions |
| Claude cost to us per report | **0** | **about 0.24 US cents** for a typical English text PDF. Range 0.17 to 1.5 cents. Plus 0.15 to 2.7 cents if the user asks 5 assistant questions |
| Price to the user | Free (inside the daily limit of 5 reads) | 1 credit (₹49 for 1, ₹199 for 5, ₹599 for 20) |

**Plain facts behind the table:**

- **Claude is already cheap per report.** A typical read costs about a quarter of a US cent. Extraction, the step MedGemma can take over, is about a third of that: **median 0.08 cents**.
- **MedGemma saves only about 0.08 cents on a paid report.** Its value is the free tier: a report that costs us no Claude at all, for owners of high-end phones.
- **The assistant can cost more than the read.** Six real questions on dev cost 0.38 cents on average. Section 5 ranks the cheaper-Claude levers. They help every user, with or without the phone model.
- **Hosted MedGemma is out:** a GPU server has a fixed monthly cost of about $500. It pays back only above about 630,000 reports a month.

**The chain, per device:**

```
iPhone 16 Pro (model installed), text-layer PDF:
  phone: MedGemma reads -> phone checks -> upload PDF + rows
  API:   reader 1 "phone" adapter checks the rows against its own pdftotext of the PDF
         pass -> engine -> report (free)
         fail -> reader 2 "claude" adapter reads the same PDF (allowance or 1 credit, never silent)

Web, other phones, photos, scans:
  API:   reader 1 "claude" adapter -> engine -> report (1 credit)
```

**Device rule:** iOS 18 or newer on an allowlisted model: iPhone 16 Pro, 16 Pro Max, 17 Pro, 17 Pro Max and Air. A new model joins after one bench run. Android: 12 GB of RAM or more, an allowlisted flagship chip, and a GPU that the runtime accepts. A phone that fails the rule never sees the offer.

**Steps that move to the phone:** extraction only, for text-layer PDFs. Classification, Sonnet name mapping, narrative, findings and the assistant stay on Claude. The free tier skips them (section 4).

**Next step:** phase 0, one test build on Yash's iPhone 16 Pro that measures speed, memory, heat and battery by itself (section 11). Our numbers predict a GO WITH A ROW CAP: typical reports on the phone, very large ones on Claude.

## 2. The delusional block

**Tame ceiling.** "Run MedGemma somewhere and save a bit on extraction." That saves 0.08 cents a report and adds a GPU bill or a fragile phone path.

**Target.** A report at **0 Claude cents** for every user with an eligible phone, and a lower Claude cost for every other user. No hosted model. No new monthly fixed cost.

**Hard invariant.** No value that MedGemma read reaches a user unless the API found it on its printed line in the API's own text of the PDF. The phone is never trusted.

**Proof bar.** A mutation test of 3,000 or more wrong rows with 0 passes. A replay of every stored MedGemma answer in which every invented row fails. A phase 0 run on a real iPhone 16 Pro that meets the numbers of section 11.

**Honest floor.** If phase 0 fails, the verified win is the cheaper-Claude work of section 5 and the printed-line check on Claude reads. Both help every user. The plan never lowers a phase 0 bar to reach a "go".

## 3. Claude cost per report today, per step

Sources: the token counts of the MEDI-215 eval (`docs/research/medgemma-2-results/claude-*.json`), priced with the live Anthropic prices (section 17), and the costs that `docs/DECISIONS.md` and `docs/research/assistant.md` record.

**Stored spend data was not available to this card.** The dev `jobs` table has 0 rows. The retention job deletes finished jobs after 30 days (`retention.service.ts`). The production database URL is empty in the vault. Phase P1 reads the real numbers from production.

| Step | Model | Cost per report (US cents) | Basis |
| --- | --- | --- | --- |
| Classification | Haiku 5.5 | about 0.02 to 0.07 | **Estimate from code**: one call, up to 1,000 characters of each page. Not measured |
| Extraction | Haiku 5.5 | 0.05 to 0.29, **median 0.08** (text PDFs), 0.09 (images) | **Measured**: 11 eval reads. Output tokens are 63 % to 77 % of the cost |
| Name mapping | Sonnet 5.5 | 0 when every name matches an alias. About 0.1 to 0.9 when it runs | **Estimate from code**: the prompt holds the 137-entry catalog, about 2,000 tokens, at Sonnet prices. How often it runs is not measured |
| Narrative, English | Haiku 5.5 | 0.05 to 0.14, median 0.08 (cold cache). 0.02 to 0.04 with a warm cache | **Measured**: 8 eval reads |
| Narrative, Hindi | Haiku 5.5 | adds 0.02 to 0.08 | **Measured**: 8 eval reads |
| Findings | Haiku 5.5 | about 0.06 | `DECISIONS.md` (MEDI-29) |
| Study pages from a scan | Sonnet 5.5 | about 0.9 per page | `DECISIONS.md` (MEDI-28). Only reports with scanned study pages |
| Assistant, per question | Haiku 5.5 | 0.03 warm, 0.17 cold, 0.86 worst case (eval). Dev, 6 real questions: mean 0.38, median 0.54 | `docs/research/assistant.md`, dev `assistant_questions` |

**A typical read** (English text PDF, every name matches an alias): 0.02 + 0.08 + 0.08 + 0.06 = **about 0.24 cents**. A large report with 20 alias misses and a cold cache: about 1.5 cents. The code stops a read at $0.06 (`DECISIONS.md`, MEDI-26).

**Extraction is a small part.** It is about a third of a typical read and less than one assistant question on dev.

## 4. The two tiers

### 4.1 What the free tier gives (question A)

**Pick: phone extraction plus engine text, with 0 Claude cost.**

| Step | Free tier | Paid tier |
| --- | --- | --- |
| Classification | Not run. The phone path accepts text-layer PDFs only, and the API keeps no file (section 8) | Haiku, as today |
| Extraction | MedGemma on the phone, checked by the API | Haiku, as today |
| Name mapping | Aliases only. A name with no alias shows as "not in the MediWise list". No Sonnet call | Aliases, then Sonnet |
| Engine (score, verdict, move first, follow-ups) | Yes. The engine is pure TypeScript and costs nothing | Yes |
| Narrative, findings, doctor questions | No. The report page uses the engine text, as it does today when the narrative fails | Yes |
| Assistant | No. The user can add Claude to the report for 1 credit | 5 questions |

**Claude cost to us per report:** free tier **0**. "Add Claude" on a phone report: narrative plus findings plus mapping of the alias misses, about 0.14 to 1.0 cents. Paid tier: about 0.24 cents typical (section 3).

**Gap to measure:** the alias miss rate on real reports decides how many free-tier names show as "not in the list". Phase P1 counts it from `eval:mapping` (no Claude call).

### 4.2 Who pays when a phone read falls back (question B)

**Pick: we absorb 3 fallbacks for each user each month. After that, the app asks the user to spend 1 credit. It never debits a credit without a yes.**

- A fallback costs us one Claude read without narrative: about 0.1 to 0.4 cents. Three a month cost at most about 1.2 cents for each user.
- The cap bounds abuse: a user who fails phone reads on purpose gets at most 3 free Claude reads a month.
- The fallback gives the free-tier result (values and engine text). The narrative still needs a credit, so the two tiers stay the same.
- The user agrees to the fallback rule once, when the user turns on the phone reader. The setup screen states the rule.

## 5. Cheaper Claude for every user (addition 1 D, addition 2 F)

These levers help every user, and they are the only saving for web users. Prices are from the live Anthropic pricing page (section 17).

| Lever | Fact from the docs | Saving per report | Cost or risk | Pick |
| --- | --- | --- | --- | --- |
| Measure production per step first (P1) | `jobs.usage` keeps each step for 30 days | None, but it replaces two estimates of section 3 | Needs the production URL in the vault | **1st** |
| Grow the alias list from Sonnet answers | Mapping runs only on alias misses (`mapMarkers`) | Up to 0.1 to 0.9 cents on each report with misses, and better free-tier names | A review of each `suggested` mapping before it becomes an alias | **2nd** |
| Warm cache for the assistant | Cache reads are 0.1x on Haiku 5.5. Dev questions cost 0.38 cents against 0.03 warm in the eval | Up to about 0.3 cents a question, up to 1.5 cents a report | Find why dev questions are cold or large first | **3rd** |
| 1-hour cache for the narrative and extraction prompts | 1-hour write 2x, read 0.1x. Pays back from the 3rd request in the hour | Narrative 0.08 to about 0.04 cents when 3 or more reads start each hour | Costs more below 3 reads an hour | After P1 shows the traffic |
| Batch API | 50 % off input and output. Most batches end within 1 hour, up to 24 hours. Not eligible for zero data retention. Results kept 29 days | Half of a re-read, an eval or a backfill | A user waits for a live read, so batch fits only `db:reread-reports`, evals and backfills | Use for those jobs only |
| Haiku for name mapping | Haiku 5.5 input is 20x cheaper than Sonnet 5.5 | Up to 0.9 cents | `DECISIONS.md`: Haiku mapped "HDL/LDL" to the wrong ratio. A decision change for Yash | No, unless an eval passes |
| Fewer retries | Narrative passed first try 24 of 24. Findings 11 of 15 | About 0.02 cents | Low | Not worth a card |

**No single lever gives most of the saving.** The two largest unknowns are the alias miss rate and the cold assistant questions. P1 measures both before any lever card starts.

## 6. Where MedGemma runs

| Place | Cost | Verdict |
| --- | --- | --- |
| The user's phone, optional download | 0 compute. The download is the only cost (section 10.3) | **Pick** |
| Hosted GPU, always on | Cheapest L4 about $504 to $516 a month. Break-even against extraction (0.08 cents): about 630,000 reports a month. Against a whole read (0.24 cents): about 210,000 | Out: fixed monthly cost |
| Serverless GPU | L4 about $0.0002 a second plus cold starts that load a multi-GB model | Out: same reason, and the user waits for the cold start |
| Web | No phone model. The chain has one reader: Claude | Claude only |

## 7. The chain of readers

### 7.1 Patterns that we copy

| Pattern or product | What we copy | Why |
| --- | --- | --- |
| Chain of Responsibility (refactoring.guru) | An ordered list of handlers. Each one handles the request or passes it on | A new model is one adapter and one line in the order |
| Adapter (refactoring.guru) | Each model sits behind one `Reader` interface and returns `compactReportSchema` rows | Callers do not change when a model changes |
| LiteLLM Router | An ordered fallback list, and a log of each attempted fallback (`attempted_fallbacks`) | Gives the fallback rate per step |
| Portkey guardrails | A fallback when the output fails a check, not only on an HTTP error | Most gateways fall back on errors only. Our main failure is a wrong value |
| LiteLLM cooldown | Stop calling a failing deployment for a time | After 3 failed phone reads in a row, the app stops the offer for 7 days (counted from `reports.phone_outcome`) |

We do not add a gateway product. The chain is about 40 lines in the extraction module.

### 7.2 The interface

```ts
type ReadInput = { reportId: string; pages: ReportPage[]; phoneRead?: PhoneRead };

type ReadOutcome =
  | { ok: true; extraction: CompactReport; reader: ReaderName }
  | { ok: false; reader: ReaderName; reason: FallbackReason };

type Reader = { name: ReaderName; read: (input: ReadInput, usage: ReportUsage) => Promise<ReadOutcome> };
```

Chain order lives in one function of `extraction.chain.ts`. It is the only place that knows the order:

```ts
/** Leave Claude out when the free fallbacks of the month are used, so a fallback is never silent. */
export function readerOrder(phoneRead: PhoneRead | undefined, freeFallbackLeft: boolean): Reader[] {
  if (!phoneRead) return [claudeReader];
  return freeFallbackLeft ? [phoneReader, claudeReader] : [phoneReader];
}
```

The `phoneReader` adapter does not run a model. The phone already ran it. The adapter checks the rows that the phone sent against the API's own text of the PDF. When the request has no phone read, it answers `not_offered` at once.

### 7.3 Failure conditions

Each condition is one named rule with one test. Every attempt, pass or fail, goes into `jobs.usage.readers` as `{ reader, ok, reason, ms }` for debugging, which the retention job deletes after 30 days. The kept record is on the report: `reports.phone_outcome` and `reports.phone_fallback_reason` (section 9). The fallback rate per step, the monthly allowance, the cooldown and the kill rule are counts over those two columns.

| Reason | Where it is found | Rule |
| --- | --- | --- |
| `not_offered` | API | No phone read in the request: web, an ineligible phone, model not installed |
| `weak_input` | Phone, before the read | A page gives no text items (photo, scan), the text holds Devanagari characters (U+0900 to U+097F), or the count of candidate result lines is over the row cap of P0. MEDI-215: 7 invented values on images. The phone sends these reports to the Claude offer before any read |
| `low_memory` | Phone | Free memory under the load bar of section 11, or the model load fails |
| `timeout` | Phone | The read takes over 300 s, or the app goes to the background |
| `invalid_json` | Phone, then API | The answer does not parse, or fails `compactReportSchema` |
| `text_mismatch` | API | A row fails one of L1 to L7 against the API's `pdftotext` lines (section 8) |
| `low_coverage` | API | A line that starts with a catalog alias and holds a number backs no row (R2). This is the "low confidence" rule: the runtime gives no reliable token probabilities, and a missed row is the measurable sign of a weak read |
| `engine_rejects` | API | The engine rejects a value (unit not convertible, value outside the physical bounds) |
| `product_check` | API | The existing product checks of `readReport` fail |

A phone-side failure after the read (`low_memory`, `timeout`, `invalid_json`) still uploads the PDF with `{ failed: reason, ms }` under the rule of section 4.2. So every phone attempt reaches the server record.

**Never silent, step by step:**

1. The job computes `freeFallbackLeft` from the count of `reports.phone_outcome = 'fallback_free'` in the month, then `readerOrder()`.
2. With an allowance left, a failed phone read goes on to Claude. The report gets `phone_outcome = 'fallback_free'`.
3. With no allowance left, the chain has one reader. A failed check ends the job: the report gets status `failed`, `phone_outcome = 'failed'` and the reason. The API keeps the PDF.
4. The app shows "Read it with Claude for 1 credit?". "Use 1 credit" calls the existing `POST /reports/:id/retry`. For a phone report, `retryReport` debits 1 credit (a new rule) and requeues with `[claudeReader]`. The report gets `phone_outcome = 'fallback_paid'`. "Cancel" deletes the report and its PDF through the existing delete.

### 7.4 The chain spans two machines

1. The phone runs MedGemma and the cheap checks: JSON and schema, and L1 to L7 against the phone's own text. A failure here saves an upload of bad rows.
2. The phone gets its text from a pdf.js line builder in the web view (P6), the same code on both platforms. The plugin call is `read(lines)`. The server never trusts this text: it checks against its own `pdftotext`.
3. The phone uploads the PDF as today (`POST /reports`, signed upload) and sends the rows, or the failure reason, in the body of `POST /reports/:id/uploaded`.
4. The job runs the chain. Reader 1 checks the rows against the API's own text. On a fail, reader 2 reads the same file with Claude. No second upload.
5. The report records the outcome in `reports.phone_outcome`. The app shows "Read on this phone" or "Read with Claude".

### 7.5 What a fallback costs (addition 1 C)

- **Money:** a fallback costs one Claude read, the same as today. The phone read costs us nothing. So the chain never costs more than Claude alone, at any fallback rate.
- **Time:** the user waits for the phone read and then for the Claude read. Wait = phone time + fallback rate x (upload + Claude time). Claude extraction took 6.7 s in MEDI-215.
- **Kill rule:** the money never breaks even, so the kill rule is time and safety. Stop the phone reader when any of these is true over the first 200 phone reads of the beta:
  - the fallback rate is over 30 %,
  - the median phone read of a report is over 120 s,
  - one invented value passes the API check.

## 8. Safety invariant and trust boundary (question C and addition 1 E)

**Rule:** a value that MedGemma read reaches the user only after the API finds it on its printed line in the API's own `pdftotext -layout` text of the uploaded PDF.

### 8.1 What leaves the phone

**Pick: the PDF and the rows.** The API needs the PDF to make the check real.

- The phone uploads the PDF through the existing signed upload.
- The API runs `pdftotext -layout` on it (already in `readPages`), runs the check, runs the engine, stores the values encrypted as today, and keeps the history.
- **On the free tier the API deletes the PDF after the read.** It keeps the values, so it needs no classification step to remove identity pages.
- A paid read keeps the file as today.

The other option, rows only, makes the check consistency-only: a changed app could send made-up lines with made-up rows. We reject it.

### 8.2 The printed-line check

**NOT READY TO CONNECT: see 12.1.** Pure TypeScript in `packages/engine/src/printed-check.ts`, beside `printed-names.ts`. Same input gives the same output. The phone runs it on its own text. The API runs it on its own `pdftotext` text. Only the API result counts.

| Rule | Check | Catches |
| --- | --- | --- |
| L1 name | The normalized name is on the line, or on the line above plus the line (wrapped names). Normalization: NFKC, case, spaces, punctuation (`apps/api/src/eval/printed.ts`) | Globulin as GGT, urea as eGFR |
| L2 value | The value equals one token right of the name and outside the range. Decimal comma equals point. Text values match exactly after NFKC and case | 2.3 read as 2.6, a value from another row |
| L3 unit | A returned unit is a token of the line (case and micro sign ignored). A missing unit passes | A unit from another row |
| L4 range | The returned bounds are on the line in the same order. A missing range passes | A range from another row |
| L5 one owner | Each value token backs one row only. With two candidate tokens, the token must sit just before the returned unit | Two values on one line |
| L6 dates | `collectedAt` and `reportedAt` are printed on the first two pages on a labelled line. A date that reads both day-first and month-first needs `dateAmbiguous` | Copied or swapped dates |
| L7 lab name | The lab name is on page 1, else it is removed | A referrer as lab |
| R2 coverage | Every line that starts with a catalog alias and holds a number backs a row | A missed row (`low_coverage`) |

The model returns the measured 5-tuple `[name, value, unit, range, page]` and cites no line. The check finds the one line that passes L1 and L2.

#### 8.2.1 What the built check does beyond this plan

The built check is stricter than the table above. It rejects a line that it cannot read in full.

| Change | Rule in the code |
| --- | --- |
| Two values on one line | Each value needs its own unit |
| Two different values for one name and unit | The check rejects both, unless the lines are adjacent |
| A value such as `<5` | It has more conditions than a plain value |
| Panel names | A new optional input `panels`, one for each row. The check compares the specimen only (blood, urine, 24 hour urine, CSF, other fluid). **P5 must always send it** |
| Columns | A column header says which cell is the result. A previous, control, goal or reference cell is never the result |
| Sections | History, goal, control and reference-table sections hold no results |
| A header that the check does not understand | The rows of that table fail. The lines still need a row (R2) |
| Scale units | A read with no unit fails when the printed unit is a scale word, such as lakhs or 10^3 |
| Flags | A flag that the read keeps must be the printed flag |
| Names | A qualifier on the next line is part of the name, such as `1,25-Dihydroxy` or `Free` |
| Dates | Day first needs proof on the page. A two-digit-year number date backs nothing |
| Lab name | The lab name is at the top of page 1, else the check removes it |

### 8.3 The abuse case

A user sends invented rows to get a free report. The API rejects every row that is not on its printed line in the uploaded PDF (`text_mismatch`). The user can still make a fake PDF, but a Claude read of the same fake PDF gives the same values. The free tier costs us no Claude, so the abuse gains nothing beyond the 5 reads a day that every user has. The 3 absorbed fallbacks a month cap the Claude cost of failed reads on purpose.

**Eligibility is a client claim.** Anyone who copies the request can send rows with a real PDF from any device, or from the web, and get a free read. That costs revenue (a free read instead of a credit), not Claude spend. The daily limit of 5 reads bounds it. App Attest and Play Integrity can close it later. Not planned until the free tier shows such use.

### 8.4 What the user sees

| Case | Screen |
| --- | --- |
| Phone not eligible | No change. No offer |
| Model not installed | One card on the upload screen: the free-tier offer (section 10) |
| Read in progress | "Reading page 2 of 5 on this phone. Keep MediWise open." The read runs only in the foreground |
| Check passes on the API | Badge "Read on this phone". The engine text. A button "Add the Claude summary for 1 credit" |
| Check fails, allowance left | "MediWise could not check this report on this phone. MediWise read it with Claude. You have 2 free Claude reads left this month." |
| Check fails, no allowance left | "MediWise could not check this report on this phone. Read it with Claude for 1 credit?" Buttons: "Use 1 credit" and "Cancel". Cancel deletes the report and its PDF |
| Too large, Hindi or a photo (`weak_input`) | "The phone reader cannot read this report. Read it with Claude for 1 credit?" Nothing uploads before the yes |

### 8.5 Consent text (draft for the lawyer)

`docs/PRIVACY-NOTES.md` line 12: a new flow needs a policy edit, a new `policyVersion` and new checkbox text. The drafts follow `.claude/rules/copy.md`.

- **Turn on the phone reader:** "MediWise reads the report on this phone with a model from Google. Then MediWise sends the PDF and the values to the MediWise server. The server checks each value against the PDF, stores the values and deletes the PDF. If the check fails, MediWise reads the PDF with Anthropic's AI. You get 3 of these reads free each month. After that, MediWise asks you first."
- **Download:** "Download the reader? The file is 4.7 GB. Use Wi-Fi. You can stop the download and continue it later. You can delete the reader in Settings."
- **Add Claude:** "To write the summary, MediWise sends the values to Anthropic's AI. This uses 1 credit."

## 9. Code shape

API (copies `modules/shares`):

```
apps/api/src/modules/extraction/
  extraction.chain.ts        Reader type, the order line, runChain()
  extraction.phone-reader.ts adapter: checks phone rows against pdftotext lines
  extraction.claude-reader.ts adapter: wraps extractReport()
packages/engine/src/printed-check.ts      L1 to L7, R2 (pure)
packages/shared/src/phone-read.ts         phoneReadSchema (web and api)
apps/api/src/modules/reports/reports.schemas.ts  uploadedBodySchema = { phoneRead?: PhoneRead }
```

Route change: the existing `POST /reports/:id/uploaded` gets an optional JSON body. No new route, so the route snapshot keeps its count. Today's clients send no body: `uploadedBodySchema` accepts a missing or empty body, and a route test proves that the old call still answers 200.

```ts
.post("/:id/uploaded", validate("param", idParamsSchema), validate("json", uploadedBodySchema), async (c) =>
  c.json(await markReportUploaded(c.var.userId, c.req.valid("param").id, c.req.valid("json").phoneRead)),
)
```

Service:

```ts
export async function markReportUploaded(userId: string, id: string, phoneRead?: PhoneRead) {
  const report = await getReport(userId, id);
  if (report.status !== "draft") return report;
  await assertHealthDataConsent(userId);
  if (phoneRead) await assertPhoneReaderConsent(userId);
  await assertFilesComplete(userId, id);
  await repo.queueDraftReport(userId, id, phoneRead);
  return getReport(userId, id);
}
```

Chain:

```ts
/** Try each reader in order and log every attempt, so the fallback rate per step can be counted. */
export async function runChain(input: ReadInput, usage: ReportUsage, order: Reader[]) {
  for (const reader of order) {
    const started = Date.now();
    const outcome = await reader.read(input, usage);
    usage.readers.push({ reader: reader.name, ok: outcome.ok, reason: outcome.ok ? null : outcome.reason, ms: Date.now() - started });
    if (outcome.ok) return outcome;
  }
  throw new AppError(422, "MediWise could not check the values that this phone read.");
}
```

Test (copies `shares.routes.test.ts`, repo mocked):

```ts
const pages = [{ page: 2, text: "Eosinophils   2.3   %   2-6" }];

test("a phone row that is not on its printed line falls back to Claude", async () => {
  const outcome = await runChain(
    { reportId, pages, phoneRead: { rows: [["Eosinophils", 2.6, "%", "2-6", 2]] } },
    usage,
    [phoneReader, fakeClaudeReader],
  );
  expect(outcome.reader).toBe("claude");
  expect(usage.readers[0]).toMatchObject({ reader: "phone", ok: false, reason: "text_mismatch" });
});

test("with no free fallback left, a failed phone read stops and makes no Claude call", async () => {
  const order = readerOrder({ rows: [["Eosinophils", 2.6, "%", "2-6", 2]] }, false);
  await expect(runChain({ reportId, pages, phoneRead: { rows: [["Eosinophils", 2.6, "%", "2-6", 2]] } }, usage, order)).rejects.toThrow();
  expect(usage.readers.map((r) => r.reader)).toEqual(["phone"]);
});

test("a phone row on its printed line wins and makes no Claude call", async () => {
  const outcome = await runChain(
    { reportId, pages, phoneRead: { rows: [["Eosinophils", 2.3, "%", "2-6", 2]] } },
    usage,
    [phoneReader, failingClaudeReader],
  );
  expect(outcome.reader).toBe("phone");
});
```

**Data changes (designed only, need the approval of Yash):**

- `ALTER TABLE reports ADD COLUMN phone_outcome text CHECK (phone_outcome IN ('passed', 'fallback_free', 'fallback_paid', 'failed'));` Null means no phone attempt.
- `ALTER TABLE reports ADD COLUMN phone_fallback_reason text;` One of the reasons of section 7.3.
- Reports are not deleted after 30 days, so the allowance, the cooldown and the kill rule count these columns. No new table.
- `ReportUsage.readers` is new jsonb content in `jobs.usage`, for debugging only.
- The job payload carries `phoneRead`, encrypted like the other payload fields.

**Native part:** a local plugin in the app targets (`ReportReaderPlugin.swift`, `ReportReaderPlugin.kt`) with five calls: `capability()`, `download()`, `deleteModel()`, `read(lines)`, `benchmark()`. The lines come from the pdf.js line builder of P6 in the web view. `window.mediwiseNative` gains these calls in `packages/shared/src/native-bridge.ts`. The runtime is the pick of phase 0 (section 11).

## 10. Device rule and download

### 10.1 Device rule

| Platform | Rule | Basis |
| --- | --- | --- |
| iOS | iOS 18 or newer, and `hw.machine` on the allowlist: `iPhone17,1` (16 Pro, 8 GB), `iPhone17,2` (16 Pro Max, 8 GB), `iPhone18,1` (17 Pro, 12 GB), `iPhone18,2` (17 Pro Max, 12 GB), `iPhone18,4` (Air, 12 GB). A new model joins the list after one bench run | Identifiers and RAM from community lists. Apple does not publish RAM |
| iOS, at run time | The app has the `com.apple.developer.kernel.increased-memory-limit` entitlement, and `os_proc_available_memory()` is above the P0 load bar before each load | Without the entitlement, one developer saw about 3.3 GB, too little for a 4.69 GB model |
| Android | Android 12 or newer (API 31, for `Build.SOC_MODEL`), `totalMem` of 11 GB or more (a 12 GB phone reports a bit less than 12), `Build.SOC_MODEL` on an allowlist of flagship chips, and the runtime GPU backend loads | Google's own Gallery app sets 12 GB as the minimum for Gemma 4 E4B |
| Android chips | Start with Snapdragon 8 Elite Gen 5 and newer. A chip joins the list after one bench run. Published: Snapdragon 8 Elite Gen 5, 13.6 to 20.7 tokens a second (Gemma 4 E4B). Dimensity and Tensor numbers: not found | Qualcomm model card |

**Android starts after iOS.** Yash has an iPhone 16 Pro, so P0 measures iOS only. Android opens after one bench run on one allowlisted Android phone. Media Performance Class is not used: its criteria are media and camera, not model speed.

**Pick for an ineligible phone: it never sees the offer.** An offer that a user cannot take is noise. The help page lists the eligible phones.

### 10.2 How the app detects an eligible phone

- **iOS:** read `hw.machine` through `sysctlbyname` in the plugin, compare it with the allowlist, check the iOS version, then check `os_proc_available_memory()` just before the load. The value changes, so the plugin reads it each time.
- **Android:** `ActivityManager.MemoryInfo.totalMem`, `Build.SOC_MODEL`, `Build.VERSION.SDK_INT`, then a trial load of the GPU backend once and a stored result.
- **Both:** `capability()` returns `{ eligible, reason }`. The API sends the allowlists in `GET /me`, so a new phone joins without an app release.
- **Web:** no plugin, so `capability()` is absent and the chain has one reader.

### 10.3 The download (question D)

| Item | Pick | Fact |
| --- | --- | --- |
| File | MedGemma 2 E4B LiteRT-LM, 4.69 GB, or Gemma 4 E4B LiteRT-LM, 3.66 GB (D1) | Hugging Face model pages |
| Host | **Cloudflare R2, one bucket for both platforms** (MediWise already has a Cloudflare account) | Egress is free. Storage $0.0185 per GB-month, so about $0.09 a month for one model. Reads $0.36 per million |
| Cost per download | **about $0** | The same file from Supabase Storage or S3 costs about $0.42 a download, the price of about 175 typical Claude reads |
| Apple-hosted asset packs | Not picked | Free, 200 GB, but iOS 26 or newer only, and each version goes through App Review |
| Play AI packs | Not picked | Free, but 1.5 GB per pack and 4 GB for the whole app (beta). 4.69 GB does not fit. Play Console help says 30 GB for asset packs: the sources disagree |
| Wi-Fi only | `allowsExpensiveNetworkAccess = false` on iOS, an unmetered network rule on Android | iOS allows cellular unless told |
| Resume | A background `URLSession` download on iOS resumes by itself. Android uses HTTP range requests | Apple docs |
| Storage check | Free space of 2 times the file before the start | The file and a temporary copy |
| Integrity | SHA-256 from `GET /me`, checked before the first load | |
| Delete | Settings, "Delete the reader". Frees 4.7 GB at once | |
| Update | `GET /me` gives the model version. A new version downloads only on Wi-Fi, after a yes. The old file stays until the new one passes SHA-256 | |
| Licence of the host | MedGemma: our host is "Distribution" under HAI-DEF section 3.1, which permits it with conditions (section 13). The Hugging Face gate controls access on Hugging Face. It does not force each user to fetch from there (inference, lawyer to confirm). Gemma 4: Apache 2.0, no gate | HAI-DEF terms, model pages |

## 11. Phase 0: the speed spike on an iPhone 16 Pro (question E)

### 11.1 Why the first plan said "too slow on 8 GB", and what changes that

The first plan rested on two facts. Neither measured an iPhone 16 Pro:

- **A mid-range Android CPU:** Gemma 4 E4B on a Galaxy A35 at about 3.5 tokens a second (one blog). The A18 Pro of the iPhone 16 Pro has a flagship GPU. The comparable published number is the iPhone 17 Pro GPU at 21.7 tokens a second.
- **A memory ceiling:** one developer measured an iOS app limit near 6 GB on 8 GB iPhones. The model file is 4.69 GB. This is the real risk on an 8 GB iPhone 16 Pro, not speed.

**The number that changes the verdict:** on the iPhone 16 Pro, a hot decode speed (the third read in a row) of 21 tokens a second or more, and a peak app memory of 5.0 GB or less with the model loaded. A compact answer takes about 34 output tokens a row (Claude used 3,719 tokens for the 109 rows of `sample-2024`). At 21 tokens a second, 109 rows take about 180 s and 19 rows about 31 s.

**What our numbers predict:** no E4B number exists for an iPhone 16 Pro. The iPhone 17 Pro gives 21.7 tokens a second, cold. A small model on an iPhone 16 Pro lost about 41 % of its decode speed when hot (40.5 to 23.7). If the 16 Pro starts near 21.7 and loses 40 %, the hot speed is about 13 tokens a second: 109 rows take about 290 s (between go and stop), 19 rows about 50 s and 14 rows about 37 s (both go). **The likely verdict is GO WITH A ROW CAP**, not a full GO.

**Runtime for P0: LiteRT-LM Swift with the Metal GPU backend.** Google publishes the MedGemma 2 and Gemma 4 E4B builds for it, it gives the smallest files, it has a JSON schema response format on `main`, and Android uses the same runtime later. Its Swift API is labelled "Early Preview". The bench build also links MLX Swift and uses it only if LiteRT-LM fails to load. Third-party MLX builds exist for MedGemma 2 E4B (5.16 GB) and Gemma 4 E4B (5.15 GB). That keeps P0 at one build.

**Known risk to test:** an open LiteRT-LM bug says Gemma 4 on the GPU in FP16 miscopies long numbers after about 2,048 tokens, also on Metal. FLOAT32 fixes it at a higher memory cost. A miscopied value fails the API check, so it is a fallback, not a wrong report. P0 runs the 109-row report in FP16 and FP32 and records both.

### 11.2 One build that measures everything

Yash runs `bash ~/app-lab/device/build.sh` once, or a card runs it over SSH. If signing fails over SSH, the card reports the exact error and never types a password.

The test build (`me.theyashgupta.mediwise.test`, dev backend) gets a hidden screen "Reader bench", in debug builds only. One tap runs the whole matrix with no further input:

Before the build, three things must be ready. A card checks them and stops with a clear list if one is missing:

- **Yash** adds the `com.apple.developer.kernel.increased-memory-limit` capability to the test app ID. Without it the model probably cannot load.
- **Yash** accepts the MedGemma terms on Hugging Face, then a card copies the LiteRT-LM file to the dev R2 bucket. Gemma 4 has no gate.
- The text layers and expected rows of the three made-up samples are in the build.

The bench keeps the screen on (`isIdleTimerDisabled`) and asks for a compact one-line answer in `compactReportSchema`.

1. Download the model from the dev bucket over Wi-Fi. Stop the download at 30 %, continue it, and check the SHA-256. Record MB a second.
2. Load the model. Record the load time and the memory footprint.
3. Read 3 made-up golden samples from `apps/api/fixtures/golden`, 3 times each, back to back: `sample-2024` (109 rows), `intl-uk-nhs-app-style` (19 rows) and `intl-au-hba1c-dual` (14 rows, two values on one line). Their text layers and expected rows ship inside the build. No real report.
4. For each read, record: wall seconds, prefill and decode tokens a second, output tokens and output tokens per row, peak memory (sampled every 250 ms through `task_vm_info.phys_footprint`, because the runtime benchmark gives no memory number), `ProcessInfo.thermalState` at start and end, battery level at start and end, and found, missed and invented rows against the expected rows.
5. Wait until `thermalState` is `nominal` again (at most 15 minutes), then repeat steps 2 to 4 with Gemma 4 E4B (decision D1).

The bench appends one JSON line to `Documents/bench.jsonl` after each read, so a memory kill still leaves the earlier lines. The screen shows a large summary table. The orchestrator reads it through iPhone Mirroring. A card copies the file with `xcrun devicectl device copy from` on the lab Mac (check the exact flags there).

### 11.3 Go and stop numbers

| Measure | Go | Stop |
| --- | --- | --- |
| `sample-2024` (109 rows), slowest of 3 reads | 180 s or less | over 300 s |
| `intl-uk-nhs-app-style` (19 rows), slowest of 3 reads | 60 s or less | over 120 s |
| `intl-au-hba1c-dual` (14 rows), slowest of 3 reads | 45 s or less | over 90 s |
| Peak memory of the app | 5.0 GB or less | killed by the system, or over 6.0 GB |
| Invented rows after the check | 0 | 1 or more |
| Thermal state after 9 reads | `fair` or better | `critical` |
| Battery for the 9 reads of one model | 12 % or less | over 20 % |

The time bars use the slowest read, so heat is inside them. The battery level moves in coarse steps, so its bar covers the whole run, not one read.

A number between go and stop gets one retest. A second miss counts as a stop. **Verdict:**

- **GO:** every go number holds.
- **GO WITH A ROW CAP:** the 19-row and 14-row bars and every other bar hold, the 109-row bar does not. The row cap is the largest row count that meets 60 s hot, from the measured tokens per row. A report over the cap goes to the Claude offer (`weak_input`).
- **STOP:** any other result. A STOP ends the phone reader. Sections 5 and 8.2 still ship for Claude reads.

## 12. Evals and gates

These tests need no model run:

1. **Acceptance:** the rows of `apps/api/fixtures/printed/*.json` against the `pdftotext -layout` lines of the five text PDFs: 264 of 264 pass, 0 R2 misses.
2. **Mutation:** for each of the 264 rows, wrong rows: each digit plus and minus 1, the decimal point moved, the value of each other row on the page, a bound as value, the name, unit and range of the next row, the page plus 1. 3,000 or more rows. **All must fail.**
3. **Replay:** `eval/medgemma-replay.test.ts` reads the stored E4B and 26B answers in `docs/research/medgemma-2-results/` and checks every row of the PDF reports against its text layer. Every row that the scorer marked invented or wrong must fail. Every exact row must pass, except a unit that differs only in letter case.
4. **Chain:** one test per failure condition of section 7.3, each with a fake reader.

5. **Layout fixtures:** `printed-layouts.test.ts` reads the made-up pages in `packages/engine/fixtures/printed-layouts/`. No wrong row, date or lab name on these pages passes. The test records the true rows that pass, by layout class.

### 12.1 Measured acceptance (2026-12-26)

All numbers come from made-up pages. They are not real reports.

**Before:** the check on `main` against the first 68 pages (commit `0102f22c`). **After:** the branch against 233 pages (commit `f6f49735`). The two sets differ. Compare the classes with care.

| Layout class | True rows accepted, before | Wrong cases accepted, before | True rows accepted, after | Wrong cases accepted, after |
| --- | --- | --- | --- | --- |
| Plain rows | 524 of 619 | none tested | 588 of 619 | none tested |
| Column order | 4 of 29 | 0 of 28 | 105 of 109 | 0 of 63 |
| Comparison values | 25 of 26 | 4 of 27 | 26 of 26 | 0 of 27 |
| Dates | 0 of 40 | 11 of 32 | 99 of 107 | 0 of 69 |
| Decimal marks | 9 of 21 | 1 of 20 | 26 of 28 | 0 of 26 |
| Flags | 22 of 27 | 16 of 17 | 25 of 27 | 0 of 17 |
| Headings | 0 of 27 | 21 of 23 | 60 of 68 | 0 of 31 |
| History columns | 8 of 28 | 4 of 31 | 93 of 116 | 0 of 86 |
| Mixed script | 0 of 20 | 0 of 20 | 0 of 20 | 0 of 20 |
| Ranges | 5 of 21 | 6 of 29 | 21 of 21 | 0 of 29 |
| Reference tables | 20 of 20 | 15 of 16 | 24 of 24 | 0 of 18 |
| Same marker twice | 9 of 35 | 8 of 38 | 49 of 52 | 0 of 50 |
| Split names | 23 of 37 | 9 of 36 | 52 of 66 | 0 of 58 |
| Text results | 0 of 22 | 0 of 22 | 30 of 30 | 0 of 26 |
| Units | 28 of 30 | 17 of 24 | 30 of 30 | 0 of 24 |
| **Total** | **677 of 1,002** | **112 of 363** | **1,228 of 1,343** | **0 of 544** |

One rejected row sends the whole report to Claude. So the report count is the number that matters:

- **Before:** 6 of 68 pages passed whole. On a later set of 206 pages, `main` passed 67 pages, 901 of 1,284 true rows and 154 of 511 wrong cases.
- **After:** 122 of 233 pages pass whole. Many of these pages were written to be hard or to hold a wrong case.
- The five golden sample reports pass: 264 of 264 rows. The 3 bars of section 12 hold.

**Classes that fall back to Claude:** all mixed Hindi and English pages. Also, on some layouts: two-line column headers, a Remarks column, a date under its column heading, a two-digit year, a flag two spaces or more from its value, a name over two lines under a flush heading, and rows after an unknown title below an interpretation section.

#### NOT READY TO CONNECT

The check has **9 known open cases**. Each case is a wrong row that the check accepts today. `packages/engine/src/printed-open.test.ts` holds each case as an expected failure (`test.fails`). A fix must remove the mark.

Each test checks one row. On some pages the same call also returns a missed line (R2), and section 7.3 then sends the report to Claude. So not each case reaches a user.

**Patch rounds do not converge.** 4 review rounds with new pages each found new wrong accepts: 12, then 5, then 8, then 7 (counts from the review rounds of MEDI-256). A different design is necessary. Do not start one more patch round.

| # | Wrong row that passes | `main` |
| --- | --- | --- |
| 1 | A threshold row of an interpretation section | Accepts it |
| 2 | A `Level 1 Control` row below a quality-control title | Accepts it |
| 3 | A quoted value after a `Remarks` line | Accepts it |
| 4 | A 24 hour urine row as a blood row | Accepts it |
| 5 | An earlier result after a "Last visit" line | Accepts it |
| 6 | A value, when a second block on the page holds a different value | Rejects it |
| 7 | A value, when a wrapped name holds a different value | Accepts it |
| 8 | A row of a `Level 1 Control` table with a target column | Rejects it |
| 9 | A name without its qualifier `1,25-Dihydroxy` from the next line | Rejects it |

`main` rejects 3 of the 9 cases. So the new check is not stricter than `main` on all pages.

2 more gaps have no test:

- A page with no column header passes one sex or risk range alone. A protected test requires this.
- A test that the page prints only in a history section with an unknown title passes as current.

No product code calls the check. `apps/api/src/printed-check-unconnected.test.ts` fails when a source file in `apps/*/src` or `packages/*/src` names it. A card that calls the check, the P3 measurement included, must change the allow list of that gate.

**The 60 percent bar** (text reports accepted on the first try) still stands as the gate. It is not measured. The known number is 122 of 233 made-up pages, which is 52 percent, and it does not estimate real reports. My guess is that real reports can miss the bar, because the fallback layouts above are common. Measure it on real samples in P3, before P5 connects the check.

Bars before the free tier opens to users:

| Bar | Value |
| --- | --- |
| Invented after the API check, made-up set, phone reads | 0 |
| Found among accepted reports, made-up set | 264 of 264 |
| Invented after the API check, real samples (local only, counts only in the repository) | 0 |
| Text-layer reports accepted on the first try, real samples | 60 % or more |
| Claude rows that fail the check (false rejects) | 0 on the made-up set |

Real reports stay in `~/Work/mediwise-samples`, never in the repository or on a page.

## 13. Licence and store rules

Nothing here is a legal decision. Each row names who decides.

| Item | Source fact | Decides |
| --- | --- | --- |
| MedGemma licence | HAI-DEF terms, not Apache 2.0 | Lawyer |
| Our R2 host or a file in the app | Section 3.1 permits Distribution if: the section 3.2 limits are an enforceable term of our agreement with users, users get a copy of the terms, a "Notice" file ships, changed files are marked, and we "seek Health Regulatory Authorization" when applicable | Lawyer |
| Section 3.2: no use that could make Google a medical device "manufacturer" | HAI-DEF terms | Lawyer: is MediWise a medical device in India, the EU or the US? |
| Model card: outputs are "preliminary" and need "independent verification" | Model card | Lawyer. The API check is our verification of each value. MedGemma writes no text a user reads |
| Gemma 4 E4B instead | Apache 2.0, no gate, 3.66 GB, no health terms | Yash (D1) |
| Apple 2.5.2: no download of "code which introduces or changes features" | No rule on model weights found. Our reading: weights are data | Yash, with an App Review question before release |
| Apple 4.2.3(ii): "disclose the size of the download and prompt users" | Guideline text | Built in: the download dialog |
| Apple increased memory entitlement | Needed on the 8 GB iPhone 16 Pro | Yash: add it to the app ID |
| Apple 1.4.1, 5.1.1(ix), 5.1.2(i) | Health accuracy claims, legal entity, third-party AI consent | Yash (store accounts are out of scope) |
| Play: no download of "executable code (such as dex, JAR, .so files)" from outside Play | Device and Network Abuse policy. Our reading: weights are data | Yash |
| Play health apps declaration, AI-generated content reporting | Play policy | Yash |
| LiteRT-LM and MLX Swift licences inside the app | Not checked in this card | Lawyer, before P6 |
| New privacy policy version and checkbox | `PRIVACY-NOTES.md` line 12 | Yash and lawyer |

**Proposed changes to `docs/DECISIONS.md`** (not made in this card): row "LLM" (a phone reader for text-layer PDFs, a free tier), row "Data path" (values can come from the phone), row "Deploy" (R2 model host). `docs/PRODUCT.md` says "Claude reads the file(s)". Both need an update when Yash approves.

## 14. Phases

Each phase is one Dispatch card. **Sim** = Xcode simulator on the lab Mac. **Phone** = Yash's iPhone 16 Pro. The simulator runs everything except speed, memory, heat, battery and the download on the installed app.

| Phase | Card | Sim checks | Phone checks | Proof bar |
| --- | --- | --- | --- | --- |
| P0 | Phone spike: bench screen, one build, results in `docs/research/medgemma-phone-spike.md` | The bench runs end to end in the simulator with the model on the Mac (correctness only, no timing) | One run of the bench (section 11.2) | Every number of section 11.3 for both models, one verdict line |
| P1 | Measure today: per-step cost from production `jobs.usage` (30 days), alias miss rate from `eval:mapping` | None | None | Section 3 with no estimate left, counts only |
| P2 | Printed-line check in `packages/engine`, mutation, replay and acceptance tests | None (pure TypeScript) | None | Acceptance 264 of 264, mutation 0 passes, replay catches every invented row, `pnpm check` passes |
| P3 | Measure the check on Claude reads: `eval:extraction` prints check failures | None | None | 0 false rejects on the made-up set, each real-sample failure fixed with a made-up fixture |
| P4 | Cheaper Claude: the levers that P1 ranks (section 5) | None | None | Cost per step lower on `eval:extraction`, `eval:narrative` or `eval:assistant`, with the same pass rate |
| P5 | API chain: `extraction.chain.ts`, both adapters, the uploaded body, the approved migration, `jobs.usage.readers`, the allowance | None | None | One test per failure condition, route snapshot unchanged, all API gates |
| P6 | pdf.js line builder (dynamic import, native build only), and an `eval:medgemma` row on pdf.js lines (a model run on the desktop, with the word of the orchestrator) | Line builder runs in the simulator web view on the made-up PDFs | None | Acceptance 264 of 264 on pdf.js lines for the check. E4B on pdf.js lines within 4 rows of its `pdftotext` row. `pnpm size` passes |
| P7 | Native plugin and download: capability, download with resume, delete, update, `read(lines)` | Plugin calls, download resume after an app kill (local file server), storage check, delete, device rule with a faked model identifier | One download of the real model on the installed app over Wi-Fi, one read of a made-up PDF | Simulator flow green. Phone: SHA-256 passes, the read passes the API check |
| P8 | Web module: offer card, consent, settings (delete, update), progress, badges, "Add Claude", fallback dialogs, English and Hindi | Every screen in the simulator with a stub reader, container tests, e2e with the stub | One flow from upload to report page on a made-up PDF | Copy check, `pnpm check`, simulator screenshots in both themes |
| P9 | Release switch `PHONE_READ_ENABLED` in `GET /me`, eval gate, beta | None | The bars of section 12 on the phone | Bars met. The switch stays off in production until Yash says on |

P1 to P5 do not depend on P0 and help Claude reads. P6 to P9 start only after a GO or a GO WITH A ROW CAP.

## 15. Decisions

Recommended pick first. These picks do not wait for approval. Yash can redirect on the page.

| ID | Question | Pick | Other options |
| --- | --- | --- | --- |
| D1 | Which phone model | **Measure MedGemma 2 E4B and Gemma 4 E4B in P0. Ship the one that passes, and Gemma 4 if both pass** (Apache 2.0, 1 GB smaller, no health terms) | MedGemma only |
| D2 | What the free tier gives | **Values and engine text, 0 Claude** (section 4.1) | Phone values plus a Claude narrative at a lower credit price |
| D3 | Who pays for a fallback | **3 free a month, then ask for 1 credit** (section 4.2) | Always ask. Always absorb |
| D4 | What leaves the phone | **The PDF and the rows. The API deletes the PDF after a free read** (section 8.1) | Rows only (the check becomes consistency-only) |
| D5 | Ineligible phone | **Never sees the offer** | Shows "not available on this phone" |
| D6 | Model host | **Cloudflare R2, one bucket for both platforms** | Apple-hosted asset packs (iOS 26 only, App Review per version). Play AI packs (4 GB app limit) |
| D7 | Native shape | **A local plugin in the app targets** | `@capgo/capacitor-llm` (no JSON output, no metrics, no resume) |
| D8 | Migration | **`reports.phone_outcome` and `reports.phone_fallback_reason`**, needs approval | No phone reports |
| D9 | Check on Claude reads | **Measure only (P3)** | Enforce: retry once with the failed rows listed |

## 16. Risks and unknowns

- **Memory on an 8 GB iPhone** is the main risk. P0 measures it.
- **The alias miss rate** is not measured. A high rate makes free-tier reports show many names as "not in the list".
- **The made-up text set is saturated.** All models scored 264 of 264. Real reports can be harder. Section 12 holds the real-sample bar.
- **The check proves copying, not reading.** A value that the lab printed wrong passes. That is the same as a Claude read today.
- **The check can reject true rows** on common layouts too, not only on unusual ones. P3 measures this on Claude reads first.
- **The check is not airtight.** Each review with new pages found new wrong rows that passed. The layout fixtures do not prove the result on pages that nobody wrote yet. Section 12.1 lists the known gaps.
- **The narrative, findings and assistant stay on Claude.** The MEDI-215 E4B narrative passed the strict check 4 of 8 times in English and 3 of 8 in Hindi.
- **A free-tier report cannot be read again** after a prompt change, because the API deletes the PDF.
- **The phone text differs from `pdftotext`.** pdf.js builds lines in another way. That changes what the model sees, so it can raise the fallback rate. The P6 eval row measures it.
- **8 GB of RAM on the build Mac:** do not run `pnpm check` with `pnpm dev`.

## 17. Sources

Repository: `docs/research/medgemma-2-eval.md`, `docs/research/medgemma-2-results/*.json`, `docs/research/assistant.md`, `docs/i18n.md`, `docs/DECISIONS.md`, `apps/api/src/modules/spend/spend.cost.ts`, `apps/api/src/modules/extraction/extraction.service.ts`, `apps/api/src/modules/classification/classification.service.ts`, `apps/api/src/modules/reports/reports.service.ts`, `apps/api/src/modules/retention/retention.service.ts`, `docs/PRIVACY-NOTES.md`.

Web, read on 2026-12-25:

- Anthropic pricing (model, cache, batch prices): https://platform.claude.com/docs/en/about-claude/pricing
- Anthropic batch processing (1 hour typical, 24 hours limit, 29-day results, not eligible for zero data retention): https://platform.claude.com/docs/en/build-with-claude/batch-processing
- Anthropic prompt caching: https://platform.claude.com/docs/en/build-with-claude/prompt-caching
- Chain of Responsibility: https://refactoring.guru/design-patterns/chain-of-responsibility
- Adapter: https://refactoring.guru/design-patterns/adapter
- LiteLLM fallbacks and logging: https://docs.litellm.ai/docs/proxy/reliability and https://docs.litellm.ai/docs/routing
- OpenRouter model fallbacks: https://openrouter.ai/docs/guides/routing/model-fallbacks
- Portkey fallbacks and guardrails: https://portkey.ai/docs/product/ai-gateway/fallbacks and https://portkey.ai/docs/product/guardrails
- Vercel AI Gateway fallbacks: https://vercel.com/docs/ai-gateway/models-and-providers/model-fallbacks
- GPU prices: https://cloud.google.com/products/compute/pricing/accelerator-optimized and https://www.runpod.io/pricing and https://cloud.google.com/run/pricing and https://modal.com/pricing
- MedGemma 2 model card: https://developers.google.com/health-ai-developer-foundations/medgemma/model-card
- MedGemma 2 on LiteRT-LM (size, RAM): https://developers.google.com/edge/litert-lm/models/medgemma-2
- E4B LiteRT-LM build and phone speeds: https://huggingface.co/litert-community/medgemma-2-e4b-it-litert-lm
- Gemma 4 E4B LiteRT-LM build: https://huggingface.co/litert-community/gemma-4-E4B-it-litert-lm
- Gemma 4 on a Galaxy A35: https://dev.to/baiju_rajyaguru_a70384dfd/i-ran-gemma-4-on-a-mid-range-android-phone-heres-what-actually-happened-40ge
- iOS memory limit near 6 GB (one developer): https://developer.apple.com/forums/thread/834805
- iPhone identifiers and RAM (community lists): https://gist.github.com/adamawolf/3048717 and https://github.com/HaiRuiFang/apple-device-ram-list
- Increased memory entitlement: https://github.com/Averyy/apple-dev-docs/blob/main/documentation/BundleResources/entitlements/com.apple.developer.kernel.increased-memory-limit.md
- Memory without the entitlement (one developer): https://github.com/LNPANDY/NX2Apple/blob/main/ENTITLEMENTS.md
- `os_proc_available_memory`: https://developer.apple.com/tutorials/data/documentation/os/os_proc_available_memory.json
- LiteRT-LM overview (Swift Early Preview): https://developers.google.com/edge/litert-lm/overview
- LiteRT-LM FP16 long-number bug: https://github.com/google-ai-edge/LiteRT-LM/issues/4001
- MLX Swift models: https://github.com/ml-explore/mlx-swift-lm/tree/main/Libraries/MLXLLM/Models
- MLX builds: https://huggingface.co/mlx-community/gemma-4-e4b-it-4bit and https://huggingface.co/nativ-community/medgemma-2-E4B-it-4bit
- Google AI Edge Gallery allowlist (12 GB for Gemma 4 E4B): https://raw.githubusercontent.com/google-ai-edge/gallery/main/model_allowlists/1_0_25.json
- Android `MemoryInfo` and `Build`: https://developer.android.com/reference/android/app/ActivityManager.MemoryInfo and https://developer.android.com/reference/android/os/Build
- Media Performance Class: https://developer.android.com/topic/performance/performance-class
- Snapdragon Gemma 4 E4B speeds: https://huggingface.co/qualcomm/Gemma-4-E4B-it
- Cloudflare R2 pricing: https://developers.cloudflare.com/r2/pricing/
- Supabase egress: https://supabase.com/docs/guides/platform/manage-your-usage/egress
- S3 and CloudFront pricing: https://aws.amazon.com/s3/pricing/ and https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/
- Apple-hosted asset packs (limits, iOS 26): https://developer.apple.com/help/app-store-connect/reference/app-uploads/apple-hosted-asset-pack-size-limits/ and https://developer.apple.com/help/app-store-connect/manage-asset-packs/overview-of-apple-hosted-asset-packs/
- Play for On-device AI: https://developer.android.com/google/play/on-device-ai and https://support.google.com/googleplay/android-developer/answer/9859372
- HAI-DEF terms: https://developers.google.com/health-ai-developer-foundations/terms
- Gemma 4 licence: https://gemma.ai/resources/apache-2/
- App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/
- URLSession cellular and resume: https://developer.apple.com/tutorials/data/documentation/foundation/urlsessionconfiguration/allowscellularaccess.json and https://developer.apple.com/tutorials/data/documentation/foundation/pausing-and-resuming-downloads.json
- Play Device and Network Abuse policy: https://support.google.com/googleplay/android-developer/answer/16559646?hl=en

Not found: a measured E4B speed or memory number on an iPhone 16 Pro, a measured app memory limit on an 8 GB iPhone with the entitlement, Dimensity and Tensor speeds for E4B, an Apple rule on model weights.
