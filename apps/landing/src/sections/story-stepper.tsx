"use client";

import { useEffect, useRef, useState } from "react";
import { PauseMotionButton, useStill } from "@/components/motion";
import { Phone, Screen, type ScreenName } from "@/components/phone";
import type { Locale } from "@/config/messages";
import { cn } from "@/lib/utils";

export type StoryStep = {
  label: string;
  title: string;
  body: string;
  screen: ScreenName;
  alt: string;
};

export const stepMs = 4500;

/**
 * Moves to the next step after `stepMs`, from the last step back to the first, and returns the cancel.
 */
export function scheduleNext(active: number, count: number, go: (step: number) => void) {
  const timer = setTimeout(() => go((active + 1) % count), stepMs);
  return () => clearTimeout(timer);
}

export function StoryStepper({
  locale,
  steps,
  pauseLabel,
}: {
  locale: Locale;
  steps: StoryStep[];
  pauseLabel: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [inView, setInView] = useState(false);
  const still = useStill();
  const running = inView && !still;
  const go = setActive;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.25 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(
    () => (running ? scheduleNext(active, steps.length, go) : undefined),
    [running, active, steps.length, go],
  );

  return (
    <div
      ref={ref}
      className="mt-10 grid items-center gap-8 lg:mt-14 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-16"
    >
      <div className="mx-auto flex w-full max-w-[220px] flex-col items-center gap-4 lg:max-w-none">
        <Phone>
          {steps.map((step, index) => (
            <Screen
              key={step.screen}
              locale={locale}
              name={step.screen}
              alt={step.alt}
              loading={index ? "lazy" : "eager"}
              className={cn("story-screen", index !== active && "opacity-0")}
            />
          ))}
        </Phone>
        <PauseMotionButton label={pauseLabel} />
      </div>
      <ol className="space-y-1">
        {steps.map((step, index) => (
          <li key={step.screen}>
            <button
              type="button"
              aria-current={index === active ? "step" : undefined}
              onClick={() => go(index)}
              className="group relative grid w-full grid-cols-[24px_1fr] gap-3 overflow-hidden rounded-xl px-4 py-3 text-left transition-colors hover:bg-card focus-visible:outline-2 aria-[current]:bg-card aria-[current]:ring-1 aria-[current]:ring-border"
            >
              <span
                aria-hidden
                className="font-mono text-sm leading-6 text-muted-foreground group-aria-[current]:text-primary"
              >
                {index + 1}
              </span>
              <span className="sr-only">{step.label}</span>
              <span>
                <span className="block font-medium lg:text-lg">{step.title}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground lg:text-base">
                  {step.body}
                </span>
              </span>
              {running && index === active && (
                <span
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary"
                  style={{ animation: `grow-x ${stepMs}ms linear` }}
                />
              )}
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
