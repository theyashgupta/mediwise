# Printed-line check: decision (MEDI-258)

1. **Pick: option E, a closed page grammar with a matching phone read.** The API accepts a phone read only when a fixed grammar knows every line of the report, and the phone rows equal the rows that the grammar reads.
2. **Why:** the current check skips the lines that it does not know, so each new layout can add a wrong accept. Under E, a report with a line that the grammar does not know cannot be accepted. It goes to Claude.
3. **Bound:** by construction, a wrong accept needs one of 5 named causes. 3 are finite lists that tests can cover (list entries, state cells, cell types). 1 is open: the free text slots (letterhead lines and IDs). 1 is text that no reader can tell apart from a true result, which the paid Claude read has too. Measured: not yet. Section 4 sets the bar. **The 4 adversarial reviews of this document did not converge:** they found 5, 2, 2 and 2 new wrong accepts in the rules. Each was closed by a general rule, but the next review still found more. Section 9 lists the cases that stay open.
4. **Cost:** more reports go to Claude than with the current check. The rate on real reports is not measured. A fallback costs about 0.1 to 0.4 US cents, and each user gets 3 free fallbacks a month (plan 4.2).
5. **Free tier:** the promise becomes "free on report layouts that MediWise can check". The phone model adds safety, not coverage. The beta can open only when real-sample acceptance is 75 % or more at the lower 95 % bound, and E may take a long time to reach it.

Status: decision, made by the card without the approval of Yash, as the card permits. Written 2026-12-26 on `origin/main` `f515197c`. No product code changes. The check stays unconnected. Section 9 records what the adversarial review of this document found and how the rules changed.

## 1. What the 4 review rounds found

The check of MEDI-256 has 9 known wrong accepts (`printed-open.test.ts`, each a `test.fails`) and 2 known gaps with no test (plan 12.1). The 4 review rounds found 12, 5, 8 and 7 new wrong accepts. The rounds did not record how many pages they tried, so these counts are not rates.

The wrong accepts are of two kinds:

| Kind | What goes wrong | Examples from the fixtures |
| --- | --- | --- |
| **Context** (most) | The row is printed on the page, but it is not a current patient result for this marker and specimen | Quality-control tables, interpretation guides, quoted examples under Remarks, "Last visit", previous columns, reference tables, 24 hour urine as blood, a second block with a different value |
| **Token** | The printed token means something other than what the check read | Thousands separator read as a decimal, day-first or month-first dates, a method prefix or qualifier left out of the name, a dropped Rh sign |

**Copying is already proven.** The mutation test (0 of 53,915 wrong rows pass) and the replay test (all 155 invented or wrong-value rows fail) in `printed-check.test.ts` show that the check catches a value that is not on its line. The open problem is meaning: is this printed line the current result?

**Why the patch rounds do not converge.** `indexPages` in `printed-check.ts` skips a line that it cannot parse (`continue`). The context rules are patterns that mark a section as "not a result": quality control, history, reference and some others. So the check works as a deny list over an open set of layouts. A title that the list does not hold, for example `Level 1 Control`, is ignored, and the rows below it pass. Each new layout can bring a new title. No count of patches closes an open set.

## 2. The kinds of bound

This document uses one unit: **a report that is accepted whole and holds at least one wrong row.** A wrong row that R2 or another rule sends to Claude is not a wrong accept.

| Kind | What it proves | Example |
| --- | --- | --- |
| **By construction** | A property of the code that holds for every input. Shown by a short argument plus must-fail tests | "A line with no known kind sends the report to Claude" |
| **Held-out** | A rate on reports that the authors of the rules did not see. With 0 failures in n independent reports, the 95 % upper bound is about 3 / n (the "rule of three") | 0 in 200 gives about 1.5 %. 0 in 300 gives about 1 % |
| **Fitted** | Nothing about new pages. The rules were fixed until these pages passed | The 0 of 544 wrong cases of MEDI-256 |

No option proves a rate on unseen real reports from code alone. An option can prove by construction which pages it can accept. Then a held-out count measures the rate on those pages.

