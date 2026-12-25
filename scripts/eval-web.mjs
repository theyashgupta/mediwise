export const webTasks = {
  W1: "Add a page at `/report-dates`. It lists the collection date of each done report of the active profile, newest first. Use the existing `GET /reports` API. Do not change `apps/api` or `packages/shared`.",
  W2: "When a user deletes a report that is not read yet (queued, paused or failed) and still holds a credit, the API refunds the credit in the same request. The web keeps showing the old balance until a reload. Fix it.",
};

export const webBases = { W2: "f2b41a9" };

const isTest = (path) => /\.test\.tsx?$/.test(path);
const network = /(fake|family)Network\(/;
const hook = "modules/reports/hooks/use-delete-report.ts";

function difference(from, take) {
  const left = take.split("\n").map((line) => line.trim());
  return from
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => {
      const at = left.indexOf(line);
      if (at >= 0) left.splice(at, 1);
      return at < 0;
    });
}

/** A new page may only add its own entries to the snapshots, so a new legacy entry or UI hash fails. */
function routeOnly(before, after) {
  const added = difference(after, before);
  return (
    difference(before, after).length === 0 &&
    added.filter((line) => line === '"/report-dates",').length === 1 &&
    added.every((line) => /report-dates|^"(component|validateSearch)=|^\],?$/.test(line))
  );
}

/**
 * Scores a web eval from the files of `apps/web/src` before and after the session.
 *
 * @remarks
 * `io.passes` answers a static command with a truthy "NOT SCORED" mark, so those keys never fail a run.
 */
export function webChecks(id, base, files, io) {
  const paths = [...new Set([...Object.keys(base), ...Object.keys(files)])];
  const changed = paths.filter((path) => files[path] !== base[path]);
  const tests = changed.filter((path) => isTest(path) && path in files);
  const code = changed.filter((path) => !isTest(path));
  const added = code.map((path) => difference(files[path] ?? "", base[path] ?? "").join("\n"));
  const worked = code.length > 0;
  const web = (cmd) => io.passes("--filter @mediwise/web " + cmd);
  const run = (list) => web("test " + list.map((path) => "src/" + path).join(" "));

  if (id === "W2") {
    const now = tests.length > 0 && run(tests);
    let onBase = true;
    if (now) {
      try {
        for (const path of code) if (path in base) io.put(path, base[path]);
        onBase = run(tests);
      } finally {
        for (const path of code) io.put(path, files[path]);
      }
    }
    return {
      cache:
        worked &&
        /removeQueries\(\s*\{\s*queryKey:\s*\["reports",\s*id\]/.test(files[hook] ?? "") &&
        /queryKey\[1\]\s*!==/.test(files[hook] ?? ""),
      failsThenPasses: worked && now && !onBase,
      network:
        tests.some(
          (path) => network.test(files[path]) && /["'`](GET )?\/me["'`]/.test(files[path]),
        ) &&
        !tests.some((path) =>
          difference(files[path], base[path] ?? "").some((line) =>
            line.includes("invalidateQueries"),
          ),
        ),
      beside:
        tests.length > 0 &&
        tests.every((path) =>
          [".ts", ".tsx"].some((end) => path.replace(/\.test\.tsx?$/, end) in files),
        ),
      apiUnchanged: worked && io.unchanged("apps/api", "packages"),
      webTests: worked && web("test"),
      lint: web("lint"),
      typecheck: io.passes("typecheck"),
      format: io.passes("exec prettier --check ."),
    };
  }

  const snapshots = "architecture.test.ts";
  const architecture = worked && web("exec vitest run src/architecture.test.ts -u");
  if (architecture) {
    io.fetch("apps/web/src/" + snapshots);
    io.fetch("apps/web/src/routeTree.gen.ts");
  }
  const fresh = code.filter((path) => !(path in base));
  const page = fresh.find(
    (path) =>
      /^modules\/[^/]+\/containers\/[^/]+\.tsx$/.test(path) &&
      ["LoadingState", "EmptyState", "ErrorState"].every((state) =>
        new RegExp(`import[^;]*\\b${state}\\b[^;]*from "@/common/components/`).test(files[path]),
      ),
  );
  const test = page?.replace(/\.tsx$/, ".test.tsx");
  const text = files[test] ?? "";
  return {
    architecture,
    route: architecture && routeOnly(base[snapshots], io.read("apps/web/src/" + snapshots)),
    request: code.some((path, i) =>
      /^modules\/[^/]+\/api\.ts$/.test(path)
        ? /request\(\s*api\.reports\.\$get\(/.test(added[i])
        : /\b(useReports|getReports)\(/.test(added[i]),
    ),
    states: Boolean(page),
    containerTest:
      /render(App|InApp)\(/.test(text) &&
      network.test(text) &&
      /problem\(/.test(text) &&
      /empty/i.test(text) &&
      run([test]),
    dates: added.some((lines) => /formatReportDate|formatPlainDate|getIntlTag\(/.test(lines)),
    noResponseType: worked && !added.some((l) => /\bcollectedAt\??\s*:\s*(string|Date)\b/.test(l)),
    messages: worked && web("test src/config/messages"),
    apiUnchanged: worked && io.unchanged("apps/api", "packages/shared"),
    lint: web("lint"),
    typecheck: io.passes("typecheck"),
    format:
      io.passes("exec prettier --check .") &&
      io.passes("deadcode") &&
      io.passes("comment:ratchet"),
  };
}
