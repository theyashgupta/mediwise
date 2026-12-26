import { expect, test } from "vitest";
import {
  derived,
  hindiSentences,
  markers,
  markerText,
  studyMarkers,
  textLocales,
  type Marker,
} from "./catalog/index.js";
import { followUpTemplates } from "./follow-ups.js";
import { forbiddenWords } from "./forbidden-words.js";
import { localizeFollowUp } from "./localize.js";

const entries = [...markers, ...derived, ...studyMarkers];
const kinds = ["supplement", "retest", "measure"] as const;
const doseWords = new Set(
  ["dose", "doses", "खुराक", "डोज", "डोज़"].map((word) => word.normalize("NFC")),
);
const sentences = entries.flatMap((entry) =>
  textLocales.flatMap((locale) => {
    const text = markerText(entry, locale);
    return [
      text.description,
      text.whatItIs,
      text.whyItMatters,
      text.whatMovesIt,
      text.southAsianNote ?? "",
    ].flatMap(hindiSentences);
  }),
);

function catalogProse(next: string) {
  return sentences.filter((sentence) => next.includes(sentence));
}

test("the prose check detects the old LDL retest instruction", () => {
  const ldl = markers.find((entry) => entry.key === "ldl_cholesterol")!;
  const next = `${ldl.whatMovesIt} Book a retest in 8 to 12 weeks. Take both reports to your doctor.`;
  expect(catalogProse(next)).toEqual(expect.arrayContaining(hindiSentences(ldl.whatMovesIt)));
});

test.each(entries)("$key needs only its name for the next step", (entry) => {
  const stub = { name: entry.name } as Marker;
  for (const template of Object.values(followUpTemplates)) {
    expect(template(stub).next).toBe(template(entry).next);
  }
});

test.each(entries)("$key next steps omit catalog prose and medicine words", (entry) => {
  const steps = kinds.flatMap((kind) => {
    const row = { kind, markerKey: entry.key, ...followUpTemplates[kind](entry) };
    return [row.next, localizeFollowUp(row, "hi").next];
  });
  for (const locale of textLocales) {
    for (const rule of markerText(entry, locale).textRuleFollowUps ?? []) steps.push(rule.next);
  }
  for (const next of steps) {
    expect(catalogProse(next), next).toEqual([]);
    const words = forbiddenWords(next).filter((word) => !doseWords.has(word.normalize("NFC")));
    expect(words, next).toEqual([]);
  }
});
