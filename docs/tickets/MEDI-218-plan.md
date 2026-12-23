# CAPACITOR_PLAN (MEDI-218, Part 1)
Capacitor 9 is current (core and cli 9.2.1, Node 24 or later). Toolchain: Xcode 27, iOS 16, Android Studio 2026.1.4, SDK 37 (min 26), JDK 21. New iOS projects use SPM by default [S1][S2]. Ticket premises that the repository does not support: no magic link call, no Playwright phone project, no `lint:typed` script.

## 1. Layout (decision of Yash: `apps/mobile`)
- `apps/mobile` holds `capacitor.config.ts`, `android/`, `ios/`, the plugins and `src/bridge.ts`. `capacitor.config.ts` sets `webDir: "www"`, a copy of `apps/web/dist-native` plus the bridge file. `apps/web` gets no Capacitor dependency. RoadReady, myfinapp and bank_man use this layout with pnpm, and RoadReady needs no linker setting on 9.2 [S6][S7][S8].
- Commit `android/` and `ios/`. Ignore `apps/web/dist-native`, `apps/mobile/www` and the copied `public` folders. Generated Gradle paths point into `node_modules/.pnpm` with versions, so they change on each upgrade [S6]. ESLint and Prettier in `apps/mobile` ignore `android/`, `ios/` and `www/`.
- Web change: `apps/web/package.json` script `"build:native": "node scripts/pull-content.ts && vite build -m native"`. In mode `native`, `vite.config.ts:94-99` sets `build.outDir` to `dist-native` and drops `serviceWorkerPlugin` and `siteFilesPlugin`. The one native flag is `import.meta.env.MODE === "native"`. It is a build constant, so the web build removes every native branch.
- `apps/web/turbo.json`: add `"build:native": { "dependsOn": ["^build"], "env": ["CMS_URL"], "outputs": ["dist-native/**"] }`. A package config can add a task that the root does not have [S10].
- `apps/mobile/turbo.json`: `{ "extends": ["//"], "tasks": { "bundle": { "dependsOn": ["@mediwise/web#build:native"], "outputs": ["www/**"] }, "sync": { "dependsOn": ["bundle"], "cache": false } } }`. `sync` is not cached because it writes into `android/` and `ios/` [S10].
- `apps/mobile/package.json` (phase b): name `@mediwise/mobile`, private, AGPL-3.0-only, type module.
  - scripts: `"bundle": "vite build && cp -R ../web/dist-native/. www"` (Vite empties `www` first, so the bridge builds before the copy), `"sync": "cap sync"`, `"android:debug": "cd android && ./gradlew assembleDebug"`, and `typecheck`, `lint`, `test` as in `apps/web/package.json:13-15`.
  - dependencies: `@capacitor/core` 9.2.1, `@capacitor/android` 9.2.1, `@capacitor/app` 9.0.3, `@capacitor/browser` 9.0.3, `@capacitor/status-bar` 9.0.3, `@capacitor/keyboard` 9.0.0, `@capacitor/splash-screen` 9.0.3, `@mediwise/shared` workspace. Phase c adds `@capgo/capacitor-share-target` 9.0.0. Phase d adds `@capacitor/ios`. Pin the platform packages to the core version.
  - devDependencies: `@capacitor/cli` 9.2.1, `@mediwise/config`, `typescript` 6.0.3, `vite` 8.3.8, `vitest` 5.1.0. The CLI finds plugins only in this package.json [S4].
- Root `package.json`, root `turbo.json`, `pnpm-workspace.yaml`: no change. `apps/*` (`pnpm-workspace.yaml:2`) already matches. Add an `allowBuilds` entry only if `pnpm install` reports a blocked build script.
- Build order: `@mediwise/web#build:native`, then `@mediwise/mobile#bundle`, then `sync`, then Gradle or `xcodebuild`.
- No change to the web tasks:
  - `pnpm check` (`package.json:15`) also runs the mobile typecheck, lint and test (Node only, no SDK). The web tasks stay the same.
  - `pnpm size` (`package.json:23`) and `scripts/bundle-size.mjs:15` read `apps/web/dist`. The native build writes `dist-native`. The flag is a constant, so the native branches do not reach `dist`.
  - e2e (`apps/e2e/playwright.config.ts:22-24`) serves the dev server and `dist`. No change.
  - deploy-web builds the `build` task (`deploy-web.yml:44`) and deploys `apps/web/dist` (`:62`). Its path filter (`:8-12`) does not include `apps/mobile/**`. A change in `packages/` redeploys web, as it does today.
  - All CI jobs also install the mobile packages. Check the install-hook allowlist in `supply-chain-scan.yml` in phase b.
