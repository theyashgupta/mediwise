export function loginSearchSchema(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Invalid login search");
  }
  const search: { next?: string | undefined; error?: string | undefined } = {};
  for (const key of ["next", "error"] as const) {
    if (!(key in input)) continue;
    const value: unknown = Reflect.get(input, key);
    if (value !== undefined && typeof value !== "string") throw new TypeError(key);
    search[key] = value;
  }
  return search;
}
