import type { Session } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import {
  defaultLocale,
  intlTag,
  isLocale,
  loadHindi,
  type Locale,
  messages,
} from "@/config/messages";
import { queryClient } from "@/config/query-client";
import { supabase } from "@/lib/supabase";
import { tryStorage } from "@/common/utils/try-storage";

const storageKey = "locale";
const listeners = new Set<() => void>();
let current: Locale = defaultLocale;
let preference: Locale | undefined;
let accountSave = Promise.resolve();
let accountLocaleReady = Promise.resolve();

/**
 * Reads the stored locale, falling back to English.
 *
 * @remarks
 * Storage can throw in private windows, so a failure means the default.
 */
function readLocale(): Locale {
  try {
    const stored = localStorage.getItem(storageKey);
    return isLocale(stored) ? stored : defaultLocale;
  } catch {
    return defaultLocale;
  }
}

/** The router may already have removed a landing language from the URL before React starts. */
export function initializeLocale() {
  return applyLocale(preference ?? readLocale());
}

export function getLocale() {
  return current;
}

function rememberLocale(locale: Locale) {
  preference = locale;
  tryStorage(() => localStorage.setItem(storageKey, locale), undefined);
}

/**
 * Keep the visible language unchanged until its catalog is ready.
 *
 * @remarks
 * The API writes report text in the active locale, so a change refetches every query.
 * `index.html` sets `lang` from the same storage key before first paint.
 */
async function applyLocale(requested: Locale) {
  preference = requested;
  let locale = requested;
  if (locale === "hi") {
    try {
      await loadHindi();
    } catch {
      locale = defaultLocale;
    }
  }
  if (requested !== preference) return;
  const changed = current !== locale;
  current = locale;
  if (changed) void queryClient.invalidateQueries();
  document.documentElement.lang = locale;
  listeners.forEach((listener) => listener());
}

/**
 * Switches the language on this device and saves it to the account when signed in.
 *
 * @remarks
 * The account copy lives in Supabase `user_metadata`, so another device picks it up at sign-in without a migration.
 */
export async function setLocale(locale: Locale) {
  rememberLocale(locale);
  const save = accountSave.then(() => saveAccountLocale(locale));
  accountSave = save.catch(() => undefined);
  await Promise.all([applyLocale(locale), save]);
}

async function saveAccountLocale(locale: Locale) {
  const { data } = await supabase.auth.getSession();
  if (preference === locale && data.session && data.session.user.user_metadata.locale !== locale) {
    await supabase.auth.updateUser({ data: { locale } });
  }
}

/**
 * Adopts a supported `lang` search parameter as the device locale and removes it from the URL.
 *
 * @remarks
 * The landing is another origin and cannot share `localStorage`, so its links carry the choice as `?lang=`.
 * It only sets the device value, so `syncLocale` still lets the account value win after sign-in.
 */
export function adoptLangParam(url: URL) {
  const lang = url.searchParams.get("lang");
  if (!isLocale(lang)) return false;
  url.searchParams.delete("lang");
  rememberLocale(lang);
  return true;
}

/**
 * Reconciles this device with the account after sign-in.
 *
 * @remarks
 * The account choice wins when it exists. An account without one takes the choice made on this device, such as on the sign-in page.
 */
export async function syncLocale(session: Session) {
  const saved: unknown = session.user.user_metadata.locale;
  if (isLocale(saved)) {
    if (saved !== preference || saved !== current) {
      rememberLocale(saved);
      accountLocaleReady = applyLocale(saved);
      await accountLocaleReady;
    }
    return;
  }
  const locale = preference ?? readLocale();
  if (locale !== defaultLocale) await supabase.auth.updateUser({ data: { locale } });
}

export function waitForAccountLocale() {
  return accountLocaleReady;
}

export function useLocale() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getLocale,
    getLocale,
  );
}

export function useT() {
  return messages[useLocale()];
}

/**
 * Returns the message tree of the active locale outside React, such as in a toast or a schema.
 *
 * @remarks
 * Call it when the text is shown, not at module load, so a later switch takes effect.
 */
export function getT() {
  return messages[getLocale()];
}

export function getIntlTag() {
  return intlTag(getLocale());
}