- Lint: add `mobile` to the `crossAppImports` regex (`apps/web/eslint.config.js:9`). Add `{ group: ["@capacitor/*", "@capacitor-community/*", "@capgo/*"] }` to `patterns` at `:64`. That block skips `src/components/ui` and `controls` (`:55`). There, pnpm strict resolution fails an import that has no dependency. Add one case to `eslint.config.test.js`.

## 1b. How web code calls native code (patterns found [S5][S9])
- A. Shared platform package with web and native code, or a dynamic import behind a platform check, or the Capacitor web fallbacks: all three put Capacitor in the dependency tree of web. Rejected by the decision.
- B. Injection at the app entry (AFFiNE): typed, one bundle. But `apps/mobile` must build the web source, which breaks "the web build is the input" and the `crossAppImports` rule.
- C. Native default behavior and config only (CapacitorHttp, the back button): no code, but it cannot do sign-in or share.
- D. Recommended: an injected bridge. `apps/mobile/src/bridge.ts` imports the plugins, and Vite builds it as one IIFE file, `www/native-bridge.js`, because a classic script cannot load a module with imports. The native web build adds `<script src="/native-bridge.js">` before the app entry. The bridge sets `window.mediwiseNative`. Its type lives in `packages/shared/src/native-bridge.ts` (type only, 0 bytes in web). Web reads it in one file, `apps/web/src/common/platform/native.ts`. Cost: two bundles, one global, a fixed load order. bank_man uses the same interface with a web stub [S8].
- The bridge alone does the back button, the status bar, the keyboard and the splash screen. These need no web change.

## 2. Sign-in
- Today: password (`use-auth.ts:18`), sign-up confirm link (`:36`), Google OAuth with PKCE (`:68-73`, `lib/supabase.ts:10-12`), reset link (`:84`), callback `/auth/callback` (`routes/auth/callback.tsx:4`). All three links use `window.location.origin`. In the app this is `https://localhost` or `capacitor://localhost`, which is not on the redirect list (`docs/DEPLOY.md:141-144`).
- Google in the app: `signInWithOAuth` with `skipBrowserRedirect: true` and `redirectTo: me.theyashgupta.mediwise://auth/callback`. The bridge opens the URL in `@capacitor/browser` (Custom Tabs or SFSafariViewController, not a WebView). On `appUrlOpen` it closes the browser and does a full page load of `/auth/callback?code=...`. At load the Supabase client exchanges the code with the PKCE verifier in WebView storage. A router navigation does not read the code [S3][S11].
- Email links in the app use the web origin (`VITE_APP_ORIGIN`, `vite.config.ts:90,100`). A sign-up confirm link confirms the email in the browser, and then the user signs in with a password in the app. "Forgot password" opens the web reset page in the system browser, because the PKCE verifier is not in that browser.
- Supabase: add `me.theyashgupta.mediwise://auth/callback**` to the redirect list of dev and prod (orchestrator). The exact entry does not match the app’s `?next=` query. Google Cloud: no change, the redirect URI is the Supabase callback (`DEPLOY.md:170-171`).
- Limit: https App Links and Universal Links need the signing certificate SHA-256 and the Apple Team ID. Both are out of this card.

## 3. API access
- Origins: Android `https://localhost`, iOS `capacitor://localhost` [S3]. Keep CapacitorHttp off.
- Token: Bearer header only (`apps/web/src/lib/api.ts:16-19`, `apps/api/src/middleware/auth.ts:33`). No cookies.
- Defect: `parseOrigins` (`apps/api/src/config/env.ts:11`) maps each origin through `new URL().origin`. Node 24.18.1 returns the string `"null"` for `capacitor://localhost`. Phase a keeps the exact string for a non-http scheme and never allows `"null"`.
- Render `CORS_ORIGINS` (`render.yaml:23-24`): append the two native origins after the web origin. `CORS_ORIGINS[0]` is the Cashfree `return_url` base (`payments.cashfree.ts:58`).
- CSP: `apps/web/public/_headers:2,7` is a Cloudflare Pages file. The WebView has no CSP and no Permissions-Policy. Pick: the native build adds a meta CSP with the same `connect-src` and no Cashfree hosts. A test like `config/headers.test.ts` checks it and the inline script hash. Device check: it must not block the Capacitor bridge.
- Device checks: the XHR PUT to Supabase signed URLs (`upload-file.ts:17-26`) from both origins, the CORS preflight for `Authorization` (`app.ts:54`), and a reload on a deep path (no `_redirects` in the WebView).

