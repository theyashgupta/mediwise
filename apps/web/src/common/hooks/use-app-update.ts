import { useSyncExternalStore } from "react";
import { createListeners } from "@/common/utils/listeners";

const { subscribe, notify } = createListeners();
let waiting: ServiceWorker | undefined;

/** Marks a new build as installed and waiting for the user to start it. */
export function setWaitingWorker(worker: ServiceWorker) {
  waiting = worker;
  notify();
  navigator.serviceWorker.addEventListener("controllerchange", clearWaitingWorker, { once: true });
}

/**
 * Removes the update line when a new build takes control of the page.
 *
 * @remarks
 * The swap reaches every open tab, also the tabs that did not tap Update.
 */
function clearWaitingWorker() {
  waiting = undefined;
  notify();
}

/**
 * Starts the waiting build and reloads the page when it takes control.
 *
 * @remarks
 * Only a tap calls this, so a new build never replaces the page in the middle of a form. When another tab already started the build, the page only reloads.
 */
export function applyUpdate() {
  if (!waiting) return;
  if (waiting === navigator.serviceWorker.controller || waiting.state === "activated") {
    window.location.reload();
    return;
  }
  navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), {
    once: true,
  });
  waiting.postMessage("skip-waiting");
}

export function useUpdateAvailable() {
  return useSyncExternalStore(subscribe, () => waiting !== undefined);
}
