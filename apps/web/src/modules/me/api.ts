import { api, request, send } from "@/lib/api";
import type { ConsentKind, UpdateMeInput } from "@mediwise/shared";

export async function deleteMe() {
  return send(api.me.$delete({ json: { confirm: "DELETE" } }));
}

export async function exportMe() {
  return request(api.me.export.$get({ query: { files: "1" } }));
}

export async function getConsents() {
  return request(api.me.consents.$get());
}

export async function getMe() {
  const res = await api.me.$get();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function giveConsents(kinds: ConsentKind[]) {
  return request(api.me.consents.$post({ json: { kinds } }));
}

export async function updateMe(input: UpdateMeInput) {
  return request(api.me.$patch({ json: input }));
}