## 4. Upload
- `drop-zone.tsx:58-69`: `type="file" multiple`, 5 types and `.heic`, no `capture`. Limits 20 files, 25 MB, 100 MB (`packages/shared/src/index.ts:122-124`). The same code runs in the app.
- Camera: Android uses the Capacitor file chooser, iOS shows Photo Library, Take Photo and Choose File. iOS needs `NSCameraUsageDescription` and `NSPhotoLibraryUsageDescription`. Device check in phases c and d.
- Share from another app: today the manifest `share_target` (`site-files.ts:21-43`) and `sw.js:55,81-90`. In the app there is no worker. The bridge uses `@capgo/capacitor-share-target` (community plugin, no official one [S1]) and gives the files to `use-shared-files.ts:18-26`, so the 20-file check (`use-selected-files.ts:25-44`) applies. iOS needs a Share Extension target: see Q8.

## 5. Service worker and updates (MEDI-197 `6ac548e`, MEDI-198 `4380125`)
- Turn it off in the app. The native build does not register (`app/providers.tsx:10`) and emits no `sw.js` and no manifest. The install banner and hint (`dashboard-container.tsx:107-110`) and the update line (`app-shell.tsx:88`) do not show.
- Reason: all files are local. Registration under `capacitor://` is reported to fail on iOS (unverified [S12]). The bridge receives the shares.
- The MEDI-197 chunk reload (`main.tsx:9`) stays. It does no harm with local files.
- A new web build reaches an installed app only through a store release. No `server.url`, no live update. Limit: old app versions keep running against the current API. See Q9.

## 6. Screens
- `index.html:7` has `viewport-fit=cover`. Safe-area classes exist (`app-shell.tsx:65,82`, `mobile-tab-bar.tsx:46`). Capacitor 9 SystemBars `native` pads the WebView below WebView 140 [S1]. Keep the default and check on a device.
- Back button: no `popstate` code in web. The bridge calls `history.back()`, or minimizes the app at the root. Check that an open dialog closes first.
- Status bar: the bridge follows `theme-color` (`index.html:18-19`, `use-theme.ts:29-32`).
- Deep link to a report: `me.theyashgupta.mediwise://reports/<id>` opens `/reports/$reportId`. https links come later (see 2).
- Phone layout: `mobile-tab-bar.tsx:20-74`. Device checks: `window.print()` (`report-export-container.tsx:29,78`) and the `download` link (`download.ts:11`) may not work in a WebView.

## 7. Payments (limit)
- One flag: `paymentsEnabled` (`modules/payments/config/payments.ts:3`) becomes false in the native build. The Cashfree script never loads.
- `/credits` shows the balance only. Native copy removes the "cannot buy, contact us" text (`credits-info.tsx:22-27`) and the buy step text (`out-of-questions.tsx:39`). The links at `settings-container.tsx:183`, `profile-menu.tsx:102` and `upload-report-container.tsx:43,131` stay and open the balance.
- Google allows consumption-only apps and permits "buy on our website" with no link [S13].
- Blocker for iOS release: Apple 3.1.3(b) allows web-bought credits only if the app also sells them as in-app purchases [S14].

## 8. Store rules that affect the build now
- Disclaimer: `config/messages/en/common.ts:8` in the footer. Google requires "not a medical device and does not diagnose, treat, cure, or prevent any medical condition" in the store description, and the Health apps declaration [S15].
- Privacy: `/privacy` exists, processors in `content/legal.en.json:12`. Data safety (Google) and the Health privacy label (Apple) go in phase e [S16]. The Android app sets `android:allowBackup="false"` to keep health data out of cloud backups.
- Apple 5.1.2(i): explicit permission before data goes to a third-party AI. Phase e checks that the consent (`consent-label.tsx:13-18`) names Anthropic [S14].
- Deletion: in-app exists (`settings-container.tsx:286-302`, `DELETE /me`). Google also needs a public web page to request deletion. None exists, so phase e adds one [S17].
- Apple 4.8: Google sign-in needs an equivalent private login. Apple 4.2: a plain web wrapper risks rejection [S14].
- Blocker for release: Google requires an organization account for health apps [S18]. Apple 5.1.1(ix) says health apps "should be submitted by a legal entity" [S14].

