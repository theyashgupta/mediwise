const uuid =
  /^([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}|00000000-0000-0000-0000-000000000000|ffffffff-ffff-ffff-ffff-ffffffffffff)$/;

export function validateAskSearch(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Invalid ask search");
  }
  const search: { report?: string | undefined; q?: string | undefined } = {};
  if ("report" in input) {
    const { report } = input;
    search.report = typeof report === "string" && uuid.test(report) ? report : undefined;
  }
  if ("q" in input) {
    search.q = typeof input.q === "string" ? input.q.slice(0, 500) || undefined : undefined;
  }
  return search;
}
