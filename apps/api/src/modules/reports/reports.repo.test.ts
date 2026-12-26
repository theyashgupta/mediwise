import { expect, test } from "vitest";
import { db } from "../../db/client.js";
import { reportColumns } from "../../db/fragments.js";
import { reports } from "../../db/schema.js";

test("the marker count matches markers to the outer report, not to its own id", () => {
  const { sql } = db.select(reportColumns).from(reports).toSQL();
  expect(sql).toContain(`"report_markers"."report_id" = "reports"."id"`);
});
