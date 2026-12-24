const callback =
  /^me\.theyashgupta\.mediwise(?:\.test)?:\/\/auth\/callback(?:\?([^#]*))?(?:#([\s\S]*))?$/;
const report =
  /^me\.theyashgupta\.mediwise(?:\.test)?:\/\/reports\/([\da-fA-F]{8}-[\da-fA-F]{4}-[\da-fA-F]{4}-[\da-fA-F]{4}-[\da-fA-F]{12})$/;

function localPath(next: string, origin: string) {
  try {
    const url = new URL(next, origin);
    if (url.origin !== origin || !url.pathname.startsWith("/") || url.pathname.startsWith("//"))
      return null;
    return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
}

/** Older Android WebViews parse custom scheme hosts differently, so match the raw link. */
export function linkPath(url: string, origin: string): string | null {
  const match = report.exec(url);
  if (match) return `/reports/${match[1]}`;

  const auth = callback.exec(url);
  if (!auth) return null;
  const query = new URLSearchParams(auth[1]);
  const hash = new URLSearchParams(auth[2]);
  const params = new URLSearchParams();
  for (const key of ["code", "error", "error_code", "error_description", "next"]) {
    const value = query.get(key) ?? hash.get(key);
    if (value === null) continue;
    const safe = key === "next" ? localPath(value, origin) : value;
    if (safe !== null) params.set(key, safe);
  }
  const search = params.toString();
  return search ? `/auth/callback?${search}` : "/auth/callback";
}