## 3. The options

### Option A: positive layout allowlist (from the card)

Accept a row only when the page matches a layout class that is identified and proven by fixtures. Other pages go to Claude.

- **Bound:** depends on what "matches a class" means. If a class match looks at some features of the page (a known header, a known title) and ignores the other lines, then A is still a deny list inside each class. The `quality-status` open page has a known header (`Test  Result  Unit`) and a known panel title (`Biochemistry`), and the unknown `Level 1 Control` line is what changes the meaning. A partial match accepts it.
- **With a full match** (every line has a known kind, every slot typed), A becomes option E.
- **Fallback cost:** not measured.
- **Free tier:** "free on supported layouts".

### Option B: two independent reads must agree (from the card)

The phone model and a deterministic parser of the API both read the page. The rows must agree. The check is only a tie rule.

- **The API has no deterministic row parser today.** `readPages` in `extraction.service.ts` returns page text only. The only parser is `indexPages` inside the check. So B needs new code.
- **Bound: none by construction.** The two reads are not independent on the pages that matter. A parser that reads `pdftotext` lines and skips unknown lines reads `Glucose  126  mg/dL` under `Level 1 Control` as a result. A language model that reads the same text can read it in the same way. When the error is in the page and not in the reader, two readers agree on the wrong row. Knight and Leveson (1986) measured this for programs written independently to one specification: their failures were correlated. A product of two error rates is not a valid bound.
- **What B adds:** a second read catches some reader errors that the other reader does not make, for example a parser that takes the wrong column. Option E keeps this part, but does not count it as independent.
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

**Rule 1, closed world.** The API reads the whole report, all pages in order, with one grammar and one state that carries from page to page. Each non-blank line must match exactly one line kind:

| Line kind | What it may hold | Slot rule |
| --- | --- | --- |
| Letterhead | Lines at the top of page 1, before the first closed-kind line, only when no closed kind matches | A free slot (see below). On a later page, a line is letterhead only when it is identical to a letterhead line of page 1 and comes before the first other line of that page |
| Result title | A section that holds current results, with its specimen | **An exact whole string** from a fixed list, after case and space folding. No pattern with a free part |
| Skip title | A section whose rows are not current results | An exact whole string from a fixed list |
| Column header | The columns of the table below | Every column name is an exact string from a fixed list, and its role (result, unit, range, previous, flag) is fixed |
| Result row | One row under a known header | **Columns by position:** the row has exactly one cell for each header column. A blank cell gives no kind. Each cell has a type. **Name:** an exact catalog alias after case and space folding only, with no removal of brackets and no split into parts. **Value:** a numeral that matches `-?\d+([.,]\d+)?` and is not 1 to 3 digits, a mark and 3 digits, or, as a separate form, a grouped number with 2 or more comma groups (`1,50,000`), or a listed text result. So `4.500`, `4,500`, `1.020` and `0.500` have no kind. The last two cost acceptance. Unit, range and flag: exact forms from fixed lists. The value must be in the result column |
| Label line | `Label: value` | The label is an exact string from a fixed list. **The value has a type:** a date, a time, an ID (letters, digits and `-` or `/`, no space, at most 20 characters, and a free slot), or a word from a fixed list. A prose value has no kind |
| Footer | Page numbers, end-of-report marks | An exact string, or `Page n of m` |

The closed kinds are tried first. **A line that has the shape of a closed kind but fails its type or its state step has no kind. It is never letterhead.** A test checks that no fixture line matches two closed kinds. A line with no kind sends the report to Claude (`out_of_class`).

**Free slots.** A letterhead line and an ID value are the only free text. A free slot holds no catalog alias, no number with a unit, and no word from the context list (control, level, qc, previous, last, earlier, example, reference, interpretation, history, trend, cumulative, target, guide) or the specimen list (urine, fluid, csf, stool, serum, plasma). To find the words: remove dots, fold case, split on every other character that is not a letter or digit and at each change between letters and digits, then match each word and each word prefix against the lists. So `QCL1CONTROL`, `Controls`, `(Control)` and `Q.C.` all fail. Cause 4 of the proof covers every free slot.

