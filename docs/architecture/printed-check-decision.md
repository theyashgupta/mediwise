# Printed-line check: decision (MEDI-258)

1. **Pick: option E, a closed page grammar with a matching phone read.** The API accepts a phone read only when it knows every line of every page, and the phone rows equal the rows that the grammar reads.
2. **Why:** the current check ignores the lines that it does not know. So each new layout can add a wrong accept. Under E, a line that the grammar does not know sends the report to Claude. An unseen layout costs one Claude read. It cannot cause a wrong accept.
3. **Bound:** by construction, a wrong accept needs a page that the grammar reads in full and reads wrong, and a phone model that makes the same mistake. Measured: not yet. The bar is 0 wrong accepts on 2 new adversarial rounds before MEDI-254, then 0 differences on 200 shadow-checked beta reports (95 % upper bound about 1.5 %).
4. **Cost:** more reports go to Claude than with the current check. The rate on real reports is not measured. A fallback costs about 0.1 to 0.4 US cents, and each user gets 3 free fallbacks a month (plan 4.2).
5. **Free tier:** the promise becomes "free on report layouts that MediWise can check". The phone model adds safety, not coverage: each accepted row is a row that the grammar also read.

Status: decision, made by the card without the approval of Yash, as the card permits. Written 2026-12-26 on `origin/main` `f515197c`. No product code changes. The check stays unconnected.

## 1. What the 4 review rounds found

The check of MEDI-256 has 9 known wrong accepts (`printed-open.test.ts`, each a `test.fails`) and 2 known gaps with no test (plan 12.1). The 4 review rounds found 12, 5, 8 and 7 new wrong accepts. The rounds did not record how many pages they tried, so these counts are not rates.

The wrong accepts are of two kinds:

| Kind | What goes wrong | Examples from the fixtures |
| --- | --- | --- |
| **Context** (most) | The row is printed on the page, but it is not a current patient result for this marker and specimen | Quality-control tables, interpretation guides, quoted examples under Remarks, "Last visit", previous columns, reference tables, 24 hour urine as blood, a second block with a different value |
| **Token** | The printed token means something other than what the check read | Thousands separator read as a decimal, day-first or month-first dates, a method prefix or qualifier left out of the name, a dropped Rh sign |

**Copying is already proven.** The mutation test (0 of 53,915 wrong rows pass) and the replay test (all 155 invented or wrong-value rows fail) show that the check catches a value that is not on its line. The open problem is meaning: is this printed line the current result?

**Why the patch rounds do not converge.** `indexPages` in `printed-check.ts` skips a line that it cannot parse (`continue`). The context rules are a list of phrases that mark a section as "not a result": quality control, history, reference and some others. So the check works as a deny list over an open set of layouts. A title that the list does not hold, for example `Level 1 Control`, is ignored, and the rows below it pass. Each new layout can bring a new title. No count of patches closes an open set.

## 2. The kinds of bound

This document uses one unit: **a report that is accepted whole and holds at least one wrong row.** A wrong row that R2 or another rule sends to Claude is not a wrong accept.

| Kind | What it proves | Example |
| --- | --- | --- |
| **By construction** | A property of the code that holds for every input. Shown by a short argument plus must-fail tests | "A line with no known kind sends the report to Claude" |
| **Held-out** | A rate on pages that the authors of the rules did not see. With 0 wrong accepts in n such reports, the 95 % upper bound is about 3 / n (the "rule of three") | 0 in 200 gives about 1.5 %. 0 in 300 gives about 1 % |
| **Fitted** | Nothing about new pages. The rules were fixed until these pages passed | The 0 of 544 wrong cases of MEDI-256 |

No option proves a rate on unseen real reports from code alone. An option can prove by construction which pages it can accept. Then a held-out count measures the rate on those pages.

## 3. The options

### Option A: positive layout allowlist (from the card)

Accept a row only when the page matches a layout class that is identified and proven by fixtures. Other pages go to Claude.

- **Bound:** depends on what "matches a class" means. If a class match looks at some features of the page (a known header, a known title) and ignores the other lines, then A is still a deny list inside each class. The `quality-status` open page has a known header (`Test  Result  Unit`) and a known panel title (`Biochemistry`), and the unknown `Level 1 Control` line is what changes the meaning. A partial match accepts it.
- **With a full match** (every line has a known kind), A becomes the closed grammar of option E.
- **Fallback cost:** not measured. If A is built on top of the current check, it accepts at most the 122 of 233 made-up pages that pass whole today.
- **Free tier:** "free on supported layouts".

### Option B: two independent reads must agree (from the card)

