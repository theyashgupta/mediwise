import { buildSuggestions, type TextLocale } from "@mediwise/engine";
import { loadAttentionInput } from "../dashboard/index.js";
import { getOwnedProfile } from "../profiles/index.js";

/** Catalog suggestions need neither Claude calls nor persisted results. */
export async function getSuggestions(userId: string, profileId: string, locale: TextLocale) {
  await getOwnedProfile(userId, profileId);
  const { visits, alerts } = await loadAttentionInput(userId, profileId);
  return { suggestions: buildSuggestions(visits, alerts, locale) };
}