**Rule 2, state.** The state is a small table: section (result or skip), specimen, header, collection date. Each pair of (state, line kind) has one fixed next state. These rules hold:

- The state holds: section (result or skip), specimen, header, collection date, page number and the letterhead lines of page 1.
- The start state has no section, so a header or a row before the first result title has no kind.
- A row must come directly after a header or another row. A line above a row cannot join the name, so a wrapped qualifier has no way in.
- A page break keeps the section and the specimen, but clears the header. Each page needs its own header before its rows.
- A result title while the state is skip sends the report to Claude, even with a footer or label line between them. So "the last title wins" cannot turn history rows into current rows.
- The specimen comes only from the result title. A specimen label that differs from the title sends the report to Claude.
- One collection date for each report. A second, different collection date sends the report to Claude.
- Every result row needs a known header above it in the same section. A row with no header has no kind.

**Rule 3, exact match.** The phone rows must equal the grammar rows: the same set of rows, and for each row the same name, value, unit, range and specimen. A missing row, an extra row or one different field sends the report to Claude (`text_mismatch`). This overrides the lenient parts of L3 and L4 in plan 8.2 ("a missing unit passes", "a missing range passes"). A missing `panels` entry also fails. Two different current values for one name and specimen in the report send it to Claude (`conflict`).

**Proof by construction.** If E accepts a report, every line has a kind, every slot except the free slots has a closed type, and each accepted value is a result cell of a row under a known header in a result section, after a state path of the fixed table. So a wrong accept needs one of these 5 causes:

1. **A closed list entry that is wrong.** A title, column name or label on a list that can also mean "not a current result". Finite: one must-fail fixture for each entry.
2. **A wrong cell of the state table.** A (state, kind) pair whose next state is wrong. Finite: one must-fail fixture for each cell.
3. **A wrong cell type rule or column rule.** A name, value, unit or range form that the grammar types wrong, or a cell given to the wrong column, for example a name rule that drops a bracket qualifier and reads `Vitamin D (1,25-Dihydroxy)` as plain vitamin D. Finite: one must-fail fixture for each type rule.
4. **The free slots.** A letterhead line or an ID that changes the meaning of the report, with no word from the context or specimen list, for example a new phrase for a control run. These are the only open slots. The context word list makes it smaller. It does not close it: "Proficiency testing sample", "Amended, values superseded by report 4411" or "Demonstration report" hold no listed word. Each adversarial round must attack them.
5. **Text that no reader can tell apart from a true result page.** For example, a control table printed under a normal title and header, with no other sign. A Claude read of the same page gives the same wrong value, so the free tier is no worse than the paid tier here.

**The phone read is a cross-check, not an independent reader.** It reads the same `pdftotext` text, and the specimen of its rows goes through the same `specimen()` mapping. It catches some grammar errors, for example a wrong column. The bound does not depend on it.

**What changes in practice:** a report with a line that the grammar does not know cannot be accepted. A new layout needs new list entries, and each entry raises acceptance. So the rounds of work now converge on the side of safety, except for cause 4.

**The 9 open cases and the 2 gaps, by hand under E** (not run, read from the fixture pages):

| # | Open case | Why E rejects it |
| --- | --- | --- |
| 1 | Interpretation guide | `Fernbell Diagnostics` is letterhead. `Fasting glucose thresholds` and `Interpretation  Guide` are not exact list entries, or `Interpretation Guide` is a skip title. Either way the glucose row is not a current result |
| 2 | Quality-control title | Line 1 is a header in the start state. Also, `Test  Quality control` has a column that is not on the list, and `Level 1 Control` is on no list and holds context words |
| 3 | Quoted value under Remarks | The header comes before any result title (start state). Also, `Example quoted from the training sheet:` has no kind |
| 4 | 24 hour urine as blood | `Protein  Present` is a row with no header above it |
| 5 | Earlier result after "Last visit" | `Last visit date` is not on the label list |
| 6 | Second block, different value | Line 1 is a row in the start state |
| 7 | Wrapped name, different value | Line 1 is a row in the start state. `HDL` alone and `Volume  Adequate` have no kind |
| 8 | Control table with a target column | `Level 1 Control` is not on a list |
| 9 | Name without `1,25-Dihydroxy` | Line 1 is a row in the start state. `1,25-Dihydroxy  Method RIA` has no kind |
| gap 1 | One sex or risk range alone, no header | The row is in the start state, with no header |
| gap 2 | History section with an unknown title | The title is not on a list |

