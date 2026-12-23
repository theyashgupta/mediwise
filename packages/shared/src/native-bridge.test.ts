import { expect, expectTypeOf, test } from "vitest";
import * as shared from "./index.js";
import type { NativeBridge } from "./index.js";

test("the bridge exposes the platform and browser opening and has no runtime export", () => {
  expectTypeOf<NativeBridge>().toEqualTypeOf<{
    platform: "ios" | "android";
    getAppId(): Promise<string>;
    openBrowser(url: string): Promise<void>;
  }>();
  expect(shared).not.toHaveProperty("NativeBridge");
});
