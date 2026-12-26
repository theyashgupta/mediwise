import { en } from "./en";
import type { Locale } from "./locales";

export type Messages = typeof en;

let hindi: Messages | undefined;

export const messages: Record<Locale, Messages> = {
  en,
  get hi() {
    return hindi ?? en;
  },
};

export async function loadHindi() {
  hindi ??= (await import("./hi")).hi;
}

export { defaultLocale, intlTag, isLocale, localeNames, locales, type Locale } from "./locales";