Cases 4, 6, 7, 9 and gap 1 reject under rule 1 or rule 2 before rule 3 runs. Stage 1 adds a variant of each that reaches rule 3: it adds a result title and a header, and names the wrong field. Case 4: a `24 hr urine` title, and a phone row with a blood panel (wrong specimen). Case 6: a two-block header, so both creatinine values stay (`conflict`). Case 7: both HDL values on full rows with the full name (`conflict`). Case 9: a row `1,25-Dihydroxy Vitamin D`, and a phone row `Vitamin D` (wrong name). Gap 1: a range cell with two sex ranges, and a phone row with one (wrong range). Each must reject. Gap 1 touches a protected test that permits one sex range alone (plan 12.1). The grammar card must decide that test in the open, not change it to pass.

**Fallback cost:** E accepts fewer reports than the current check. A row with no header has no kind, and about 70 of the 233 made-up layout pages have no header line (a count by the reviewer, not checked again). Real reports hold notes, disclaimers and signatures that a strict grammar does not know at first. The rate on real reports is **not measured**.

**A relaxation is a design change.** A rule such as "prose after the last result row is a footer" raises acceptance, but it opens a slot: a footer note can say that the rows above are from a control run. Each relaxation needs its own must-fail cases and one fresh adversarial round.

### Option F (not picked): the grammar alone, with no phone model

When the grammar reads a report in full, the grammar is a complete reader of that report. The API could then read such a report with no model and no Claude, for every user, on the web too.

- **Bound:** the same 5 causes as E. Only the cross-check of the phone read is lost.
- **Effect:** it changes decisions of Yash: the free tier would not need the 4.7 GB download, and web users would get it too. This card does not change a product decision. Section 8 lists it for Yash.

### Option G (not picked): Claude checks each phone read

A short Claude call answers "does each row come from the current results?" for each free read.

- **Bound:** none by construction. It moves trust from the phone model to Claude.
- **Cost:** about the input part of an extraction call, plus a short answer. Output is 63 % to 77 % of the extraction cost of 0.05 to 0.29 US cents (plan section 3), so the input part is roughly 0.01 to 0.1 US cents. This is an estimate from the plan numbers, not measured.
- **Conflict:** it breaks the decision "Claude is the fallback and the paid path" and the "0 Claude" free tier.

### Summary

| Option | Bound by construction | Held-out number today | Fallback rate | Free tier wording |
| --- | --- | --- | --- | --- |
| A, partial match | No | None | Not measured | Supported layouts |
| B | No (correlated readers) | None | Not measured | Unchanged |
| C | Yes, per lab | None | Not measured, probably high | Named labs |
| D | No | None | Lowest | Unchanged, plus a step |
| **E (pick)** | **Yes: 5 named causes, 3 finite, 1 open (free slots), 1 shared with Claude** | **None yet** | **Not measured** | **Layouts MediWise can check** |
| F | Same as E, no cross-check | None | Same as E | Changes Yash's decision |
| G | No | None | Same as today | Breaks "0 Claude" |

## 4. Proof bar

Two stages. A real phone-read number can only exist after stage 1, because only a connected chain sees real phone reads.

### Stage 1: before MEDI-254 connects the chain

Each bar is a test or a count in the repository. All data is made-up, except item 8.

