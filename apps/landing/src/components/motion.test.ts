import { afterEach, expect, test, vi } from "vitest";
import { revealEntries, rewindFinished, watchMotion } from "./motion";

afterEach(() => {
  vi.unstubAllGlobals();
});

const viewportBottom = 900;

/**
 * Builds a reveal entry for an element whose top edge sits at `top`.
 */
function entry(top: number, isIntersecting: boolean, reveal = "") {
  const target = { dataset: { reveal } } as unknown as HTMLElement;
  return { target, isIntersecting, boundingClientRect: { top } as DOMRectReadOnly };
}

/**
 * Runs the reveal callback on one entry and returns the element state and whether it is still watched.
 */
function run(top: number, isIntersecting: boolean, reveal = "") {
  const item = entry(top, isIntersecting, reveal);
  const unobserved: Element[] = [];
  revealEntries([item], { unobserve: (element) => unobserved.push(element) }, viewportBottom);
  return { reveal: item.target.dataset.reveal, watched: unobserved.length === 0 };
}

test("an element below the viewport is hidden and stays watched", () => {
  expect(run(1200, false)).toEqual({ reveal: "hidden", watched: true });
});

test("an element whose top sits exactly on the viewport bottom is hidden", () => {
  expect(run(900, false)).toEqual({ reveal: "hidden", watched: true });
});

test("a hidden element that scrolls in is shown and no longer watched", () => {
  expect(run(600, true, "hidden")).toEqual({ reveal: "shown", watched: false });
});

test("an element inside the viewport at load stays visible and is not watched again", () => {
  expect(run(300, true)).toEqual({ reveal: "shown", watched: false });
});

test("an element above the viewport at load stays visible", () => {
  expect(run(-500, false)).toEqual({ reveal: "shown", watched: false });
});

/**
 * Replaces the browser globals the motion watcher uses with recorders.
 */
function stubBrowser() {
  const observers: { observed: Element[]; disconnected: boolean }[] = [];
  const revealElements = [{ id: "a" }, { id: "b" }];
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      record = { observed: [] as Element[], disconnected: false };
      constructor() {
        observers.push(this.record);
      }
      observe(element: Element) {
        this.record.observed.push(element);
      }
      unobserve() {}
      disconnect() {
        this.record.disconnected = true;
      }
    },
  );
  vi.stubGlobal("document", {
    querySelectorAll: (selector: string) =>
      selector === '[data-reveal]:not([data-reveal="shown"])' ? revealElements : [],
  });
  return { observers, revealElements };
}

test("the watcher observes every reveal element in one observer and stops on cleanup", () => {
  const browser = stubBrowser();
  const stop = watchMotion();
  expect(browser.observers.map((observer) => observer.observed)).toEqual([browser.revealElements]);
  stop();
  expect(browser.observers.every((observer) => observer.disconnected)).toBe(true);
});

/**
 * Builds a vignette whose animations are in the given play states.
 */
function vignette(...states: AnimationPlayState[]) {
  const animations = states.map((playState) => ({ playState, currentTime: 1200 }));
  return {
    animations,
    getAnimations: () => animations as unknown as Animation[],
  };
}

test("a finished vignette rewinds every animation to the start", () => {
  const scene = vignette("finished", "finished");
  expect(rewindFinished(scene)).toBe(true);
  expect(scene.animations.map((animation) => animation.currentTime)).toEqual([0, 0]);
});

test("a vignette that still plays is not rewound", () => {
  const scene = vignette("finished", "running");
  expect(rewindFinished(scene)).toBe(false);
  expect(scene.animations.map((animation) => animation.currentTime)).toEqual([1200, 1200]);
});
