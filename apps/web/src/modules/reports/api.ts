import { getT } from "@/common/hooks/use-locale";
import { api, request, send } from "@/lib/api";
import type { CreateReportInput, ReportNoteInput, ReportTitleInput } from "@mediwise/shared";
import type { LinkInput, UpdateLinkInput } from "./types";

export async function createReport(input: CreateReportInput) {
  return request(api.reports.$post({ json: input }));
}

export async function createShare(reportId: string) {
  return request(api.reports[":id"].share.$post({ param: { id: reportId }, json: { days: 7 } }));
}

export async function deleteReport(id: string) {
  return send(api.reports[":id"].$delete({ param: { id } }));
}

export async function endShare({ reportId, shareId }: { reportId: string; shareId: string }) {
  return send(
    api.reports[":id"].share[":shareId"].$delete({
      param: { id: reportId, shareId },
    }),
  );
}

export async function getReport(id: string) {
  return request(api.reports[":id"].$get({ param: { id } }));
}

export async function getReports(profileId: string, cursor?: string) {
  return request(api.reports.$get({ query: { profileId, cursor } }));
}

export async function getSharedReport(token: string) {
  return request(api.share[":token"].$get({ param: { token } }));
}

export async function getShares(reportId: string) {
  return request(api.reports[":id"].share.$get({ param: { id: reportId } }));
}

export async function linkReports({
  reportId,
  otherId,
  kind,
}: {
  reportId: string;
  otherId: LinkInput["reportId"];
  kind: LinkInput["kind"];
}) {
  return request(
    api.reports[":id"].links.$post({
      param: { id: reportId },
      json: { reportId: otherId, kind },
    }),
  );
}

export async function updateLink({
  reportId,
  linkId,
  state,
}: UpdateLinkInput & {
  reportId: string;
  linkId: string;
}) {
  return request(
    api.reports[":id"].links[":linkId"].$patch({
      param: { id: reportId, linkId },
      json: { state },
    }),
  );
}

export async function markReportUploaded(id: string) {
  return request(api.reports[":id"].uploaded.$post({ param: { id } }));
}

export async function retryReport(id: string) {
  return request(api.reports[":id"].retry.$post({ param: { id } }));
}

export async function translateReport(id: string) {
  return request(api.reports[":id"].translation.$post({ param: { id } }));
}

export async function updateReportNote({ reportId, note }: ReportNoteInput & { reportId: string }) {
  return request(api.reports[":id"].note.$put({ param: { id: reportId }, json: { note } }));
}

export async function updateReportTitle({
  reportId,
  title,
}: ReportTitleInput & { reportId: string }) {
  return request(api.reports[":id"].title.$put({ param: { id: reportId }, json: { title } }));
}

/**
 * PUTs one file to a signed storage URL and reports progress from 0 to 1.
 *
 * @remarks
 * Uses XMLHttpRequest because `fetch` has no upload progress event in Safari or Firefox.
 */
export function uploadFile(
  url: string,
  file: File,
  mime: string,
  signal: AbortSignal,
  onProgress: (fraction: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    signal.addEventListener("abort", () => xhr.abort());
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", mime);
    xhr.upload.onprogress = (event) => {
      if (!signal.aborted && event.lengthComputable) onProgress(event.loaded / event.total);
    };
    const { errors } = getT().reports.upload;
    xhr.onload = () =>
      xhr.status < 300 ? resolve() : reject(new Error(errors.notUploaded(file.name)));
    xhr.onerror = () => reject(new Error(errors.offline(file.name)));
    xhr.onabort = () => reject(signal.reason);
    xhr.send(file);
  });
}