## 9. Toolchain on this Mac
- Installed: Command Line Tools only, Node 24.18.1, pnpm 11.22.0. Not installed: Xcode, Java, Android SDK, CocoaPods. Disk 192 GB free, RAM 8 GB.
- Android debug APK: GitHub Actions `ubuntu-latest`, JDK 21, `assembleDebug`, APK as artifact. iOS: runner `xcode-27`, simulator build, no signing [S2]. Signed AAB and archive: a later card. The APK job reads the secrets `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and sets `VITE_APP_ORIGIN`, as `deploy-web.yml:47-52` does. Without it the email links point to `http://localhost:5173`.
- Local: none. Install the CI APK on an Android phone.

## 10. Tests
- e2e has one project, Desktop Chrome. Phone widths come from `setViewportSize` 390x844 (`score-ring.spec.ts:56`). `offline.spec.ts` covers the worker.
- Phase a: one chromium spec on `dist-native`: no buy button, no worker, the meta CSP, web works with no bridge. Vitest for the CORS parse and `native.ts`.
- Phase b and later: Vitest for the bridge with plugin mocks. Phase c: an emulator smoke in CI (launch, sign-in page renders, back button).

## 11. Phases (one PR each)
- a. Web and API behind the native flag: `build:native`, `native.ts`, bridge type, payments, worker, auth URLs, meta CSP, CORS fix, lint rule, the spec.
- b. `apps/mobile`, `android/`, the bridge (back, status bar, keyboard, splash), the turbo tasks, a CI job for the debug APK.
- c. Android: Google sign-in, the custom scheme, upload and camera, share-in, emulator smoke. Orchestrator sets the redirect list and Render origins.
- d. iOS: `ios/` with SPM, usage strings, the scheme, a simulator build on `xcode-27`.
- e. Store metadata: 1024 px icon, splash, store text with the disclaimer, data safety and privacy facts, the public deletion page.

## 12. Open questions (recommended pick first)
- Q1 App id: `me.theyashgupta.mediwise` (the owned domain, NOTES MEDI-50). It cannot change after the first upload.
- Q2 App name: "MediWise" under the icon. Check the store title in phase e.
- Q3 Native calls: injected bridge (1b D). Fallback: AFFiNE entry injection.
- Q4 OAuth return: custom scheme now, https links with the signing card.
- Q5 iOS sign-in: hide Google on iOS until a Sign in with Apple card (Apple 4.8).
- Q6 iOS credits: build phase d, and hold the iOS release for the store billing card (3.1.3(b)).
- Q7 Backend of the debug APK: dev (`mediwise-dev`). The release build uses prod.
- Q8 iOS share-in: a later card after phase d.
- Q9 Old app versions: the app sends its version in a header, the API answers a problem below a minimum, and the app shows "Update the app". Build it before the first store release.
- Q10 Organization accounts: Google requires one, Apple says "should". Keep it last, as decided, and treat it as a release blocker.

## Sources
- S1 capacitorjs.com/docs/updating/9-0, /docs/config, /docs/apis/system-bars
- S2 github.blog/changelog/2026-10-16-xcode-27-runner-image-generally-available | S3 ionicframework.com/docs/troubleshooting/cors, capacitorjs.com/docs/apis/app
- S4 github.com/ionic-team/capacitor/blob/main/cli/src/util/plugin.ts, cli/src/config.ts
- S5 github.com/toeverything/AFFiNE (packages/frontend/apps/ios/src/app.tsx)
- S6 github.com/Necookie/roadready-monorepo (apps/mobile, webDir ../web/dist-mobile)
- S7 github.com/qashsolutions/myfinapp (apps/mobile, webDir ../web/dist)
- S8 github.com/FuadModaresi/bank_man (apps/mobile, NativeSmsBridge)
- S9 capacitorjs.com/docs/apis/http | S10 turborepo.dev/docs/reference/package-configurations
- S11 supabase.com/docs/guides/auth/sessions/pkce-flow, /guides/auth/native-mobile-deep-linking
- S12 github.com/ionic-team/capacitor/issues/7069 | S13 support.google.com/googleplay/android-developer/answer/10281818
- S14 developer.apple.com/app-store/review/guidelines (1.4.1, 3.1.3, 4.2, 4.8, 5.1.1, 5.1.2)
- S15 support.google.com/googleplay/android-developer/answer/16679511 | S16 support.google.com/googleplay/android-developer/answer/10787469, developer.apple.com/app-store/app-privacy-details
- S17 support.google.com/googleplay/android-developer/answer/13327111 | S18 support.google.com/googleplay/android-developer/answer/10788890