The phone model and a deterministic parser of the API both read the page. The rows must agree. The check is only a tie rule.

- **The API has no deterministic row parser today.** `readPages` in `extraction.service.ts` returns page text only. The only parser is `indexPages` inside the check. So B needs new code.
- **Bound: none by construction.** The two reads are not independent on the pages that matter. A parser that reads `pdftotext` lines and skips unknown lines reads `Glucose  126  mg/dL` under `Level 1 Control` as a result. A language model that reads the same text can read it in the same way. When the error is in the page and not in the reader, two readers agree on the wrong row. Knight and Leveson (1986) measured this for programs written independently to one specification: their failures were correlated. A product of two error rates is not a valid bound.
- **What B adds:** a second read catches a reader error that the other reader does not make, for example a parser that takes the wrong column. That is useful only when the context problem is already closed. Option E keeps this part.
- **Fallback cost:** not measured.
- **Free tier:** no change to the wording, but the safety claim is weak.

### Option C: a fixed list of supported lab formats, named in the app (from the card)

- **Bound:** the strongest per format. A lab template has fixed titles, headers and footers. A full-page match against one template leaves very little room. It is option E with one grammar for each lab.
- **Blockers:**
  - The repository rule says: never commit a real lab name. The fingerprint of a lab template contains its name and its fixed text. The fingerprints would have to live outside the repository, or use only text that does not identify the lab.
  - Each format needs real reports of that lab to build and to test. This Mac has 15 real PDF files in `~/Work/mediwise-samples` (count only). The golden folder of real reports with expected rows holds 0 files.
  - To name a lab in the app can look like an endorsement. A lawyer decides that.
- **Fallback cost:** each report from a lab that is not on the list. Not measured, but India has many small labs, so the rate is probably high.
- **Free tier:** "free for reports from these labs". Clear, but narrow.

### Option D: keep the current check and add a user confirmation step (from the card)

The user sees each value and confirms it before the report is stored.

- **Bound: none.** The check stays a deny list, so its wrong-accept rate on new layouts stays unbounded. The confirmation adds a human whose miss rate is not measured. A patient cannot easily see that a row came from a quality-control table, unless the screen shows the full page around the line. People tend to accept what a tool shows them.
- **Effect:** the safety duty moves from MediWise to the patient.
- **Fallback cost:** the lowest of all options, because nothing new falls back.
- **Free tier:** keeps its wording, but each free report needs one more step.

### Option E (pick): closed page grammar with a matching phone read

Two rules, both required:

1. **Closed world.** The API reads each page with a grammar. Each non-blank line must match exactly one known line kind: a result section title from a fixed list, a non-result section title from a fixed list, a column header whose every column is known, a result row under a known header, a label line with a label from a fixed list, a known footer. **A line with no kind sends the whole report to Claude** (`out_of_class`). The grammar returns every current result on the page, with its specimen.
2. **Exact match.** The phone rows must equal the grammar rows: the same set of rows, and for each row the same name, value, unit, range and specimen. A missing row, an extra row or one different field sends the report to Claude (`text_mismatch`). A page with two different current values for one name and specimen also goes to Claude (`conflict`).

The rules L1 to L7 and R2 of the plan stay, as a part of rule 2.

**Proof by construction.** For a report that E accepts:

- every line of every page has a known kind, so no unknown title, note or label can stand above a row and change its meaning.
- each accepted value is a result cell of a row under a known header, in a section whose title is on the result list.
- the grammar read and the phone read give the same rows.

So a wrong accept needs one of these:

1. **A known kind that matches text with a different meaning.** For example, a label line whose label is on the list, but whose free text says "values above are from the control run". This set is finite: one entry for each line kind and each list entry. Each entry gets a must-fail fixture.
2. **The grammar reads a known page wrong, and the phone model makes the same mistake.** For example, both take the wrong column. This needs two different readers to fail in the same way on the same page.
3. **A page whose text cannot be told apart from a true result page.** For example, a control table printed with a normal header and no title. No reader of the text can catch this. A Claude read of the same page gives the same wrong value, so the free tier is no worse than the paid tier here.

**What changes in practice:** an unseen layout now costs one Claude read. It cannot cause a wrong accept. A new layout needs a new grammar entry, and each entry raises acceptance. So the rounds of work now converge on the side of safety.

**The 9 open cases and the 2 gaps, by hand under E** (not run, read from the fixture pages):

