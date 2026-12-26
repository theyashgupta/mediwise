import { api, request } from "@/lib/api";

export async function getDashboard(profileId: string) {
  return request(api.dashboard.$get({ query: { profileId } }));
}

export async function getDashboardStatus(profileId: string) {
  return request(api.dashboard.status.$get({ query: { profileId } }));
}

export async function getFamily() {
  return request(api.dashboard.family.$get());
}
