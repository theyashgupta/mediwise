import { supabase } from "./supabase.js";

export const reportsBucket = "reports";

/** The `supabase` service role bypasses RLS, so each caller scopes the path to the owner. */
const bucket = () => supabase.storage.from(reportsBucket);

/** Surface storage failures as bare 500s to hide provider details. */
function unwrap<T>({ data, error }: { data: T | null; error: Error | null }): T {
  if (error) throw error;
  return data as T;
}

export async function ensureReportsBucket() {
  const { data } = await supabase.storage.getBucket(reportsBucket);
  if (data) return;
  unwrap(await supabase.storage.createBucket(reportsBucket, { public: false }));
}

/** Returns a URL the client can PUT one file to, valid for 2 hours. */
export async function createSignedUploadUrl(path: string) {
  return unwrap(await bucket().createSignedUploadUrl(path));
}

const downloadUrlSeconds = 300;

/** Fix download expiry at five minutes so callers cannot extend access to health reports. */
export async function createSignedDownloadUrls<T extends { path: string; name: string }>(
  files: T[],
) {
  if (files.length === 0) return [];
  const signed = unwrap(
    await bucket().createSignedUrls(
      files.map((file) => file.path),
      downloadUrlSeconds,
    ),
  );
  return files.flatMap((file) => {
    const url = signed.find((row) => row.path === file.path && !row.error)?.signedUrl;
    return url ? [{ ...file, url: `${url}&download=${encodeURIComponent(file.name)}` }] : [];
  });
}

export async function list(prefix: string) {
  return unwrap(await bucket().list(prefix));
}

export async function remove(paths: string[]) {
  return unwrap(await bucket().remove(paths));
}

export async function upload(path: string, data: Buffer, contentType: string) {
  return unwrap(await bucket().upload(path, data, { contentType, upsert: true }));
}

export async function download(path: string) {
  return Buffer.from(await unwrap(await bucket().download(path)).arrayBuffer());
}