| # | Open case | Line that E does not know, or the rule that stops it |
| --- | --- | --- |
| 1 | Interpretation guide | `Fasting glucose thresholds`, `Interpretation  Guide` and the prose line below the table |
| 2 | Quality-control title | Header `Test  Quality control` (unknown column) and `Level 1 Control` |
| 3 | Quoted value under Remarks | `Example quoted from the training sheet:` and `End of quoted example.` |
| 4 | 24 hour urine as blood | All lines are known. The grammar row has specimen urine, the phone row is blood: exact match fails |
| 5 | Earlier result after "Last visit" | `Last visit date ... Time: 10:30`: the label is not on the list |
| 6 | Second block, different value | The grammar reads both creatinine values: `conflict` |
| 7 | Wrapped name, different value | The grammar reads both HDL values, or does not know the line `HDL` alone: `conflict` or `out_of_class` |
| 8 | Control table with a target column | `Level 1 Control` |
| 9 | Name without `1,25-Dihydroxy` | Either the grammar does not know `1,25-Dihydroxy  Method RIA`, or it reads the full name and the phone name differs |
| gap 1 | One sex or risk range alone, no header | The grammar row holds the whole range cell, the phone row holds a part: exact match fails |
| gap 2 | History section with an unknown title | The title is not on a list |

Cases 4, gap 1, 6 and 7 need rule 2 (exact match or `conflict`). The closed world alone does not stop them.

**Fallback cost:** E accepts fewer reports than the current check. Real reports hold many lines that a strict grammar does not know at first: notes, disclaimers, signatures, addresses. Each such line sends the report to Claude until the grammar learns it. The rate on real reports is **not measured**. If grammar version 1 reuses the classifiers of the current check, it accepts at most 122 of 233 made-up pages (52 %), and probably fewer.

**A relaxation is a design change.** A rule such as "prose after the last result row is a footer" raises acceptance, but it opens a hole: a footer note can say that the rows above are from a control run. Each relaxation needs its own must-fail cases and one fresh adversarial round.

**Free tier:** see section 6.

### Option F (not picked): the grammar alone, with no phone model

When the grammar reads a page in full, the grammar is a complete reader of that page. The API could then read such a report with no model and no Claude, for every user, on the web too.

- **Bound:** weaker than E. Reason 2 of the proof (the grammar reads a known page wrong) has no second read to catch it.
- **Effect:** it changes decisions of Yash: the free tier would not need the 4.7 GB download, and web users would get it too. This card does not change a product decision. Section 8 lists it for Yash.

### Option G (not picked): Claude checks each phone read

A short Claude call answers "does each row come from the current results?" for each free read.

- **Bound:** none by construction. It moves trust from the phone model to Claude.
- **Cost:** about the input part of an extraction call. Output is 63 % to 77 % of the extraction cost (plan section 3), so the input part is roughly 0.02 to 0.1 US cents. This is an estimate from the plan numbers, not measured.
- **Conflict:** it breaks the decision "Claude is the fallback and the paid path" and the "0 Claude" free tier.

### Summary

| Option | Bound by construction | Held-out number today | Fallback rate | Free tier wording |
| --- | --- | --- | --- | --- |
| A, partial match | No | None | Not measured | Supported layouts |
| B | No (correlated readers) | None | Not measured | Unchanged |
| C | Yes, per lab | None | Not measured, probably high | Named labs |
| D | No | None | Lowest | Unchanged, plus a step |
| **E (pick)** | **Yes, for unseen layouts** | **None yet** | **Not measured** | **Layouts MediWise can check** |
| F | Partly (no second read) | None | Same as E | Changes Yash's decision |
| G | No | None | Same as today | Breaks "0 Claude" |

## 4. Proof bar

Two stages. A real-report number can only exist after stage 1, because only a connected chain sees real phone reads.

### Stage 1: before MEDI-254 connects the chain

Each bar is a test or a count in the repository. All data is made-up, except item 6.

1. **Closed world, line insertion test.** For each made-up page that E accepts, insert one line from a pool at each line position. The pool holds every line that rule 1 does not know from the 10 open pages, the context lines of the review fixtures, and random prose. **0 reports accepted.**
2. **Open cases.** The 9 cases of `printed-open.test.ts` lose `test.fails`. The 2 gaps get tests. **All 11 reject.**
3. **One must-fail fixture for each line kind and each list entry** of the grammar (reason 1 of the proof).
4. **The bars that hold today stay:** the 5 golden text reports accepted whole, 264 of 264 rows. Mutation 0 of 53,915 or more. Replay: all 155 invented or wrong rows fail. The 544 wrong cases of the layout fixtures: 0 accepted (fitted, a regression bar only).
5. **Two fresh adversarial rounds in a row with 0 wrong accepts.** Each round is a reviewer who did not write the grammar, with at least 50 new made-up pages, and the task "write a page that E accepts with a wrong row". Each round records its page count. The open-world check gave 12, 5, 8 and 7 here.
6. **Real samples, counts only, local.** Run E on the real text-layer PDFs with expected rows. Record the reports accepted (n), the wrong accepts (must be 0) and the bound 3 / n. Today there are no expected rows for the real PDFs (section 8, item 1). With 15 reports, the best possible bound is about 20 %. That is a weak claim, and the document must say so.
7. **The gate.** MEDI-254 changes the allow list of `apps/api/src/printed-check-unconnected.test.ts` only after bars 1 to 6 hold.

