/** @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Profile } from "../types";
import { ProfileRadioItems } from "./profile-radio-items";

afterEach(cleanup);

const longName = "Arjun Venkataraghavan Subramaniam Mehta-Iyer";
const profile = { id: "p1", name: longName, relation: "self" } as Profile;

test("a long profile name shows whole in its menu row and wraps instead of being cut", () => {
  render(
    <DropdownMenu open>
      <DropdownMenuTrigger>Open</DropdownMenuTrigger>
      <DropdownMenuContent>
        <ProfileRadioItems profiles={[profile]} active={profile} onSelect={() => {}} />
      </DropdownMenuContent>
    </DropdownMenu>,
  );
  const name = screen.getByText(longName);
  expect(name.className).not.toContain("truncate");
  expect(name.className).toContain("wrap-anywhere");
});
