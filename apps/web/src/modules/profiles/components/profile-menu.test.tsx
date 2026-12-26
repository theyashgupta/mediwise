import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProfileMenu } from "./profile-menu";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children }: { to: string; children: ReactNode }) => <a href={to}>{children}</a>,
}));

vi.mock("radix-ui", async (importOriginal) => {
  const radix = await importOriginal<typeof import("radix-ui")>();
  return {
    ...radix,
    DropdownMenu: {
      ...radix.DropdownMenu,
      Root: ({ children }: { children: ReactNode }) => (
        <radix.DropdownMenu.Root open>{children}</radix.DropdownMenu.Root>
      ),
      Portal: ({ children }: { children: ReactNode }) => children,
    },
  };
});

test.each([
  [1234, "1,234"],
  [-1, "0"],
] as const)("the menu names report credits once for a balance of %i", (credits, count) => {
  const html = renderToStaticMarkup(
    <TooltipProvider>
      <ProfileMenu
        profiles={[]}
        loadingAccount={false}
        credits={credits}
        signingOut={false}
        onSelect={vi.fn()}
        onThemeChange={vi.fn()}
        onSignOut={vi.fn()}
      />
    </TooltipProvider>,
  );
  const row = html.match(/<a href="\/credits">(.*?)<\/a>/)?.[1];
  const text = row
    ?.replace(/<[^>]+>/g, " ")
    .trim()
    .replace(/\s+/g, " ");
  expect(text).toBe(`Report credits ${count}`);
});