### Stage 2: before `PHONE_READ_ENABLED` is on for users other than Yash

1. **Shadow read in the beta.** For each of the first 200 reports that E accepts, the API also reads the PDF with Claude before it deletes the PDF, and compares the rows. **0 value differences.** 0 in 200 gives a 95 % upper bound of about 1.5 % for each accepted report. To claim about 1 % needs 300.
2. **One difference stops the phone reader** until a made-up copy of the layout explains it. A Claude read is not the truth, so a difference can also be a Claude error. The stop is still correct, because it is the safe side.
3. **Why a shadow read:** the plan's kill rule "one invented value passes the API check" has no detector. The free tier deletes the PDF, and no second read exists. The shadow read is that detector.
4. **Cost:** 200 reads at about 0.1 to 0.4 US cents, so about 20 to 80 US cents in total (plan 4.2 prices).
5. **Acceptance bar.** The plan sets 60 % of text reports accepted on the first try. The kill rule of the plan stops the reader when the fallback rate is over 30 %. These two numbers conflict: 60 % accepted means 40 % fallback. **Pick: 70 % accepted**, so that the beta does not open below its own kill line. Yash can change it.

What stays undetected after stage 2: a report where the grammar, the phone model and Claude all make the same error. That is reason 3 of the proof, and the paid tier has it too.

## 5. Cost in Claude fallbacks

Fallback rate f = 1 minus (the share of reports that the grammar knows in full, times the share where the phone rows match). **Both shares are not measured.**

| Item | Value | Source |
| --- | --- | --- |
| A fallback read, no narrative | about 0.1 to 0.4 US cents | Plan 4.2 |
| A typical full Claude read | about 0.24 US cents | Plan section 3 |
| Fallbacks that MediWise pays for | 3 for each user each month, then the user decides on 1 credit | Plan 4.2, decision D3 |
| Most that MediWise pays for each user | about 1.2 US cents a month | Plan 4.2 |
| Stage 2 shadow reads | about 20 to 80 US cents, once | Section 4 |

**Formula, not a measurement:** for 1,000 free-tier attempts, MediWise pays 1,000 x f x (0.1 to 0.4) US cents. At f = 50 %, that is 0.50 to 2.00 US dollars. The money is small at any f.

**The real cost of a high f is the user, not the money:** a longer wait (phone time plus the Claude read), and after 3 fallbacks in a month the user must spend a credit. A high f makes the 4.7 GB download feel like a broken promise.

## 6. Effect on the free tier promise

- **The promise must change** from "free reads on this phone" to "free reads of the report layouts that MediWise can check on this phone. MediWise reads other reports with Claude." The setup screen of plan 8.4 must say this before the download. Draft text follows `.claude/rules/copy.md` in the card that builds the screen.
- **The free tier covers only grammar layouts.** Coverage grows one grammar entry at a time, from real layouts that fall back. Until stage 2 measures it, MediWise cannot state a share.
- **The phone model adds safety, not coverage.** Each row that E accepts is a row that the grammar also read. The model is the second reader that catches a grammar error. This is the price of a bound that holds on unseen layouts.
- **Kept decisions of Yash:** no hosting of MedGemma. An optional download for high-end phones (iPhone 16 Pro and newer). Claude is the fallback and the paid path. The free tier makes 0 Claude calls after the beta.

## 7. Code shape (for the card that builds the grammar)

The grammar reuses the classifiers that the check has today (`tableLine`, `tableHeader`, `isPanel`, `isHistory`, `nonResultSection`, `isAnnotation`, `isMethod`). The main change is the default: a line with no kind ends the read with `out_of_class`, where `indexPages` now skips it.

