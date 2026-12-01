import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ReportEpisode } from "./report-episode";

const props = {
  current: undefined,
  episodes: [],
  busy: false,
  failed: false,
  onAdd: () => {},
  onCreate: () => {},
  onRemove: () => {},
};

test("the form shows its own heading and description by default", () => {
  const html = renderToStaticMarkup(<ReportEpisode {...props} />);
  expect(html).toContain("<h2");
  expect(html).toContain("Add this report to an episode");
});

test("a bare form inside a folded row shows no heading and no description", () => {
  const html = renderToStaticMarkup(<ReportEpisode {...props} bare />);
  expect(html).not.toContain("<h2");
  expect(html).not.toContain("Add this report to an episode");
  expect(html).toContain("Choose an episode");
});
