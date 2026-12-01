/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";
import { messages } from "@/config/messages";
import { CappedList } from "./capped-list";

afterEach(cleanup);

const names = ["Marker 1", "Marker 2", "Marker 3", "Marker 4", "Marker 5"];

function renderList(items: string[]) {
  return render(
    <CappedList items={items} itemKey={(name) => name}>
      {(name) => <a href={`#${name}`}>{name}</a>}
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
  expect(document.activeElement?.textContent).toBe("Marker 4");
});

test("a list of 3 rows or fewer shows every row and no button", () => {
  renderList(names.slice(0, 3));
  expect(screen.getAllByRole("listitem")).toHaveLength(3);
  expect(screen.queryByRole("button")).toBeNull();
});
