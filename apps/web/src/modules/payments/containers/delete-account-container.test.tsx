/** @vitest-environment jsdom */
import { screen } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { messages } from "@/config/messages";
import { fakeNetwork, renderApp, resetApp } from "@/test/render-app";

afterEach(resetApp);

test.each(["en", "hi"] as const)(
  "signed-out deletion instructions match the %s app controls",
  async (locale) => {
    fakeNetwork({});
    await renderApp("/delete-account", { locale, signedIn: false });
    const { settings, profiles, shell } = messages[locale];
    const main = await screen.findByRole("main");
    for (const label of [
      messages[locale].me.menu.open,
      settings.title,
      settings.data.delete,
      "DELETE",
      shell.tabs.profiles,
      profiles.page.title,
      profiles.remove.confirm,
      "30",
    ]) {
      expect(main.textContent).toContain(label);
    }
  },
);
