# app

The app uses `router.ts` to build the TanStack router and `providers.tsx` to wrap the tree in `QueryClientProvider`. `service-worker.ts` registers `/sw.js` for offline caching, app updates and the Android share target. Put nothing feature-specific here.
