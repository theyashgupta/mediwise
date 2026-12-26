/** @vitest-environment jsdom */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";
import { localeNames, messages } from "@/config/messages";
import {
  fakeNetwork,
  me,
  never,
  problem,
  renderApp,
  resetApp,
  selfProfile,
  type SentRequest,
} from "@/test/render-app";

/** Each test renders the whole app, and the first one loads its route, which can pass 5 s on a loaded 8 GB Mac. */
vi.setConfig({ testTimeout: 15_000 });

afterEach(() => {
  vi.unstubAllEnvs();
  resetApp();
});

const region = (name: string) => screen.getByRole("region", { name });

describe.each(["en", "hi"] as const)("settings in %s", (locale) => {
  const t = messages[locale];
  const profile = () => region(t.settings.profile.title);
  const openProfile = async () =>
    userEvent.click(
      await within(profile()).findByRole("button", {
        name: new RegExp(t.profiles.form.dateOfBirth),
      }),
    );
  const dateOfBirth = () => within(profile()).findByLabelText(t.profiles.form.dateOfBirth);

  test("only native settings use the credits page title for the balance link", async () => {
    for (const mode of ["production", "native"]) {
      vi.stubEnv("MODE", mode);
      fakeNetwork({ "GET /me": () => me, "GET /profiles": () => [selfProfile] });
      await renderApp("/settings", { locale });

      const group = await screen.findByRole("region", { name: t.settings.credits.title });
      const link = within(group).getByRole("link");
      expect(link.getAttribute("href")).toBe("/credits");
      expect(link.textContent).toBe(mode === "native" ? t.credits.title : t.settings.credits.more);
      resetApp();
    }
  });

  test("the profile group shows a loading state while the profiles load", async () => {
    fakeNetwork({ "GET /me": () => me, "GET /profiles": never });
    await renderApp("/settings", { locale });

    await screen.findByRole("heading", { level: 1, name: t.settings.title });
    expect(within(profile()).getByText(t.common.loading)).toBeTruthy();
  });

  test("each profile setting is one row with its saved value, and a tap opens the fields", async () => {
    fakeNetwork({ "GET /me": () => me, "GET /profiles": () => [selfProfile] });
    await renderApp("/settings", { locale });

    const sexRow = await within(profile()).findByRole("button", {
      name: new RegExp(t.profiles.form.sex),
    });
    expect(sexRow.textContent).toContain(t.profiles.sex.female);
    expect(within(profile()).queryByLabelText(t.profiles.form.dateOfBirth)).toBeNull();

    await userEvent.click(sexRow);

    expect(sexRow.getAttribute("aria-expanded")).toBe("true");
    expect(await dateOfBirth()).toHaveProperty("value", selfProfile.dateOfBirth);
    const select = (name: string) => within(profile()).getByRole("combobox", { name });
    expect(select(t.profiles.form.sex).textContent).toBe(t.profiles.sex.female);
    expect(select(t.profiles.form.ancestry).textContent).toBe(t.profiles.ancestry.south_asian);
    expect(within(profile()).queryByText(t.profiles.approximate)).toBeNull();
  });

  test("a profile with no details shows Not set, and the fields open empty without hints", async () => {
    fakeNetwork({
      "GET /me": () => me,
      "GET /profiles": () => [{ ...selfProfile, dateOfBirth: null, sex: null, reportCount: 0 }],
    });
    await renderApp("/settings", { locale });

    expect(await within(profile()).findAllByText(t.settings.notSet)).toHaveLength(2);
    await openProfile();

    expect(await dateOfBirth()).toHaveProperty("value", "");
    expect(within(profile()).getByText(t.profiles.form.sexPlaceholder)).toBeTruthy();
    expect(within(profile()).queryByText(t.profiles.form.sexHint)).toBeNull();
    expect(within(profile()).getByText(t.settings.profile.description)).toBeTruthy();
  });

  test("a failed profile load shows the error, and retry loads the profile", async () => {
    let failing = true;
    fakeNetwork({
      "GET /me": () => me,
      "GET /profiles": () => (failing ? problem(500) : [selfProfile]),
    });
    await renderApp("/settings", { locale });

    expect(await within(profile()).findByText(t.profiles.self.loadError)).toBeTruthy();

    failing = false;
    await userEvent.click(within(profile()).getByRole("button", { name: t.common.retry }));

    expect(await within(profile()).findByText(t.profiles.ancestry.south_asian)).toBeTruthy();
  });
});

