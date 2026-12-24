# MediWise mobile

## Device lab

On a test Mac, install Homebrew and finish Xcode setup first. Select Xcode 27 and install an iOS simulator runtime.
Use a trusted home network. The results server has no password.

```bash
curl -fsSL https://raw.githubusercontent.com/theyashgupta/mediwise/main/apps/mobile/scripts/device-lab.sh | bash -s --
```

Append flags after `--`. By default the lab builds both apps from `main` and serves all runs at `http://<Mac LAN address>:4780/`.

| Option | Effect |
| --- | --- |
| `--ios`, `--android` | Select one or both platforms. Linux CI runs Android only. |
| `--flow NAME` | Run the named step and its prerequisites. |
| `--no-serve` | Return the exit code after the run. |
| `--watch` | Poll the remote branch every minute. Run again when its commit changes. |

The steps are `launch`, `sign-in`, `upload`, `open-report`, `back`, `deep-link`, `share` and `sign-out`.
Only Android runs `back` and `share`. A focused `sign-out` needs only launch and sign-in.
Only a failed launch or sign-in stops the device run. Steps with failed prerequisites are skipped.
The lab retries a flow once if Maestro reports `Device server died`.
A failure sets a nonzero exit code. The server stays up until you press Ctrl-C.

Set `LAB_REF` on the Bash command to select a branch or tag for the managed clone.
For a local checkout, use the following command from the repository root.
It copies tracked and nonignored files, including local edits, and excludes dotenv files. With `LAB_SOURCE`, watch mode rebuilds your current files when the remote branch changes. It never updates your checkout.

```bash
LAB_SOURCE="$PWD" bash apps/mobile/scripts/device-lab.sh --android --flow upload --no-serve
```

Homebrew installs missing tools for the selected platforms. These include Node 24, Corepack, Python 3, OpenJDK 21,
Docker CLI, Colima, Supabase CLI, Maestro, Poppler and Android command-line tools.
Corepack runs the repository version of pnpm. If the lab reports missing Android SDK licenses, run this command in Terminal to review them, then rerun the lab.

```bash
prefix=$(brew --prefix)
sdk="$prefix/share/android-commandlinetools"
JAVA_HOME="$prefix/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home" \
  "$sdk/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$sdk" --licenses
```

The SDK manager installs missing emulator tools, platform tools, the Android 37 platform and an Android 36 Google APIs image.
Gradle can download additional build tools. Use English device settings.

The lab uses a separate Colima VM on macOS, local Supabase and a loopback API on port 3101.
It creates one fictional account per device and reads the sample PDF with Claude stubs.
Keep the default Supabase ports, port 3101 and emulator port 5580 free. Run one lab at a time.

- `~/app-lab/mediwise` holds the managed clone. The lab switches this checkout to the requested commit.
- `~/app-lab/home`, `tmp` and `DerivedData` hold tool state, caches, the VM, Android device data and builds.
- `~/app-lab/logs/<UTC time>/` holds private build logs, Maestro diagnostics and Android `share-logcat.log`.
- `~/app-lab/results/<UTC time>/` holds the commit, step outcomes and durations in `index.json`, a run log, screenshots, videos and filtered Maestro JUnit reports.
- Outside the lab, Homebrew writes to its prefix and Android writes to its SDK folder.
  CoreSimulator also writes device data and logs under the macOS user account.

Press Ctrl-C to stop watching or serving. The runner removes its temporary source copy and stops the API and devices after a run.
Each run stops Supabase and deletes its local data. Colima stays available for the next run. To stop the lab VM on the Mac, run this command.

```bash
HOME="$HOME/app-lab/home" COLIMA_HOME="$HOME/app-lab/home/.colima" colima stop
```

## Continuous integration

The Device lab workflow runs only on manual requests until the iOS header and Android share defects are fixed. Both jobs upload results, including failed runs.
The iOS lab uses the Intel runner for Colima. Nested virtualization on this runner is unproven.

Both smoke workflows run on pull requests that change `apps/mobile`, `apps/web` or `packages`.
Android also runs on pushes to `main` with those changes.
Both workflows build MediWise Test with the [dev services](../../docs/DEPLOY.md#test-builds-use-dev).
You can also start each workflow manually.

- Android builds a debug APK with Gradle. It uploads the APK and checks sign-in and Back on an emulator.
- iOS builds an unsigned app with Xcode 27. Maestro checks that the sign-in page appears without Google sign-in on an iPhone simulator. The workflow uploads a screenshot and includes Maestro debug output on failure.

## Run the app on an iPhone with a free Personal Team

1. Install Xcode 27, Node.js 24 and pnpm 11 on your Mac.
2. Run `pnpm install` in the repository root.
3. A Debug build uses the backend from the web files of the last sync. Replace any production values in `apps/web/.env.native.local` with [dev values](../../docs/DEPLOY.md#test-builds-use-dev). Sync again before you build. Check these settings.
   - `VITE_API_URL`
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_APP_ORIGIN=http://localhost:5173`
   - `VITE_PAYMENTS_ENABLED=false`
   - `VITE_LANDING_URL`
4. Run `pnpm turbo run sync --filter @mediwise/mobile --force` in the repository root. Turbo does not detect changes to the `.env.native.local` file.
5. Open `apps/mobile/ios/App/App.xcodeproj` in Xcode.
6. Add your Apple Account in **Xcode > Settings > Accounts**.
7. Select the **App** target.
8. In **Signing & Capabilities**, select your **Personal Team** under **Team**.
9. Keep the Debug bundle identifier `me.theyashgupta.mediwise.test`. Report links do not work with a different identifier.
10. Connect your iPhone to the Mac.
11. If the iPhone asks, trust the Mac.
12. Enable **Developer Mode** in **Settings > Privacy & Security** on the iPhone.
13. In Xcode, select your iPhone as the run destination.
14. Select **Product > Run**.
15. On the iPhone, trust the developer in **Settings > General > VPN & Device Management**.
16. Open MediWise Test.