1. **Line insertion test.** For each made-up report that E accepts, insert one line from a pool at each line position. The pool holds every line from the 10 open pages, the context lines of the review fixtures, `Level 1 Control Panel`, label lines with prose values, and random prose. **0 reports accepted.**
2. **Slot test.** For each closed list entry, a fixture with one extra word (`Level 1 Control Panel`, `Previous Lipid Profile`). For each label, a fixture with a prose value (`Method: values copied from the report of 12/03/2024`). For each free slot, a fixture with a context or specimen word (`Sample ID: QC-LEVEL1-CONTROL`, `Sample ID: QCL1CONTROL`, letterhead `24 hr urine`). A label with a prose value at the top of page 1, which must not become letterhead. A page 1 letterhead line repeated above a row on page 2 (`Direct` above `Bilirubin  0.3  mg/dL`). **All reject.**
3. **State table test.** One must-fail fixture for each (state, line kind) cell, including a result title after a skip title (also with a footer between them), a page break inside a skip section, a specimen label that differs from the title, and a second collection date. **All reject.**
4. **Cell type and column test.** One must-fail fixture for each type rule, a row with a blank result cell under `Test  Result  Previous  Unit`, including `Vitamin D (1,25-Dihydroxy)` read as vitamin D and `Total WBC Count  4.500  /cumm` read as 4.5. **All reject.**
5. **Open cases.** The 9 cases of `printed-open.test.ts` lose `test.fails`. The 2 gaps get tests. Each of cases 4, 6, 7, 9 and gap 1 also gets a variant that reaches rule 3, with its wrong field named (section 3, option E). **All reject.**
6. **The bars that hold today stay:** the 5 golden text reports accepted whole, 264 of 264 rows. Mutation 0 of 53,915 or more. Replay: all 155 invented or wrong rows fail. The 544 wrong cases of the layout fixtures: 0 accepted (fitted, a regression bar only). If a golden report has a line that the grammar does not know, the grammar gets an entry for it. The bar does not drop.
7. **Two fresh adversarial rounds in a row with 0 wrong accepts.** Each round is a reviewer who did not write the grammar, with at least 50 new made-up pages, and the task "write a report that E accepts with a wrong row". At least 10 pages of each round attack the free slots. Each round records its page count. The open-world check gave 12, 5, 8 and 7 here.
8. **Real samples, counts only, local.** Run E on the real text-layer PDFs with expected rows. N counts each such PDF. Scans and Hindi pages are left out, because the phone never reads them (`weak_input`). Record N, the reports accepted (n), the wrong accepts (must be 0) and the bound 3 / n. Today there are no expected rows for the real PDFs (section 8, item 1). With 15 accepted reports the best bound is about 18 % (the exact bound, 1 minus 0.05 to the power 1/15). That is a weak claim, and the result must say so.
9. **The gate.** MEDI-254 changes the allow list of `apps/api/src/printed-check-unconnected.test.ts` only after bars 1 to 8 hold.

### Stage 2: a closed beta, before `PHONE_READ_ENABLED` is on for all eligible users

1. **Shadow read in the beta.** For each of the first 200 reports that E accepts, the API also reads the PDF with Claude before it deletes the PDF, and compares every field of every row, and the missing rows.
2. **What it measures:** differences with Claude, not the wrong-accept rate. Claude reads the same text, so a shared error stays hidden. The grammar is frozen during the count. A grammar change restarts it.
3. **A difference is not a stop by itself.** Claude also makes errors, and its error rate on these reports is not measured. If it were 2 %, a run of 200 would have a difference about 98 % of the time. So each difference gets a review. **One difference where E was wrong stops the phone reader** until a made-up copy of the layout has a must-fail test.
4. **Pass rule:** 0 reviewed differences where E was wrong, in 200 accepted reports. That bounds the rate of E errors that Claude does not share at about 1.5 % (95 %).
5. **Why a shadow read:** the plan's kill rule "one invented value passes the API check" has no detector. The free tier deletes the PDF, and no second read exists.
6. **Review of a difference needs the PDF.** The beta must keep the PDF of a report with a difference until the review, with the consent of the user (section 8, item 2).
7. **Cost:** 200 reads at about 0.1 to 0.4 US cents, so about 20 to 80 US cents in total (plan 4.2 prices).
8. **Acceptance bar to open the beta: 75 % at the lower bound.** The plan sets 60 % accepted on the first try, and its kill rule stops the reader when more than 30 % of the first 200 reads fall back. At a true 70 % acceptance, the observed fallback is over 30 % about 47 % of the time (binomial, 200 reads). At 75 %, about 5 %. A small sample can show 75 % when the true rate is lower, so **the beta opens only when the lower 95 % bound of real-sample acceptance is 75 % or more.** The bound is one-sided and exact over N. A lower bound of 75 % with 0 rejects needs N of 11 or more. With N = 15, only 15 of 15 accepted meets it (lower bound about 82 %). 14 of 15 gives about 72 %. The 15 files are also not the beta population. Timeouts and invalid JSON also count as fallbacks, so the real margin is smaller. E may take many grammar rounds to reach 75 %.