describe("setting rows", () => {
  const t = messages.en;
  const row = (name: string) =>
    within(region(t.settings.profile.title)).getByRole("button", { name: new RegExp(name) });

  test("a tap on another profile row keeps the shared panel open and marks only that row open", async () => {
    fakeNetwork({ "GET /me": () => me, "GET /profiles": () => [selfProfile] });
    await renderApp("/settings");
    await within(region(t.settings.profile.title)).findByText(t.profiles.ancestry.south_asian);

    await userEvent.click(row(t.profiles.form.dateOfBirth));
    const date = await screen.findByLabelText(t.profiles.form.dateOfBirth);
    await userEvent.click(row(t.profiles.form.sex));

    expect(screen.getByLabelText(t.profiles.form.dateOfBirth)).toBe(date);
    expect(row(t.profiles.form.sex).getAttribute("aria-expanded")).toBe("true");
    expect(row(t.profiles.form.dateOfBirth).getAttribute("aria-expanded")).toBe("false");
    expect(row(t.profiles.form.ancestry).getAttribute("aria-expanded")).toBe("false");

    await userEvent.click(row(t.profiles.form.sex));
    expect(screen.queryByLabelText(t.profiles.form.dateOfBirth)).toBeNull();
  });

  test("a saved name closes its panel and gives focus back to the name row", async () => {
    fakeNetwork({
      "GET /me": () => me,
      "GET /profiles": () => [selfProfile],
      "PATCH /me": (request) => ({ ...me, ...(request.body as object) }),
    });
    await renderApp("/settings");
    const identity = () => region(t.settings.identity.title);
    const nameRow = await within(identity()).findByRole("button", {
      name: new RegExp(t.settings.nameForm.name),
    });

    await userEvent.click(nameRow);
    await userEvent.click(
      within(identity()).getByRole("button", { name: t.settings.nameForm.save }),
    );

    expect(await screen.findByText(t.settings.nameSaved)).toBeTruthy();
    expect(nameRow.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(nameRow);
  });

  test("a failed name save shows the error, and the next open of the row starts without it", async () => {
    fakeNetwork({
      "GET /me": () => me,
      "GET /profiles": () => [selfProfile],
      "PATCH /me": () => problem(422, "We could not save your name"),
    });
    await renderApp("/settings");
    const identity = () => region(t.settings.identity.title);
    const nameRow = await within(identity()).findByRole("button", {
      name: new RegExp(t.settings.nameForm.name),
    });

    await userEvent.click(nameRow);
    await userEvent.click(
      within(identity()).getByRole("button", { name: t.settings.nameForm.save }),
    );
    expect(await within(identity()).findByText("We could not save your name")).toBeTruthy();

    await userEvent.click(nameRow);
    await userEvent.click(nameRow);
    expect(within(identity()).queryByText("We could not save your name")).toBeNull();
  });

  test("the theme and language hints describe their controls", async () => {
    fakeNetwork({ "GET /me": () => me, "GET /profiles": () => [selfProfile] });
    await renderApp("/settings");

    const display = region(t.settings.display.title);
    const hint = (element: Element) =>
      document.getElementById(element.getAttribute("aria-describedby") ?? "")?.textContent;
    expect(hint(within(display).getByRole("group", { name: t.settings.theme.label }))).toBe(
      t.settings.display.themeHint,
    );
    expect(hint(within(display).getByRole("combobox"))).toBe(t.settings.display.languageHint);
  });
});

test("the change password row opens the password fields", async () => {
  const t = messages.en;
  fakeNetwork({ "GET /me": () => me, "GET /profiles": () => [selfProfile] });
  await renderApp("/settings");

  const security = region(t.settings.security.title);
  expect(within(security).getByText(t.settings.security.notLinked)).toBeTruthy();
  expect(within(security).queryByLabelText(t.auth.fields.newPassword)).toBeNull();

  await userEvent.click(
    within(security).getByRole("button", { name: t.auth.security.changePassword }),
  );

  expect(within(security).getByLabelText(t.auth.fields.newPassword)).toBeTruthy();
});

test("a tap on Dark in Theme and language changes the theme and saves it on the device", async () => {
  const t = messages.en;
  fakeNetwork({ "GET /me": () => me, "GET /profiles": () => [selfProfile] });
  await renderApp("/settings");

  const display = region(t.settings.display.title);
  await userEvent.click(within(display).getByRole("radio", { name: t.settings.theme.dark }));

  expect(within(display).getByRole("radio", { name: t.settings.theme.dark })).toHaveProperty(
    "checked",
    true,
  );
  expect(localStorage.getItem("theme")).toBe("dark");
});

test("a switch to Hindi changes the page, and saves the choice on the device and in the account", async () => {
  const requests = fakeNetwork({
    "GET /me": () => me,
    "GET /profiles": () => [selfProfile],
    "PUT /auth/v1/user": (request) => ({ id: me.userId, user_metadata: request.body }),
  });
  await renderApp("/settings");

  const display = region(messages.en.settings.display.title);
  await userEvent.click(within(display).getByRole("combobox"));
  await userEvent.click(await screen.findByRole("option", { name: localeNames.hi }));

  expect(
    await screen.findByRole("heading", { level: 1, name: messages.hi.settings.title }),
  ).toBeTruthy();
  expect(document.documentElement.lang).toBe("hi");
  expect(localStorage.getItem("locale")).toBe("hi");
  await waitFor(() =>
    expect(requests).toContainEqual({
      method: "PUT",
      path: "/auth/v1/user",
      body: expect.objectContaining({ data: { locale: "hi" } }),
    }),
  );
});

describe("approximate date of birth", () => {
  const t = messages.en;

  test("an approximate date shows a note, and saving the exact date clears it", async () => {
    let profile = { ...selfProfile, dateOfBirth: "1986-01-01", dateOfBirthApproximate: true };
    const requests = fakeNetwork({
      "GET /me": () => me,
      "GET /profiles": () => [profile],
      [`PATCH /profiles/${selfProfile.id}`]: (request) => {
        profile = { ...profile, ...(request.body as object), dateOfBirthApproximate: false };
        return profile;
      },
    });
    await renderApp("/settings");

    const section = region(t.settings.profile.title);
    const row = await within(section).findByRole("button", {
      name: new RegExp(t.profiles.form.dateOfBirth),
    });
    expect(row.textContent).toContain(t.profiles.approximate);
    await userEvent.click(row);
    expect(within(section).getByText(t.profiles.approximateBirthNote)).toBeTruthy();
    expect(within(section).getByText(t.profiles.approximate)).toBeTruthy();

    const date = within(section).getByLabelText(t.profiles.form.dateOfBirth, { exact: false });
    await userEvent.clear(date);
    await userEvent.type(date, "1986-04-12");
    await userEvent.click(within(section).getByRole("button", { name: t.profiles.self.save }));

    expect(await screen.findByText(t.profiles.self.saved)).toBeTruthy();
    expect(document.activeElement).toBe(row);
    await waitFor(() => expect(within(section).queryByText(/\(.*\)/)).toBeNull());
    expect(within(section).queryByText(t.profiles.approximateBirthNote)).toBeNull();
    expect(requests).toContainEqual<SentRequest>({
      method: "PATCH",
      path: `/profiles/${selfProfile.id}`,
      body: { dateOfBirth: "1986-04-12", sex: "female", ancestry: "south_asian" },
    });
  });
});

test("a data download saves the JSON without the file links and lists each uploaded file", async () => {
  const t = messages.en;
  const saved: Blob[] = [];
  Object.assign(URL, {
    createObjectURL: (blob: Blob) => saved.push(blob) && "blob:export",
    revokeObjectURL: () => {},
  });
  const file = { reportId: "r1", name: "Blood test.pdf", url: "https://storage.example/0.pdf" };
  const requests = fakeNetwork({
    "GET /me": () => me,
    "GET /profiles": () => [selfProfile],
    "GET /me/export": () => ({
      exportedAt: "2026-10-16T00:00:00.000Z",
      profiles: [],
      files: [file],
    }),
  });
  await renderApp("/settings");

  await userEvent.click(
    await within(region(t.settings.data.title)).findByRole("button", {
      name: t.settings.data.download,
      description: t.settings.data.downloadHint,
    }),
  );

  const link = await screen.findByRole("link", { name: file.name });
  expect(link.getAttribute("href")).toBe(file.url);
  expect(screen.getByText(t.settings.data.filesExpire)).toBeTruthy();
  expect(requests).toContainEqual({ method: "GET", path: "/me/export?files=1", body: undefined });
  expect(JSON.parse(await saved[0]!.text())).toEqual({
    exportedAt: "2026-10-16T00:00:00.000Z",
    profiles: [],
  });
});

describe("delete account", () => {
  const t = messages.en;

  async function confirmDelete() {
    await userEvent.click(
      within(region(t.settings.data.delete)).getByRole("button", { name: t.settings.data.delete }),
    );
    const dialog = await screen.findByRole("dialog", { name: t.settings.deleteDialog.title });
    const confirm = within(dialog).getByRole("button", { name: t.settings.data.delete });
    expect(confirm).toHaveProperty("disabled", true);
    await userEvent.type(
      within(dialog).getByLabelText(t.settings.deleteDialog.confirm("DELETE")),
      "DELETE",
    );
    await userEvent.click(confirm);
    return dialog;
  }

  test("a confirmed delete removes the account, signs the user out and opens sign-in", async () => {
    const requests = fakeNetwork({
      "GET /me": () => me,
      "GET /profiles": () => [selfProfile],
      "DELETE /me": () => new Response(null, { status: 204 }),
      "POST /auth/v1/logout": () => new Response(null, { status: 204 }),
    });
    await renderApp("/settings");
    await within(region(t.settings.identity.title)).findByText(me.email);

    await confirmDelete();

    expect(await screen.findByText(t.settings.accountDeleted)).toBeTruthy();
    expect(await screen.findByRole("heading", { name: t.auth.login.title })).toBeTruthy();
    expect(requests).toContainEqual({ method: "DELETE", path: "/me", body: { confirm: "DELETE" } });
    expect(requests.some((r) => r.method === "POST" && r.path.startsWith("/auth/v1/logout"))).toBe(
      true,
    );
  });

  test("a failed delete keeps the dialog open with the API message and keeps the session", async () => {
    const message = "We deleted your data but not your sign-in. Try again.";
    const requests = fakeNetwork({
      "GET /me": () => me,
      "GET /profiles": () => [selfProfile],
      "DELETE /me": () => problem(502, message),
    });
    await renderApp("/settings");
    await within(region(t.settings.identity.title)).findByText(me.email);

    const dialog = await confirmDelete();

    expect(await within(dialog).findByRole("alert")).toHaveProperty("textContent", message);
    expect(screen.queryByText(t.settings.accountDeleted)).toBeNull();
    expect(requests.some((r) => r.path.startsWith("/auth/v1/logout"))).toBe(false);
  });
});

describe.each(["en", "hi"] as const)("about in %s", (locale) => {
  const t = messages[locale];

  test("About names the brand and the company, links the email, and leaves the policy links to the footer", async () => {
    fakeNetwork({ "GET /me": () => me, "GET /profiles": () => [selfProfile] });
    await renderApp("/settings", { locale });

    const about = await screen.findByRole("region", { name: t.settings.about.title });
    expect(within(about).getByText("MediWise")).toBeTruthy();
    expect(within(about).getByText("Codegenix")).toBeTruthy();
    expect(within(about).getAllByRole("link")).toHaveLength(1);
    expect(
      within(about).getByRole("link", { name: "yashguptaab66@gmail.com" }).getAttribute("href"),
    ).toBe("mailto:yashguptaab66@gmail.com");
  });
});
