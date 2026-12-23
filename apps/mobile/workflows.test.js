import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test.each(["android", "ios"])("%s smoke builds use only dev settings", (platform) => {
  const workflow = readFileSync(
    new URL(`../../.github/workflows/${platform}.yml`, import.meta.url),
    "utf8",
  );
  expect(workflow).not.toContain("secrets.VITE_");
  expect(workflow).not.toContain("MOBILE_VITE_APP_ORIGIN");
  for (const name of ["VITE_API_URL", "VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"]) {
    expect(workflow).toContain(`${name}: \${{ secrets.DEV_${name} }}`);
  }
  expect(workflow).toContain("VITE_APP_ORIGIN: http://localhost:5173");
  expect(workflow).toContain('VITE_PAYMENTS_ENABLED: "false"');
});
