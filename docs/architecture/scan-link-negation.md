# Negation in scan links (MEDI-266)

A link now says that the scan report mentions a fatty liver or a kidney stone.
It tells the user to read the report to see what it says.
This note records what the matcher in `packages/engine/src/patterns/run-patterns.ts` does, and what it does not do.
The owner reviews the pull request. Do not merge it without that review.

## Result

- The ticket bug is fixed: "Liver free of fatty infiltration" and "Fatty infiltration: nil" give no link.
- The branch is no worse than main: it gave 0 links that main does not give, on 448 written lines and 1,000,000 random ones.
- A long run of spaces took about 7 seconds in an earlier version of this branch. It now takes milliseconds, and a test holds that.
- The matcher still links some lines that do not confirm a finding.
  The link now says the scan report mentions the finding and tells the user to read the report.
- The study alerts did not change.

## Rule

The matcher reads one sentence at a time. A sentence ends at a full stop or at a line break.

A sentence never gives a link when one of these is true:

- It holds "no", "not", "without", "negative for" or "absence of". These are the words of main.
- It holds a clause that is only a verdict, for example "nil", "none" or "no longer seen".
- The next sentence starts with such a verdict.

In other sentences, a comma or a semicolon ends a clause. A clause gives no link when one of these is true:

- It holds another negation word, for example "nil", "free of" or "absent".
- It holds a past or query word, for example "previous", "history", "known case", "removed" or "?".
- An earlier clause holds "free of", or holds "nil" before its last word.

If another clause of the sentence holds a negation word, the finding clause needs a grade or a measured size.
A limit such as "larger than 3 mm" is not a measured size.

The matcher joins some wrapped lines before it reads them. It reads a bullet list under "no evidence of" as negated.

## 35 lines that still give a link

The new sentence is true for each line because the report mentions "fatty liver" or "renal calculus".
The link does not say that the person has the finding.

A vertical bar is a line break.

```text
No evidence of:|1. Hydronephrosis|2. Renal calculus|3. Mass
No evidence of the following:|- Hydronephrosis|- Renal calculus
The following are not seen:|- Hydronephrosis|- Renal calculus
No evidence of any|renal calculus
No obvious|renal calculus
No hydronephrosis, hydroureter|renal calculus or mass
Post PCNL for renal calculus
Old renal calculus
Renal calculus expelled
Fatty liver has normalised
Fatty liver has disappeared
Fatty liver has regressed completely
Fatty liver seen on last scan. Liver is normal now
Query fatty liver
Screening for fatty liver
K/c/o renal calculus
Clinical details: renal calculus
Fatty liver.|Not demonstrated
Renal calculus was|not demonstrated
Fatty liver: NAD
Fatty liver|Normal
Fatty liver grade 0
Kidneys are normal without any|renal calculus
No evidence of hydronephrosis /|renal calculus
No hydronephrosis. Or renal calculus
Fatty liver seen in 2021 has cleared
Renal calculus treated with lithotripsy
Complaint: renal calculus
Clinical suspicion of renal calculus. Normal kidneys
To look for renal calculus
Fatty liver: 0
Fatty liver: false
Fatty liver: normal liver
Fatty liver was considered. Liver is normal
Differential for renal calculus
```

## True links lost against main

These lines have a real finding. Main gave the link, and the branch does not.

```text
Fatty liver, ascites: nil
Fatty liver, ascites absent
Mild fatty liver, gall bladder absent
Diffuse hepatic steatosis, focal lesion: nil
Right renal calculus, hydronephrosis: nil
Left renal calculus, right kidney absent
Moderate fatty liver, GB calculi: none
Grade 1 fatty liver.|Nil
Grade 1 fatty liver.|None
Fatty liver, otherwise nil
Fatty liver, nil else
Fatty liver, nil
Absent gall bladder with fatty liver
Fatty liver with absent gall bladder
Post cholecystectomy status with absent gall bladder and fatty liver
Fatty liver, Hepatitis B negative
Fatty liver, rule out hepatitis
Fatty liver;|no focal lesion
Grade 1 fatty liver with nil focal lesion
Fatty liver with negative Murphy's sign
Grade 1 fatty liver. Nil.
Ascites: No|Grade 1 fatty liver
Hydronephrosis: no|Right renal calculus 5 mm
Nil ascites, grade 1 fatty liver
Gall bladder free of calculi, grade 1 fatty liver
Right renal calculus, measuring 5 mm, hydronephrosis: nil
Bilateral renal calculi, largest 7 mm, hydronephrosis nil
Fatty liver, Gr I, ascites: nil
Hepatic steatosis S2, focal lesion absent
Right renal calculus 5 mm unchanged from previous scan
Known case of diabetes with fatty liver
Grade 1 fatty liver ? NAFLD
Fatty liver with gall bladder removed
Renal calculus:|Right: nil|Left: 5 mm
```

## True links that neither main nor the branch gives

A later instruction on this ticket asked for a link on "Grade 1 fatty liver, no focal lesion". That requirement was removed.

```text
Grade 1 fatty liver, no focal lesion
Renal calculus 5 mm, hydronephrosis not seen
Right renal calculus 5 mm, not obstructing
Right renal calculus 6 mm; not causing hydronephrosis
Left kidney shows 5 mm renal calculus, right kidney not visualised, not in renal fossa
```

## Other open cases

- "Fatty infiltration" and "steatosis" need "liver" or a word that starts with "hepat" in the same clause.
  "Grade I fatty infiltration" alone gives no link. A comma or a line break can hide a true link.
  The matcher misses "Liver is enlarged, shows diffuse fatty infiltration".
  It also misses "Liver:" followed by "Grade I fatty infiltration" on the next line.
- A clause that names the liver and the pancreas or a muscle gives no fatty liver link unless it says "fatty liver".
- Link findings and study measurement findings omit the impression from the facts they send to Claude.
  Study alerts still use the result and impression to identify a line for the doctor.
- The validator rejects direct claims such as "The ultrasound shows a stone."
  It misses passive wording such as "A stone was seen on the ultrasound."
- When MediWise displays an older report, it replaces the two exact old link titles and their matching doctor questions.
  For those links, it hides each sentence that the scan claim rule rejects. Passive wording still appears.
  It keeps the other sentences in order and appends the current catalog description once.
  If every sentence makes a scan claim, only the description appears.
  The assistant uses the current title in its context and citation labels. Its context also includes the description.
  The data download keeps the original stored text.
- Hindi translations use the exact English text as the lookup key.
  If a report already has a Hindi translation, MediWise reuses it without translating the new keys.
  The rewritten titles, bodies and questions stay in English until MediWise reads the report again.
  A new read clears the stored translation.
- Terms that the catalog does not know: "fatty change", "fatty hepatic infiltration", "NAFLD", "calculus in right kidney", "VUJ calculus", "ureteral calculus".
- A term that is split over two lines is missed.
- The word lists are open. New wording can give a wrong link, as it does on main.
- A regular expression on free text cannot reach zero wrong links. A structured negation field from the extraction step is a possible next step. It is not designed.

## All lines that lost the link

See [scan-link-negation-lines.txt](scan-link-negation-lines.txt).
