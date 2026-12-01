import { sanitizeHtml } from "@/common/utils/sanitize-html";
import snapshot from "../../../../content/legal.en.json";

export { contact } from "@mediwise/shared";

export const washingtonSectionId = "washington";

export type PolicyPage = "terms" | "privacy" | "refunds" | "contact";

export type PolicySection = {
  id: string;
  title: string;
  heading: string;
  body: string;
  regions: PolicySection[];
};

type Policy = { title: string; html: string; updatedAt: string; sections: PolicySection[] };

const regionGroup = "Where you live";
const regionHeadings = ["India", "EU, EEA and UK", "United States", "All other countries"];

export const policyLinks = [
  { page: "terms", to: "/terms" },
  { page: "privacy", to: "/privacy" },
  { page: "refunds", to: "/refunds" },
  { page: "contact", to: "/contact" },
] as const;

/**
 * Splits sanitized policy HTML at each h2 and puts the regional notices under "Where you live".
 *
 * @remarks
 * The split only regroups the CMS HTML, so every heading and sentence stays word for word. A heading that the
 * region list does not name stays a top-level section.
 */
function toSections(html: string) {
  const sections: PolicySection[] = [];
  for (const chunk of html.split(/(?=<h2>)/)) {
    const match = /^<h2>([\s\S]*?)<\/h2>/.exec(chunk);
    const heading = match?.[1] ?? "";
    const title = heading.replace(/<[^>]*>/g, "");
    const id = title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const section = { id, title, heading, body: chunk.slice(match?.[0].length ?? 0), regions: [] };
    const parent = sections.at(-1);
    if (parent?.title === regionGroup && regionHeadings.includes(title))
      parent.regions.push(section);
    else sections.push(section);
  }
  return sections;
}

export const policies = Object.fromEntries(
  policyLinks.map(({ page }) => {
    const { title, html, updatedAt } = snapshot.pages[page];
    const clean = sanitizeHtml(html);
    return [page, { title, html: clean, updatedAt, sections: toSections(clean) }];
  }),
) as Record<PolicyPage, Policy>;

/**
 * Lists the ids of the section and the regional notice that hold the element with this id.
 *
 * @returns An empty list when no section holds the id.
 */
export function sectionsHolding(sections: PolicySection[], id: string) {
  const holds = (section: PolicySection) =>
    section.id === id || `${section.heading}${section.body}`.includes(`id="${id}"`);
  for (const section of sections) {
    const region = section.regions.find(holds);
    if (region) return [section.id, region.id];
    if (holds(section)) return [section.id];
  }
  return [];
}
