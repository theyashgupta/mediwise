import { plural } from "../plural";
import { formatCount } from "../locales";

export const report = {
  title: "Your report",
  markerCount: (count: number) =>
    plural("en", count, {
      one: `${formatCount("en", count)} marker`,
      other: `${formatCount("en", count)} markers`,
    }),
  loadError: "We could not load this report.",
  readError: "We could not read this report.",
  deleted: "We deleted the report.",
  dateAmbiguous: "Check the report date. The lab printed it in a form that can read two ways.",
  compare: "Compare reports",
  export: "Export for doctor",
  delete: "Delete report",
  paused: "Reading is paused for now. We will read your report when reading starts again.",
  reading: "We are reading your report. This page updates when it is ready.",
  readAgain: "Read it again",
  sections: {
    nav: "Report sections",
    markers: "Markers",
    followUps: "Follow-ups",
    unmeasured: "Unmeasured",
    doctorQuestions: "Questions for your doctor",
  },
  status: {
    draft: "Uploading",
    queued: "Queued",
    processing: "Reading",
    paused: "Paused",
    done: "Ready",
    failed: "Could not read",
  },
  summary: {
    score: (score: number | null) => `Your score is ${score}.`,
    coverage: (panel: string, measured: number, core: number) =>
      `${panel}, ${formatCount("en", measured)} of ${formatCount("en", core)} core markers`,
    verdictHint:
      "This sentence counts only the markers in your score that have a calibrated range. The report title counts all markers.",
    capped: (measured: number, core: number) =>
      `We capped the score. This report has ${formatCount("en", measured)} of ${formatCount("en", core)} core markers.`,
    tiers: {
      apex: "Apex",
      platinum: "Platinum",
      gold: "Gold",
      silver: "Silver",
      bronze: "Bronze",
    },
    panels: {
      partial: "Partial panel",
      comprehensive: "Comprehensive panel",
      standard: "Standard panel",
    },
  },
  labs: (names: string[]) => `${names.length === 1 ? "Lab" : "Labs"}: ${names.join(", ")}`,
  rename: {
    open: "Rename",
    label: "Report title",
    help: "MediWise makes the title from the dates and the contents of the report.",
    save: "Save title",
    cancel: "Cancel",
    restore: "Use the title MediWise made",
    saveError: "We could not save the title. Try again.",
    characters: (count: string, max: string) => `${count} of ${max} characters`,
  },
  note: {
    label: "Notes for this visit",
    help: "MediWise does not read this note. Your doctor sees it on the export.",
    placeholder: "Example: I felt tired for two weeks before this test.",
    saving: "Saving",
    saved: "Saved",
    saveError: "We could not save the note. Click outside the field to try again.",
    characters: (count: string, max: string) => `${count} of ${max} characters`,
  },
  patterns: {
    title: "Patterns",
    description: "Signals that come from two or more markers.",
    markers: "Markers in this pattern",
    whatToDo: "What to do: ",
    sources: (count: number) => `Sources (${formatCount("en", count)})`,
  },
  findings: {
    title: "Findings",
    description: "What changed since your last report, and which results go together.",
    cited: "Cited in this finding",
  },
  settled: {
    title: "Settled",
    description:
      "A later report answers these results. Each line is copied from the printed reports.",
    settledBy: (date: string, lab: string | null) =>
      lab ? `Settled by the ${lab} report of ${date}.` : `Settled by the report of ${date}.`,
  },
  sequence: {
    confirmedBy: (date: string, lab: string | null) =>
      lab
        ? `The ${lab} report of ${date} repeats this result.`
        : `The report of ${date} repeats this result.`,
    steps: "Results in date order",
  },
  links: {
    loadError: "We could not load all your reports.",
    title: "Linked reports",
    description:
      "A repeat or a second opinion of a report. A later report can settle a line of an earlier report.",
    repeatOf: (report: string) => `Repeat of ${report}`,
    secondOpinionOf: (report: string) => `Second opinion of ${report}`,
    repeatedIn: (report: string) => `Repeated in ${report}`,
    secondOpinionIn: (report: string) => `Second opinion in ${report}`,
    proposed: "MediWise found this pair. Confirm it if the later report repeats the same test.",
    detected: "MediWise linked these reports because both have the same study within 90 days.",
    undo: "Remove link",
    confirm: "Confirm link",
    dismiss: "Remove link",
    otherReport: "Report",
    kind: "Kind",
    kinds: { repeat: "Repeat", second_opinion: "Second opinion" },
    add: "Link reports",
    adding: "Linking",
    failed: "We could not save the link. Try again.",
  },
  moveFirst: {
    title: "Move first",
    more: (count: number) => `${formatCount("en", count)} more`,
  },
  narrative: {
    title: "What your report says",
    headings: {
      "The headline": "The headline",
      "What stands out": "What stands out",
      "What looks good": "What looks good",
      "What to do next": "What to do next",
    },
  },
  translation: {
    writing: "We are writing this report in your language. Some text shows in English until then.",
    failed: "We could not write all of this report in your language. Some text shows in English.",
  },
  followUps: {
    empty: "This report has no follow-ups.",
    next: "Next: ",
    kinds: { retest: "Retest", supplement: "Supplement", measure: "Measure" },
  },
  unmeasured: {
    empty: "This report has every core marker.",
    intro:
      "This report does not have these markers. A report with more markers makes your score more accurate.",
  },
  doctorQuestions: {
    empty: "This report has no questions for your doctor.",
    intro: "Take these questions to your next doctor visit.",
    copyAll: "Copy all",
    copied: "We copied the questions.",
    copyError: "We could not copy the questions. Select the text and copy it.",
  },
  markers: {
    all: "All",
    filterLabel: "Filter markers",
    shown: "markers shown",
    noneInFilter: "No marker on this report has this status.",
    ratios: "Ratios",
    unmapped: "Not recognised",
    unmappedNote: "We could not match this marker. We did not score it.",
    noValue: "No value",
  },
  studies: {
    title: "Studies",
    description:
      "MediWise copies these words and values from the printed reports. It does not read scan images or ECG traces.",
    kinds: {
      xray: "X-ray",
      ultrasound: "Ultrasound",
      ct: "CT scan",
      mri: "MRI scan",
      ecg: "ECG",
      examination: "Examination form",
      pathology: "Pathology report",
      other: "Study",
    },
    impression: "Impression",
    impressionLabels: { ecg: "Printed interpretation", examination: "Doctor's verdict" },
    noImpression: "The report prints no impression.",
    result: "Result",
    specimen: "Specimen",
    adequacy: "Adequacy",
    measurements: "Measurements",
    findings: "Findings as printed",
    familyHistory: "Family history",
    image: (name: string) => `We keep the image ${name} with this study.`,
    signedBy: (name: string) => `Signed by ${name}`,
    page: (fileName: string, page: number) => `${fileName}, page ${page}`,
    imageOnly: "This is an image without a report. Upload the radiologist's report to read it.",
  },
  files: {
    title: "Other documents in this report",
    description: "We keep these files with this report. We do not read them yet.",
    identityRemoved: "We removed an identity page. MediWise does not keep ID documents.",
    skipped: (name: string) => `We skipped ${name}. This file is already in your reports.`,
    documentClasses: {
      lab_panel: "Lab report",
      imaging_report: "Imaging report",
      ecg_printout: "ECG",
      examination_form: "Examination form",
      pathology_report: "Pathology report",
      identity_document: "Identity document",
      raw_image: "Image",
      other: "Other file",
    },
  },
  deleteDialog: {
    title: "Delete this report?",
    description: "This deletes the report, its files and its values. You cannot undo this.",
    cancel: "Cancel",
    deleting: "Deleting",
    confirm: "Delete",
  },
};
