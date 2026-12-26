/** @vitest-environment jsdom */
import { screen, within } from "@testing-library/react";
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
    expect(within(main).getAllByRole("heading", { level: 2 })[0]?.textContent).toBe(
      locale === "en" ? "Request deletion by email" : "ईमेल से खाता हटाने का अनुरोध करें",
    );
    expect(
      within(main).getByText(
        locale === "en"
          ? "Our backup copies of the database can contain your data for up to 3 months."
          : "हमारे डेटाबेस की बैकअप कॉपियों में आपका डेटा 3 महीने तक रह सकता है।",
      ),
    ).toBeTruthy();
    const steps = within(main).getAllByRole("listitem");
    expect(steps[0]?.textContent).toBe(
      locale === "en" ? "Sign in to the MediWise app." : "MediWise ऐप में साइन इन करें।",
    );
    expect(steps[1]?.textContent).toBe(
      locale === "en" ? "Select the circle at the top right." : "ऊपर दाईं ओर बना गोला चुनें।",
    );
    expect(steps[2]?.textContent).toBe(locale === "en" ? "Select Settings." : "सेटिंग चुनें।");
    expect(
      within(main).getByRole("heading", {
        name:
          locale === "en"
            ? "Reports that MediWise cannot read"
            : "वे रिपोर्ट जिन्हें MediWise पढ़ नहीं पाता",
      }),
    ).toBeTruthy();
    for (const label of [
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
