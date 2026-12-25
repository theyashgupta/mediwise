/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("native startup skips worker registration and install tracking", async () => {
  vi.stubEnv("MODE", "native");
  const register = vi.fn(async () => new EventTarget());
  const serviceWorker = { register };
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { serviceWorker }));
  await import("./providers");
  window.dispatchEvent(new Event("load"));
  expect.soft(register).not.toHaveBeenCalled();
  expect(localStorage.getItem("visits")).toBeNull();
});

test("a toast sent before the deferred toaster mounts appears after it loads", async () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addListener() {}, removeListener() {} }));
  const { Providers } = await import("./providers");
  const id = toast("Saved");
  const view = render(<Providers>Page</Providers>);
  try {
    expect(view.container.querySelector("section")).toBeNull();
    expect(await screen.findByText("Saved")).toBeTruthy();
  } finally {
    view.unmount();
    toast.dismiss(id);
  }
});
