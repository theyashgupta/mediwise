const department =
  /^(?:bio[- ]?chemistry|(?:clinical|special|serum|blood) chemistry|ha?ematology|coagulation|(?:immuno)?serology|immuno(?:chemistry|assays?)|minerals?|hormones?|vitamins?|(?:serum |urine )?electrolytes?|lipids?|(?:renal|hepatic|kidney|liver) (?:function|enzymes)|peripheral (?:blood )?smear|differential(?: count)?|absolute(?: counts?)?|blood(?: sugar| count)?|serum|red cell indices|iron studies|repeat testing|cbc|lft|kft|rft)$/i;
const panelTitle =
  /^(?:[a-z0-9][\w &/-]+ )?(?:panel|profile|function tests?|examination|tolerance test|urinalysis|screen(?:ing)?|markers|health)$/i;
const fluidTitle =
  /^(?:urine examination report|(?:midstream |spot |24[ -]?h(?:rs?|ours?)? )?urinary (?:sediment|excretion|protein)|(?:albumin|protein)[ /-]+creatinine ratio|urine|csf|cerebrospinal fluid|(?:[a-z]+ )?fluid analysis|(?:24[ -]?h(?:rs?|ours?)? )?urine (?:routine|microscopy|chemistry|analysis|studies|biochemistry|culture)(?: (?:&|and) microscopy)?)$/i;

export function isPanel(line: string, afterExclusion = false) {
  const title = line.replace(/\s*\([a-z &]+\)$/i, "").replace(/\s+/g, " ");
  const subject = afterExclusion ? title.replace(/ (?:profile|panel|tests?)$/i, "") : title;
  return (
    department.test(subject) ||
    (!afterExclusion && panelTitle.test(title)) ||
    fluidTitle.test(title)
  );
}

export function isMethod(line: string) {
  return /^(?:method(?:ology)?\s*:|\(?(?:ise|hexokinase|urease|uricase|jaff[eé]|ferrozine|arsenazo|kinetic|ifcc|clia|eclia|elisa|hplc|enzymatic|immunoturbidimetry|colorimetr(?:ic|y)|spectrophotometry|photometry|biuret|god[- ]pod|calculated)\b)|\buv\)?$/i.test(
    line,
  );
}

export function isAnnotation(line: string) {
  return (
    (/:\s*\S/.test(line) && !/^\d/.test(line)) ||
    /[.!?]$/.test(line) ||
    /^(?:test performed by|result (?:verified|confirmed|rechecked)|(?:reference intervals?|interpretation) (?:apply|vary|depends))\b/i.test(
      line,
    )
  );
}

export function isReportStructure(line: string) {
  return (
    isAnnotation(line) ||
    isPanel(line) ||
    isMethod(line) ||
    /^(?:\W*end of (?:the )?report|page \d+|dr\.?\s|signed|digitally|electronically|authori[sz]ed|verified|consultant|signature|continued on|department of)\b/i.test(
      line,
    )
  );
}

export function isHistory(line: string) {
  return /^(?:(?:previous|past|prior|last|old|historical|earlier)\s+(?:test\s+)?(?:results?|reports?|values?|readings?|visits?|data|measurements?)|(?:patient |result |test )?history)\b|^(?:previous|historical|prior)\s*:?$/i.test(
    line,
  );
}

export function nonResultSection(line: string) {
  if (/\breport status\b/i.test(line)) return false;
  return (
    /\b(?:goals?|targets?|interpretation|interpretative|interpretive|reference (?:tables?|values?|intervals?|ranges?)|assay (?:controls?|thresholds?)|cut[ -]?offs?|quality control|decision limits?|status|classification)\b/i.test(
      line,
    ) ||
    /^(?:reference\s*:?$|controls?\s*:?$|control (?:value|sample)|normal pool|(?:negative|positive) control)\b/i.test(
      line,
    )
  );
}

export function specimen(panel: string | null) {
  if (!panel) return "blood";
  if (
    /\b(?:urine|urinary|urinalysis)\b|\b(?:albumin|protein)[ /-]+creatinine ratio \(spot\)/i.test(
      panel,
    )
  )
    return /\b(?:24\s*[- ]?h(?:rs?|ours?)?|timed)\b/i.test(panel) ? "timed urine" : "urine";
  if (/\b(?:csf|cerebrospinal|cerebro spinal)\b/i.test(panel)) return "csf";
  if (/\b(?:fluids?|pleural|ascitic|synovial|peritoneal|saliva|semen|stool|sputum)\b/i.test(panel))
    return "other";
  return "blood";
}