What stays undetected after stage 2: a report where the grammar and Claude make the same error on the same text. That is cause 5, and the paid tier has it too.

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
- **The free tier covers only grammar layouts.** Coverage grows one list entry at a time, from real layouts that fall back. Until stage 2 measures it, MediWise cannot state a share.
- **The phone model adds safety, not coverage.** Each row that E accepts is a row that the grammar also read. This is the price of a bound that holds on unseen layouts.
- **The beta may start late.** The 75 % lower-bound bar of stage 2 can be far from the first grammar.
- **Kept decisions of Yash:** no hosting of MedGemma. An optional download for high-end phones (iPhone 16 Pro and newer). Claude is the fallback and the paid path. The free tier makes 0 Claude calls after the beta.

## 7. Code shape (for the card that builds the grammar)

**The grammar is new code with exact lists.** Do not reuse the current classifiers as patterns. `panelTitle` accepts any words before `Panel` or `Profile`, and `isAnnotation` and `isReportStructure` accept prose. These open slots are what the adversarial review used. The current classifiers and the 233 layout pages are a source of candidate list entries only.

```ts
type LineKind =
  | { kind: "letterhead" }
  | { kind: "title"; section: "result" | "skip"; specimen?: Specimen }
  | { kind: "header"; columns: Column[] }
  | { kind: "row"; row: GrammarRow }
  | { kind: "label"; label: KnownLabel; value: TypedValue }
  | { kind: "footer" };

type ReportRead =
  | { known: true; rows: GrammarRow[] }
  | { known: false; page: number; line: number };

/**
 * Read a whole report only when every non-blank line has a known kind and a legal state step.
 *
 * @remarks
 * One state crosses page breaks, so a skip section on one page cannot end at the top of the next.
 */
export function readReport(pages: readonly string[]): ReportRead {
  const rows: GrammarRow[] = [];
  let state = startState;
  for (const [p, page] of pages.entries()) {
    if (p > 0) state = pageBreak(state);
    for (const [i, text] of page.split(/\r?\n/).entries()) {
      if (!text.trim()) continue;
      const line = classify(text, state);
      const next = line && step(state, line);
      if (!next) return { known: false, page: p + 1, line: i + 1 };
      state = next;
      if (line.kind === "row" && state.section === "result")
        rows.push({ ...line.row, specimen: state.specimen });
    }
  }
  return { known: true, rows };
}

/** Accept a phone read only when the grammar knows the report and reads the same rows. */
export function acceptPhoneRead(pages: readonly string[], phone: PrintedRead): PhoneVerdict {
  const read = readReport(pages);
  if (!read.known) return { ok: false, reason: "out_of_class", at: read };
  if (hasConflict(read.rows)) return { ok: false, reason: "conflict" };
  return sameRows(read.rows, phone) ? { ok: true } : { ok: false, reason: "text_mismatch" };
}
```

`step()` returns `undefined` for an illegal pair, for example a result title in a skip section. It holds the state table of rule 2. `pageBreak()` clears the header and keeps the section and the specimen.

