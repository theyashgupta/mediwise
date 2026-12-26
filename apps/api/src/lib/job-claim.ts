import { AsyncLocalStorage } from "node:async_hooks";

export const jobClaim = new AsyncLocalStorage<() => Promise<boolean>>();