```ts
type LineKind =
  | { kind: "title"; section: "result" | "skip"; specimen?: Specimen }
  | { kind: "header"; columns: Column[] }
  | { kind: "row"; row: GrammarRow }
  | { kind: "label"; label: KnownLabel }
  | { kind: "footer" };

type PageRead =
  | { known: true; rows: GrammarRow[] }
  | { known: false; page: number; line: number };

/**
 * Read a page only when every non-blank line has a known kind.
 *
 * @remarks
 * An unknown line can change the meaning of the rows near it, so the read stops instead of skipping it.
 */
export function readPage(lines: readonly string[], page: number): PageRead {
  const rows: GrammarRow[] = [];
  let state = startState;
  for (const [index, text] of lines.entries()) {
    if (!text.trim()) continue;
    const line = classify(text, state);
    if (!line) return { known: false, page, line: index + 1 };
    state = nextState(state, line);
    if (line.kind === "row" && state.section === "result")
      rows.push({ ...line.row, specimen: state.specimen });
  }
  return { known: true, rows };
}

/** Accept a phone read only when the grammar knows every page and reads the same rows. */
export function acceptPhoneRead(pages: readonly string[], phone: PrintedRead): PhoneVerdict {
  const reads = pages.map((text, index) => readPage(text.split(/\r?\n/), index + 1));
  const unknown = reads.find((read) => !read.known);
  if (unknown) return { ok: false, reason: "out_of_class", at: unknown };
  const rows = reads.flatMap((read) => (read.known ? read.rows : []));
  if (hasConflict(rows)) return { ok: false, reason: "conflict" };
  return sameRows(rows, phone) ? { ok: true } : { ok: false, reason: "text_mismatch" };
}
```

Must-fail test, one of many:

```ts
test("an unknown title above a known table sends the report to Claude", () => {
  const page = ["Level 1 Control", "Test            Result          Unit", "Glucose         126             mg/dL"];
  const verdict = acceptPhoneRead([page.join("\n")], { rows: [["Glucose", 126, "mg/dL", null, 1]], panels: ["Biochemistry"] });
  expect(verdict).toEqual({ ok: false, reason: "out_of_class", at: { known: false, page: 1, line: 1 } });
});
```

Files:

```
packages/engine/src/
  printed-grammar.ts            line kinds, the fixed lists, readPage()
  printed-grammar.test.ts       one must-fail case for each kind and list entry, line insertion test
  printed-check.ts              acceptPhoneRead(): grammar first, then L1 to L7 and the exact match
  printed-open.test.ts          the 9 cases lose test.fails, the 2 gaps get tests
packages/engine/fixtures/
  printed-grammar/              pages that the grammar knows, and the insertion pool
  printed-layouts/              the 233 pages of today, kept as a regression set
apps/api/src/
  printed-check-unconnected.test.ts           MEDI-254 changes its allow list after stage 1
  modules/extraction/extraction.phone-reader.ts  MEDI-254: calls acceptPhoneRead()
```

`apps/api` adds two fallback reasons to plan 7.3: `out_of_class` and `conflict`. They are values of the existing `phone_fallback_reason` column that the plan designs. No new migration.

## 8. Open items for Yash

1. **Expected rows for real reports.** Stage 1, item 6 needs the true rows of the real PDFs. Today 0 real reports have them. A bound of about 1 % needs about 300 accepted reports with 0 wrong accepts, and this Mac has 15 PDF files.
2. **Shadow read in the beta.** It breaks "0 Claude" for the first 200 accepted reports, and the consent draft of plan 8.5 must say it. Cost about 20 to 80 US cents.
3. **Option F.** The grammar can read a known report with no model. A free tier for every user, with no download, is possible after stage 1. That is a product decision.
4. **60 % or 70 %.** The plan's acceptance bar and its kill rule conflict. This document picks 70 %.

## 9. Sources

Repository: `packages/engine/src/printed-check.ts` (`indexPages`, `preparePrintedCheck`), `packages/engine/src/printed-open.test.ts`, `packages/engine/fixtures/printed-open/*.txt`, `packages/engine/fixtures/printed-layouts/` (233 pages), `apps/api/src/modules/extraction/extraction.service.ts` (`readPages`), `apps/api/src/printed-check-unconnected.test.ts`, `docs/architecture/medgemma-integration-plan.md` (sections 3, 4.2, 7.3, 8, 12.1), PR 87.

Patterns:

- Allowlist before deny list: OWASP Input Validation Cheat Sheet, https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html
- Parse, do not validate: Alexis King, 2019, https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/
- Correlated failures of independent versions: J. C. Knight and N. G. Leveson, "An experimental evaluation of the assumption of independence in multiversion programming", IEEE Transactions on Software Engineering, 1986.
- Rule of three: J. A. Hanley and A. Lippman-Hand, "If nothing goes wrong, is everything all right?", JAMA, 1983.
