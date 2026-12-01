/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { messages } from "@/config/messages";
import { CappedList } from "./capped-list";

afterEach(cleanup);

const names = ["Marker 1", "Marker 2", "Marker 3", "Marker 4", "Marker 5"];

function renderList(items: string[], withLink = true) {
  return render(
    <CappedList items={items} itemKey={(name) => name}>
      {(name) => (withLink ? <a href={`#${name}`}>{name}</a> : <span>{name}</span>)}
    </CappedList>,
  );
}

test("a long list shows its first 3 rows and a Show all button that shows the rest from the keyboard", async () => {
  renderList(names);
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  const showAll = screen.getByRole("button", { name: messages.en.common.showAll(5) });

  showAll.focus();
  await userEvent.keyboard("{Enter}");

  expect(screen.getAllByRole("listitem").map((row) => row.textContent)).toEqual(names);
  expect(screen.queryByRole("button")).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("link", { name: "Marker 4" }));
});

test("Show all moves focus to the first revealed row when the row has no control", async () => {
  renderList(names, false);

  await userEvent.click(screen.getByRole("button", { name: messages.en.common.showAll(5) }));

  expect(document.activeElement).toBe(screen.getAllByRole("listitem")[3]);
  expect(document.activeElement?.className).toContain("focus-visible:ring");
});

test("a list of 3 rows or fewer shows every row and no button", () => {
  renderList(names.slice(0, 3));
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.queryByRole("button")).toBeNull();
});
