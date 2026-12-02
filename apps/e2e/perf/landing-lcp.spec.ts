import { expect, test } from "@playwright/test";
import { landingOrigin } from "../local-env";

test.use({ viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75, isMobile: true });

for (const path of ["/", "/hi"]) {
  test(`the largest paint of the first phone screen on ${path} is hero text, not the phone image`, async ({
    page,
  }) => {
    await page.goto(`${landingOrigin}${path}`, { waitUntil: "networkidle" });
    const largest = await page.evaluate(
      () =>
        new Promise<{ tag: string; inHero: boolean }>((done) => {
          setTimeout(() => done({ tag: "none", inHero: false }), 5_000);
          new PerformanceObserver((list) => {
            const entry = list.getEntries().at(-1) as LargestContentfulPaint | undefined;
            const element = entry?.element;
            done({ tag: element?.tagName ?? "", inHero: Boolean(element?.closest("#top")) });
          }).observe({ type: "largest-contentful-paint", buffered: true });
        }),
    );
    expect(largest.inHero).toBe(true);
    expect(largest.tag).not.toBe("IMG");
  });
}
