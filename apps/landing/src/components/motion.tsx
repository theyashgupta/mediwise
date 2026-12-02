"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

/**
 * Calls back when the `data-motion` attribute on the root changes.
 *
 * @remarks
 * The attribute is the single source of truth, so CSS and the components below stop together.
 */
function subscribeToPause(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ["data-motion"] });
  return () => observer.disconnect();
}

function subscribeToReducedMotion(onChange: () => void) {
  const query = matchMedia(reducedMotionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Returns true when the visitor paused motion with the Pause motion button. */
export function useMotionPaused() {
  return useSyncExternalStore(
    subscribeToPause,
    () => document.documentElement.dataset.motion === "paused",
    () => false,
  );
}

/** Returns true when nothing may move: the visitor paused motion or the OS asks for reduced motion. */
export function useStill() {
  const reduced = useSyncExternalStore(
    subscribeToReducedMotion,
    () => matchMedia(reducedMotionQuery).matches,
    () => false,
  );
  return useMotionPaused() || reduced;
}

/**
 * Hides each reveal element that starts below the viewport and shows it again when it scrolls in.
 *
 * @remarks
 * The callback reads only entry fields, so it never forces a layout.
 */
export function revealEntries(
  entries: Pick<IntersectionObserverEntry, "target" | "isIntersecting" | "boundingClientRect">[],
  observer: Pick<IntersectionObserver, "unobserve">,
  viewportBottom: number,
) {
  for (const entry of entries) {
    const element = entry.target as HTMLElement;
    if (!entry.isIntersecting && entry.boundingClientRect.top >= viewportBottom) {
      element.dataset.reveal = "hidden";
      continue;
    }
    element.dataset.reveal = "shown";
    observer.unobserve(element);
  }
}

/** Starts the reveal observer and returns its cleanup. */
export function watchMotion() {
  const reveal = new IntersectionObserver((entries) =>
    revealEntries(entries, reveal, entries[0]?.rootBounds?.bottom ?? Infinity),
  );
  for (const element of document.querySelectorAll('[data-reveal]:not([data-reveal="shown"])'))
    reveal.observe(element);
  return () => reveal.disconnect();
}

/**
 * Rewinds every CSS animation of one vignette when all of them have finished, and returns whether it did.
 *
 * @remarks
 * A rewind during a play would restart the scene in the middle, so it waits for the final frame.
 */
export function rewindFinished(vignette: Pick<Element, "getAnimations">) {
  const animations = vignette.getAnimations({ subtree: true });
  if (animations.some((animation) => animation.playState !== "finished")) return false;
  for (const animation of animations) animation.currentTime = 0;
  return true;
}

/** Returns the revealed vignette that holds the event target, if there is one. */
function vignetteOf(target: EventTarget | null) {
  return target instanceof Element ? target.closest('[data-vignette][data-reveal="shown"]') : null;
}

/**
 * Plays a feature vignette again when a mouse enters it, and again after each 900 ms rest while it stays.
 *
 * @remarks
 * It only rewinds the CSS animations. On a touch screen the hover state sticks after a tap, so the loop runs only where the device can hover.
 */
export function loopVignettes() {
  if (!matchMedia("(hover: hover)").matches) return () => {};
  const timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
  const onOver = (event: PointerEvent) => {
    const vignette = vignetteOf(event.target);
    if (vignette && !vignette.contains(event.relatedTarget as Node | null))
      rewindFinished(vignette);
  };
  const onEnd = (event: AnimationEvent) => {
    const vignette = vignetteOf(event.target);
    if (!vignette?.matches(":hover")) return;
    clearTimeout(timers.get(vignette));
    timers.set(
      vignette,
      setTimeout(() => vignette.matches(":hover") && rewindFinished(vignette), 900),
    );
  };
  document.addEventListener("pointerover", onOver);
  document.addEventListener("animationend", onEnd);
  return () => {
    document.removeEventListener("pointerover", onOver);
    document.removeEventListener("animationend", onEnd);
  };
}

export function MotionObservers() {
  const still = useStill();
  useEffect(() => {
    if (still) return;
    const stopWatch = watchMotion();
    const stopLoop = loopVignettes();
    return () => {
      stopWatch();
      stopLoop();
    };
  }, [still]);
  return null;
}

/**
 * Stores the visitor's choice and applies it to the root element.
 *
 * @remarks
 * The inline script in the layout reads the same `motion` key before the first paint.
 */
function setPaused(paused: boolean) {
  document.documentElement.dataset.motion = paused ? "paused" : "playing";
  try {
    localStorage.setItem("motion", paused ? "paused" : "playing");
  } catch {
    /** Private windows can block storage. The choice then lasts for this page view only. */
  }
}

export function PauseMotionButton({ label, className }: { label: string; className?: string }) {
  const paused = useMotionPaused();
  const Icon = paused ? Play : Pause;
  return (
    <button
      type="button"
      aria-pressed={paused}
      onClick={() => setPaused(!paused)}
      className={cn(
        "inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2",
        className,
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {label}
    </button>
  );
}
