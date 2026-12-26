import { links } from "./patterns/catalog.js";

export const scanClaim =
  /\b(?:scans?|ultrasounds?|sonography|x-rays?|ct|mri|imaging)(?:\s+(?:scan|report|results?|findings|of\s+(?:the|your|both)\s+(?:(?:right|left)\s+)?[a-z-]+))?(?:\s+(?:also|clearly))?\s+(?:shows?|showed|reveals?|revealed|confirms?|confirmed|detects?|detected|finds?|found)\b/i;

const oldLinks = [
  {
    title: "Fatty liver on the scan",
    question: "My scan shows a fatty liver. Which tests should I repeat, and when?",
    current: links.find(({ key }) => key === "fatty_liver_on_scan"),
  },
  {
    title: "Kidney stone on the scan",
    question: "My scan shows a kidney stone. Do my uric acid and calcium values explain it?",
    current: links.find(({ key }) => key === "kidney_stone_on_scan"),
  },
];

export function hedgeStoredFinding<T extends { kind: string; title: string; body?: string }>(
  finding: T,
) {
  if (finding.kind !== "link") return finding;
  const link = oldLinks.find(({ title }) => title === finding.title)?.current;
  if (!link) return finding;
  if (finding.body === undefined) return { ...finding, title: link.name };
  const sentences = finding.body
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => sentence && !scanClaim.test(sentence));
  const body = sentences.join(" ");
  return {
    ...finding,
    title: link.name,
    body: body.includes(link.description) ? body : [...sentences, link.description].join(" "),
  };
}

export function hedgeStoredQuestion(question: string) {
  const link = oldLinks.find((old) => old.question === question)?.current;
  return link?.askDoctor[0] ?? question;
}
