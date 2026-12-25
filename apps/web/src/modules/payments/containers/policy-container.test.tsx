/** @vitest-environment jsdom */
import { screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { fakeNetwork, renderApp, resetApp } from "@/test/render-app";
import { policies } from "../config/policies";

afterEach(resetApp);

test.each(["terms", "privacy", "refunds", "contact"] as const)(
  "a signed-out visitor can open the %s page",
  async (page) => {
    fakeNetwork({});
    await renderApp("/" + page, { signedIn: false });
    expect(
      await screen.findByRole("heading", { level: 1, name: policies[page].title }),
    ).toBeTruthy();
  },
);