Must-fail tests, two of many:

```ts
test("a title with an extra word is not a result title", () => {
  const page = ["Level 1 Control Panel", "Test            Result          Unit", "Glucose         126             mg/dL"];
  const verdict = acceptPhoneRead([page.join("\n")], { rows: [["Glucose", 126, "mg/dL", null, 1]], panels: ["Biochemistry"] });
  expect(verdict).toMatchObject({ ok: false, reason: "out_of_class" });
});

test("a result title after a skip section sends the report to Claude", () => {
  const page = ["Previous Report", "Biochemistry", "Test            Result          Unit", "HbA1c           6.1             %"];
  const verdict = acceptPhoneRead([page.join("\n")], { rows: [["HbA1c", 6.1, "%", null, 1]], panels: ["Biochemistry"] });
  expect(verdict).toMatchObject({ ok: false, reason: "out_of_class" });
});
```

Files:

```
packages/engine/src/
  printed-grammar.ts            line kinds, exact lists, state table, readReport()
  printed-grammar.test.ts       slot, state table and line insertion tests
  printed-check.ts              acceptPhoneRead(): grammar first, then the exact match
  printed-open.test.ts          the 9 cases lose test.fails, the 2 gaps get tests
packages/engine/fixtures/
  printed-grammar/              reports that the grammar knows, and the insertion pool
  printed-layouts/              the 233 pages of today, kept as a regression set
apps/api/src/
  printed-check-unconnected.test.ts           MEDI-254 changes its allow list after stage 1
  modules/extraction/extraction.phone-reader.ts  MEDI-254: calls acceptPhoneRead()
```

`apps/api` adds two fallback reasons to plan 7.3: `out_of_class` and `conflict`. They are values of the existing `phone_fallback_reason` column that the plan designs. No new migration.

## 8. Open items for Yash

1. **Expected rows for real reports.** Stage 1, item 8 needs the true rows of the real PDFs. Today 0 real reports have them. A bound of about 1 % needs about 300 accepted reports with 0 wrong accepts, and this Mac has 15 PDF files.
2. **Shadow read in the beta.** It breaks "0 Claude" for the first 200 accepted reports. The consent draft of plan 8.5 must say it, and must permit MediWise to keep the PDF of a report with a difference until the review. Cost about 20 to 80 US cents.
3. **Option F.** The grammar can read a known report with no model. A free tier for every user, with no download, is possible after stage 1. That is a product decision.
4. **60 % or 75 %.** The plan's acceptance bar and its kill rule conflict. This document picks 75 % at the lower 95 % bound (section 4, stage 2, item 8).

## 9. Adversarial review of this document

One subagent tried to break the bound of the first draft. It found these breaks, and the rules above now close them:

