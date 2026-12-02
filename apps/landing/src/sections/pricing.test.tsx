import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { messages, type Locale } from "@/config/messages";
import { facts, packs } from "@/lib/facts";
import { Pricing } from "./pricing";

const rowsOf = (html: string) => html.split("<li ").slice(1);

test.each<Locale>(["en", "hi"])(
  "the %s price list shows one row per pack with its name, price and price per report",
  (locale) => {
    const t = messages[locale].pricing;
    const rows = rowsOf(renderToStaticMarkup(<Pricing locale={locale} />));
    expect(rows).toHaveLength(packs.length);
    packs.forEach((pack, i) => {
      expect(rows[i]).toContain(`>${t.pack(pack.credits)}<`);
      expect(rows[i]).toContain(`>${pack.price}<`);
      expect(rows[i]).toContain(pack.credits === 1 ? t.forOneReport : t.perReport(pack.perReport));
    });
  },
);

test.each<Locale>(["en", "hi"])(
  "the %s price list has one primary button, in the row of the cheapest pack",
  (locale) => {
    const t = messages[locale].pricing;
    const rows = rowsOf(renderToStaticMarkup(<Pricing locale={locale} />));
    const primary = rows.filter((row) => row.includes("text-primary-foreground"));
    expect(primary).toHaveLength(1);
    expect(primary[0]).toContain(`>${t.pack(facts.cheapest.credits)}<`);
    expect(primary[0]).toContain(t.best);
  },
);

test("the price list shows no pill badge", () => {
  expect(renderToStaticMarkup(<Pricing locale="en" />)).not.toContain("rounded-full");
});
