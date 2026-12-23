# MediWise mobile

## Continuous integration

GitHub Actions runs both workflows for changes in `apps/mobile`, `apps/web` or `packages` on pull requests and pushes to `main`.
You can also start each workflow manually.

- Android builds a debug APK with Gradle. It uploads the APK and checks sign-in and Back on an emulator.
- iOS builds an unsigned app with Xcode 27. Maestro checks that the sign-in page appears without Google sign-in on an iPhone simulator. The workflow uploads a screenshot and includes Maestro debug output on failure.

## Run the app on an iPhone with a free Personal Team

1. Install Xcode 27, Node.js 24 and pnpm 11 on your Mac.
2. Run `pnpm install` in the repository root.
3. Set these variables in `apps/web/.env.native.local`.
   - `VITE_API_URL`
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_APP_ORIGIN`
   - `VITE_LANDING_URL`
4. Run `pnpm turbo run sync --filter @mediwise/mobile --force` in the repository root. Turbo does not detect changes to the `.env.native.local` file.
5. Open `apps/mobile/ios/App/App.xcodeproj` in Xcode.
6. Add your Apple Account in **Xcode > Settings > Accounts**.
7. Select the **App** target.
8. In **Signing & Capabilities**, select your **Personal Team** under **Team**.
9. If Xcode requests a unique bundle identifier, enter one.
10. Connect your iPhone to the Mac.
11. If the iPhone asks, trust the Mac.
12. Enable **Developer Mode** in **Settings > Privacy & Security** on the iPhone.
13. In Xcode, select your iPhone as the run destination.
14. Select **Product > Run**.
15. On the iPhone, trust the developer in **Settings > General > VPN & Device Management**.
16. Open MediWise.