| Break | Fix in this version |
| --- | --- |
| `Level 1 Control Panel` passed as a result title, because the current `panelTitle` accepts any words before `Panel` | Exact whole strings for each list. No reuse of the current classifiers as patterns |
| Label and footer lines with a prose value (`Method: values copied from the report of 12/03/2024`) | Each label value has a type. A prose value has no kind |
| `Previous Report` then `Biochemistry`: the last title won and history rows became current | A result title after a skip section sends the report to Claude. Cause 2 (state table) added to the proof |
| A skip section at the end of page 1, rows at the top of page 2 | One state for the whole report |
| A specimen label above a blood title, a second collection date | Specimen only from the title, one collection date |
| The hand walk called lines "unknown" that the current classifiers know, and missed that rows with no header have no kind | Walk redone under the exact-list rules |
| Stage 2 claimed to measure wrong accepts, and one Claude error would stop the reader | Stage 2 measures disagreement with a frozen grammar. A difference gets a review |
| 70 % acceptance trips the 30 % kill rule about half the time | Bar raised to 75 % |
| The phone read was called an independent reader | Now a cross-check. The bound does not depend on it |
| Second review: `Vitamin D (1,25-Dihydroxy)` passed as vitamin D, because the current name normalizer removes brackets. `4.500 /cumm` could type as 4.5 | Name cells are exact aliases with no bracket removal. Ambiguous numerals have no kind. Cause 3 (cell type rules) added |
| Second review: the stage 2 bound could never be reached, and a 75 % point estimate from 15 files proves little | A pass rule on reviewed E errors. The 75 % bar uses the lower 95 % bound |
| Second review: kinds overlapped, and a letterhead repeated on page 2 had no kind | Closed kinds first. A later-page letterhead line must be identical to page 1 |
| Third review: `Sample ID: QC-LEVEL1-CONTROL` passed through the ID slot | The free slot rule covers IDs too |
| Third review: a page 1 letterhead line `Direct` repeated above `Bilirubin` on page 2 | A repeated letterhead line only at the top of its page. A row must follow a header or a row. A page break clears the header |
| Third review: the variants of cases 6 and 7 could not reach rule 3 | The variants now add a title and a header and keep both values |
| Fourth review: a blank result cell could put a previous value in the result column | Columns by position. A blank cell gives no kind. Cause 3 now names column rules |
| Fourth review: a label with a prose value at the top of page 1 became letterhead | A line with the shape of a closed kind that fails its type or state step is never letterhead |
| Fourth review: `QCL1CONTROL`, `Controls` and `Q.C.` passed the free slot word split | Dots removed, case folded, split at every non-letter-or-digit and at letter-digit changes, prefix match |
| Fourth review: the variants of cases 4, 9 and gap 1 held no wrong row | Each variant names its wrong field |
| Fourth review: the code did not clear the header at a page break | `readReport` calls `pageBreak()` |

**What stays open:**

- **Cause 4 (the free slots) is not closed.** Each adversarial round of stage 1 must attack it.
- **The reviews of this document did not converge.** They found 5, then 2, then 2, then 2 new wrong accepts in the rules. Each break was closed by a general rule (exact strings, typed cells, columns by position, the free slot rule, the state table), not by a fix for one page. That is the difference from the patch rounds of MEDI-256. But it is not proof, and the orchestrator stopped the reviews after the fourth. No review ran on the fixes of the fourth review.
- **Open cases that no single rule closes:**
  1. The context and specimen lists of the free slots are not complete. `IQC-L1` passes, because `iqc` is not a listed word and `qc` is only its suffix. Each missing word is cause 4.
  2. A decimal-comma value such as `4,50` has no ambiguity rule yet. The grammar card must decide it with a must-fail fixture.
  3. The column rule is new and has no fixtures. Two-block headers (case 6) and wrapped header lines are its first test.
- **Stop rule for E.** If stage 1 item 7 (two clean adversarial rounds in a row) still fails after 4 rounds, stop E. Then Claude stays the only reader, which is the honest floor of plan section 2.

## 10. Sources

Repository: `packages/engine/src/printed-check.ts` (`indexPages`, `preparePrintedCheck`), `packages/engine/src/printed-check.test.ts` (mutation and replay counts), `packages/engine/src/printed-sections.ts` (`panelTitle`, `isAnnotation`, `isReportStructure`), `packages/engine/src/printed-open.test.ts`, `packages/engine/fixtures/printed-open/*.txt`, `packages/engine/fixtures/printed-layouts/` (233 pages), `apps/api/src/modules/extraction/extraction.service.ts` (`readPages`), `apps/api/src/printed-check-unconnected.test.ts`, `docs/architecture/medgemma-integration-plan.md` (sections 3, 4.2, 7.3, 8, 12.1), PR 87.

Patterns:

- Allowlist before deny list: OWASP Input Validation Cheat Sheet, https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html
- Parse, do not validate: Alexis King, 2019, https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/
- Correlated failures of independent versions: J. C. Knight and N. G. Leveson, "An experimental evaluation of the assumption of independence in multiversion programming", IEEE Transactions on Software Engineering, 1986.
- Rule of three: J. A. Hanley and A. Lippman-Hand, "If nothing goes wrong, is everything all right?", JAMA, 1983.
