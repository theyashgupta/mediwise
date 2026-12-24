import { problemError } from "@/common/utils/problem-error";
import { api, request, send } from "@/lib/api";
import type { ProfileInput, ProfileUpdate } from "@mediwise/shared";

export async function createProfile(input: ProfileInput) {
  return request(api.profiles.$post({ json: input }));
}

export async function deleteProfile(id: string) {
  return send(api.profiles[":id"].$delete({ param: { id } }));
}

/**
 * Downloads a profile's values as a CSV blob.
 *
 * @remarks
 * Reads a blob, not text, because `Response.text()` drops the BOM that Excel needs to read the file as UTF-8.
 */
export async function exportProfileCsv(id: string) {
  const res = await api.profiles[":id"]["export.csv"].$get({ param: { id } });
  if (!res.ok) throw await problemError(res);
  return res.blob();
}

export async function getProfiles() {
  return request(api.profiles.$get());
}

export async function updateProfile(id: string, input: ProfileUpdate) {
  return request(api.profiles[":id"].$patch({ param: { id }, json: input }));
}
