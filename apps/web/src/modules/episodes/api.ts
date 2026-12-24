import { problemError } from "@/common/utils/problem-error";
import { api, request, send } from "@/lib/api";

export async function getEpisodes(profileId: string) {
  return request(api.profiles[":id"].episodes.$get({ param: { id: profileId } }));
}

/**
 * Loads one episode with its timeline, markers, studies and summary.
 *
 * @remarks
 * A 404 means the episode is gone or belongs to another account, so it returns null and the page says so.
 */
export async function getEpisode(id: string) {
  const res = await api.episodes[":id"].$get({ param: { id } });
  if (res.status === 404) return null;
  if (!res.ok) throw await problemError(res);
  return res.json();
}

export async function createEpisode({
  profileId,
  ...json
}: {
  profileId: string;
  name: string;
  note?: string;
  reportIds: string[];
}) {
  return request(api.profiles[":id"].episodes.$post({ param: { id: profileId }, json }));
}

export async function dismissProposal(profileId: string) {
  return request(api.profiles[":id"].episodes.dismiss.$post({ param: { id: profileId } }));
}

export async function updateEpisode({
  id,
  ...json
}: {
  id: string;
  name?: string;
  note?: string;
  endedOn?: string | null;
}) {
  return request(api.episodes[":id"].$patch({ param: { id }, json }));
}

export async function deleteEpisode(id: string) {
  return send(api.episodes[":id"].$delete({ param: { id } }));
}

export async function setReportEpisode({
  reportId,
  episodeId,
}: {
  reportId: string;
  episodeId: string | null;
}) {
  return request(
    api.reports[":id"].episode.$put({
      param: { id: reportId },
      json: { episodeId },
    }),
  );
}
