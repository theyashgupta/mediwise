#!/bin/bash
set -euo pipefail

fail() {
  failure=$*
  if ((BASH_SUBSHELL)); then echo "$failure" >&2; fi
  exit 1
}

# shellcheck disable=SC2329
finish() {
  local status=$1 command=$2
  if [[ -n ${server:-} ]]; then kill "$server" 2>/dev/null || true; fi
  if ((status)); then
    printf 'Device lab: %s\n' "${failure:-Failed during $phase at $command (exit $status)}" >&2
  fi
}
need() { command -v "$1" >/dev/null || fail "Install $1 first."; }
install_tool() {
  if ! command -v "$1" >/dev/null; then
    shift
    echo "Installing with brew install $*"
    brew install "$@"
  fi
}

setup() {
  LAB="$HOME/app-lab"
  export HOME="$LAB/home" PATH="/opt/homebrew/bin:$PATH"
  export TMPDIR="$LAB/tmp" COREPACK_HOME="$HOME/corepack" COLIMA_HOME="$HOME/.colima"
  export GRADLE_USER_HOME="$HOME/.gradle" ANDROID_USER_HOME="$HOME/.android"
  export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd" MAESTRO_OPTS="-Duser.home=$HOME"
  export MAESTRO_DRIVER_STARTUP_TIMEOUT=600000
  export JAVA_TOOL_OPTIONS="-Duser.home=$HOME" MAESTRO_CLI_NO_ANALYTICS=1
  export HOMEBREW_CACHE="$HOME/brew-cache" HOMEBREW_LOGS="$HOME/brew-logs"
  export HUSKY=0 TURBO_TELEMETRY_DISABLED=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
  unset CMS_URL ANTHROPIC_API_KEY SUPABASE_ACCESS_TOKEN DATABASE_URL DATA_KEY_V2 NODE_OPTIONS
  for variable in ${!VITE_@}; do unset "$variable"; done
  mkdir -p "$TMPDIR" "$HOME" "$LAB/results" "$ANDROID_AVD_HOME"
  if [[ $os == Darwin ]]; then
    need brew
    prefix=$(brew --prefix)
    export DOCKER_HOST="unix://$COLIMA_HOME/default/docker.sock"
    if ! node -e 'process.exit(+process.versions.node.split(".")[0]<24?1:0)' 2>/dev/null; then
      export PATH="$prefix/opt/node@24/bin:$PATH"
      if ! "$prefix/opt/node@24/bin/node" -v >/dev/null 2>&1; then
        echo "Installing with brew install node@24"
        brew install node@24
      fi
    fi
    export JAVA_HOME="$prefix/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home"
    export PATH="$JAVA_HOME/bin:$PATH"
    if [[ ! -x $JAVA_HOME/bin/java ]]; then
      echo "Installing with brew install openjdk@21"
      brew install openjdk@21
    fi
    install_tool corepack corepack
    install_tool python3 python
    install_tool colima colima
    install_tool docker docker
    install_tool supabase supabase/tap/supabase
    install_tool maestro mobile-dev-inc/tap/maestro
    install_tool pdftotext poppler
    if ((android)); then
      export ANDROID_HOME="$prefix/share/android-commandlinetools"
      export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
      install_tool sdkmanager --cask android-commandlinetools
    fi
    if ((ios)); then need xcrun; xcodebuild -version; fi
  fi
  for tool in git python3 node corepack docker supabase maestro pdftotext java curl; do need "$tool"; done
  node -e 'process.exit(Number(process.versions.node.split(".")[0])>=24?0:1)' || fail "Node 24 required."
  if ((android)); then
    [[ -n ${ANDROID_HOME:-} ]] || fail "Set ANDROID_HOME for Android setup."
    export ANDROID_SDK_ROOT="$ANDROID_HOME"
    export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
    need sdkmanager
    need avdmanager
    if [[ ! -f $ANDROID_HOME/licenses/android-sdk-license ]]; then
      local license_command
      printf -v license_command '%q --sdk_root=%q --licenses' "$(command -v sdkmanager)" "$ANDROID_HOME"
      if [[ -n ${JAVA_HOME:-} ]]; then
        printf -v license_command 'JAVA_HOME=%q %s' "$JAVA_HOME" "$license_command"
      fi
      fail "Review the Android SDK licenses, then rerun the lab. Run: $license_command"
    fi
    abi=x86_64
    if [[ $(uname -m) == arm64 ]]; then abi=arm64-v8a; fi
    system_image="system-images;android-36;google_apis;$abi"
    echo "Installing missing Android packages for $abi (image 36, platform 37.0, emulator, platform-tools)"
    phase="sdkmanager setup"
    sdkmanager --sdk_root="$ANDROID_HOME" "platform-tools" "emulator" "platforms;android-37.0" "$system_image" >/dev/null
    phase="tool setup"
    need adb
    need emulator
  fi
  if [[ $os == Darwin ]]; then
    colima status >/dev/null 2>&1 || colima start --cpu 4 --memory 8 --disk 40
  fi
  docker info >/dev/null
  supabase stop --project-id mediwise-e2e --no-backup
}

checkout() {
  if [[ -n ${LAB_SOURCE:-} ]]; then
    source_dir=$(cd "$LAB_SOURCE" && pwd)
  else
    source_dir="$LAB/mediwise"
    if [[ ! -d $source_dir/.git ]]; then
      git clone --branch "$ref" https://github.com/theyashgupta/mediwise.git "$source_dir"
    fi
    git -C "$source_dir" fetch origin "$ref"
    git -C "$source_dir" switch --detach FETCH_HEAD
  fi
  commit=$(git -C "$source_dir" rev-parse HEAD)
}

stage() {
  mkdir "$work"
  # Vite, Drizzle and Supabase discover dotenv files even with explicit process variables.
  (cd "$source_dir" && git ls-files -z --cached --others --exclude-standard |
    python3 -c '
import os, shutil, sys
from pathlib import Path
for name in sys.stdin.buffer.read().split(b"\0"):
    if not name: continue
    path = Path(os.fsdecode(name))
    if path.name.startswith(".env") or not (path.is_file() or path.is_symlink()): continue
    target = Path(sys.argv[1]) / path
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(path, target, follow_symlinks=False)
' "$work")
  cd "$work"
  node "$scripts/lab-index.mjs" "$result/index.json" "$commit"
  mkdir -p "$HOME/bin"
  printf '%s\n' '#!/bin/bash' 'exec corepack pnpm "$@"' > "$HOME/bin/pnpm"
  chmod +x "$HOME/bin/pnpm"
  export PATH="$HOME/bin:$PATH"
  echo "Installing workspace dependencies with Corepack" >&3
  corepack pnpm install --frozen-lockfile
  docker network inspect mediwise-lab >/dev/null 2>&1 ||
    docker network create -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 mediwise-lab
  [[ $(docker network inspect -f '{{index .Options "com.docker.network.bridge.host_binding_ipv4"}}' mediwise-lab) == 127.0.0.1 ]] ||
    fail "Remove the mediwise-lab network with docker network rm mediwise-lab and rerun."
  supabase stop --workdir apps/e2e --no-backup
  stop_supabase=1
  supabase start --workdir apps/e2e --network-id mediwise-lab
  port=$(node "$scripts/lab-env.mjs" port)
  echo "Building the native bundle" >&3
  node "$scripts/lab-env.mjs" build
  (cd apps/api && exec node --import tsx --conditions=development "$scripts/lab-env.mjs" api "$private/ready") &
  api_pid=$!
  for ((i=0;i<120;i++)); do
    kill -0 "$api_pid" || fail "API exited."
    if [[ -f $private/ready ]] && curl -fsS http://127.0.0.1:3101/health >/dev/null 2>&1; then return; fi
    sleep 1
  done
  fail "API did not become ready."
}

reverse_ports() {
  adb reverse tcp:3101 tcp:3101 || return 1
  adb reverse "tcp:$port" "tcp:$port"
}

start_android() {
  (cd apps/mobile/android && ./gradlew --no-daemon assembleDebug)
  echo no | avdmanager create avd --force --name mediwise --package "$system_image" --device pixel_6
  "${LAB_EMULATOR:-emulator}" -avd mediwise -port 5580 -memory 4096 -cores 4 -wipe-data -no-window -no-audio -no-snapshot -no-boot-anim -gpu swiftshader_indirect &
  emulator_pid=$!
  device=emulator-5580
  export ANDROID_SERIAL="$device"
  for ((i=0;i<300;i++)); do
    kill -0 "$emulator_pid" || fail "Emulator exited."
    if [[ $(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r') == 1 ]]; then break; fi
    sleep 2
  done
  ((i<300)) || fail "Emulator boot timed out."
  adb logcat -G 16M
  reverse_ports
  adb install apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
  adb push "$sample" /sdcard/Download/sample-2025.pdf
  adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/sample-2025.pdf
}

start_ios() {
  xcodebuild -project apps/mobile/ios/App/App.xcodeproj -scheme App -configuration Debug \
    -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath "$LAB/DerivedData" CODE_SIGNING_ALLOWED=NO build
  model=$(xcrun simctl list devicetypes -j | python3 -c '
import json,sys
print(next(d["identifier"] for d in json.load(sys.stdin)["devicetypes"] if d["name"].startswith("iPhone 16")))')
  device=$(xcrun simctl create MediWiseLab "$model")
  simulator=$device
  xcrun simctl bootstatus "$device" -b
  xcrun simctl install "$device" "$LAB/DerivedData/Build/Products/Debug-iphonesimulator/App.app"
  xcrun simctl launch "$device" com.apple.DocumentsApp
  local group
  if ! group=$(xcrun simctl get_app_container "$device" com.apple.DocumentsApp group.com.apple.FileProvider.LocalStorage); then
    # Some runtimes expose the local provider only through the extension.
    group=$(xcrun simctl list devices -j | python3 -c '
import json, plistlib, sys
from pathlib import Path
devices = json.load(sys.stdin)["devices"]
root = next(Path(d["dataPath"]) for group in devices.values() for d in group if d["udid"] == sys.argv[1])
for meta in root.glob("Containers/Shared/AppGroup/*/.com.apple.mobile_container_manager.metadata.plist"):
    if plistlib.loads(meta.read_bytes()).get("MCMMetadataIdentifier") == "group.com.apple.FileProvider.LocalStorage":
        print(meta.parent)
        break
' "$device")
  fi
  [[ -d $group && $group == */Containers/Shared/AppGroup/* ]] || fail "Cannot find the simulator Files container."
  mkdir -p "$group/File Provider Storage"
  cp "$sample" "$group/File Provider Storage/"
}

send_share() {
  local id
  id=$(adb shell content query --uri content://media/external/file --projection _id:_display_name |
    sed -n 's/.*_id=\([0-9]*\), _display_name=sample-2025.pdf.*/\1/p')
  [[ $id =~ ^[0-9]+$ ]] || return 1
  adb shell am start -W -n me.theyashgupta.mediwise.test/me.theyashgupta.mediwise.MainActivity -a android.intent.action.SEND \
    -d "content://media/external/file/$id" -t application/pdf --grant-read-uri-permission --eu android.intent.extra.STREAM "content://media/external/file/$id" || return 1
}

run_step() {
  local name=$1 report="" output="$private/$platform/$1"
  mkdir -p "$output" || return 1
  if [[ $name == deep-link ]]; then report=$(node "$scripts/lab-seed.mjs" report "$session") || return 1; fi
  if [[ $name == share ]]; then
    send_share || return 1
    sleep 20
    adb logcat -d > "$private/share-logcat.log" || return 1
  fi
  local attempt
  for attempt in 1 2; do
    if (cd "$output" && maestro --device "$device" test --format junit --output report.xml \
      --test-output-dir "$output" --debug-output "$output/debug" \
      -e LAB_EMAIL="$email" -e REPORT_ID="${report:-unused}" "$work/apps/mobile/flows/$name.yaml"); then
      return 0
    fi
    if ((attempt == 2)) || ! grep -Fq "Device server died" "$output/report.xml"; then return 1; fi
    echo "$platform $name: Device server died, retrying once" >&3
    mv "$output/report.xml" "$output/first-attempt.xml" || return 1
    if [[ $platform == android ]]; then
      adb wait-for-device || return 1
      reverse_ports || return 1
    fi
  done
}

run_flows() {
  local platform=$1 name start elapsed status email session="$private/$1.json" failed=0
  local public="$result/$1" uploaded=0 opened=0
  mkdir -p "$public"
  email=$(node "$scripts/lab-seed.mjs" seed "$session")
  node "$scripts/lab-env.mjs" grant "$email"
  for name in launch sign-in upload open-report back deep-link share sign-out; do
    if [[ $platform == ios && ( $name == back || $name == share ) ]]; then continue; fi
    if [[ $flow == sign-out && $name != launch && $name != sign-in && $name != sign-out ]]; then continue; fi
    start=$(node -p 'Date.now()')
    if [[ ( $name == open-report || $name == deep-link ) && $uploaded == 0 ]] ||
       [[ $name == back && $opened == 0 ]]; then
      status=skipped
    elif run_step "$name"; then
      status=pass
      case $name in
        upload) uploaded=1 ;;
        open-report) opened=1 ;;
      esac
    else
      status=fail
      failed=1
    fi
    elapsed=$(( $(node -p 'Date.now()') - start ))
    node "$scripts/lab-index.mjs" "$result/index.json" "$commit" "$platform" "$name" "$status" "$elapsed"
    printf '%s %s %s %d ms\n' "$platform" "$name" "$status" "$elapsed" | tee -a "$result/run.log" >&3
    publish "$private/$platform/$name" "$public" "$name"
    if [[ $name == "$flow" || ( $status == fail && ( $name == launch || $name == sign-in ) ) ]]; then break; fi
  done
  if ((failed)); then failures=1; fi
}

publish() {
  # Raw output can contain headers, environment variables and device diagnostics.
  python3 - "$@" <<'PY'
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
from shutil import copyfile
source, dest = map(Path, sys.argv[1:3])
for f in source.rglob("*"):
    if f.suffix in (".png", ".mp4", ".mov") and f.is_file() and not f.is_symlink():
        copyfile(f, dest / f.name)
report = source / "report.xml"
if report.exists():
    tree = ET.parse(report)
    for item in tree.iter():
        item.text = item.tail = None
        for key, value in list(item.attrib.items()):
            if key == "name":
                item.set(key, sys.argv[3])
            elif key not in ("time","failures","tests","errors","skipped") or not value.replace(".", "", 1).isdigit():
                del item.attrib[key]
    tree.write(dest / (sys.argv[3]+".xml"))
PY
}

# shellcheck disable=SC2329
cleanup() {
  trap '' INT TERM HUP
  if [[ -n ${api_pid:-} ]]; then kill "$api_pid" || true; wait "$api_pid" || true; fi
  rm -f "$private/ios.json" "$private/android.json"
  if ((stop_supabase)); then
    supabase stop --workdir apps/e2e --no-backup || {
      echo "Could not stop Supabase. See $private/build.log" >&3
      exit 1
    }
  fi
  rm -rf "$work"
}

# shellcheck disable=SC2329
cleanup_device() {
  trap '' INT TERM HUP
  if [[ -n ${simulator:-} ]]; then
    xcrun simctl shutdown "$simulator" || true
    xcrun simctl delete "$simulator" || true
  fi
  if [[ -n ${emulator_pid:-} ]]; then kill "$emulator_pid" || true; wait "$emulator_pid" || true; fi
}

run_lab() {
  stop_supabase=0
  trap cleanup EXIT
  trap 'exit 130' INT TERM HUP
  failures=0
  stage
  for platform in ios android; do
    if [[ $platform == ios && $ios == 0 || $platform == android && $android == 0 ]]; then continue; fi
    set +e
    (
      set -e
      failures=0
      trap cleanup_device EXIT
      echo "Building and installing $platform" >&3
      if [[ $platform == ios ]]; then start_ios; else start_android; fi
      run_flows "$platform"
      exit "$failures"
    )
    code=$?
    set -e
    if ((code)); then
      echo "$platform failed. See the private build log." | tee -a "$result/run.log" >&3
      failures=1
    fi
  done
  return "$failures"
}

main() {
  failure='' server='' phase='argument parsing'
  trap 'finish "$?" "$BASH_COMMAND"' EXIT
  trap 'failure="Interrupted during $BASH_COMMAND"; exit 130' INT TERM HUP
  ios=0 android=0 watch=0 serve=1 flow='' ref=${LAB_REF:-main}
  os=$(uname -s)
  while (($#)); do
    case $1 in
      --ios) ios=1 ;;
      --android) android=1 ;;
      --flow) shift; flow=${1:-}; [[ -n $flow ]] || fail "Specify a flow name." ;;
      --watch) watch=1 ;;
      --no-serve) serve=0 ;;
      *) fail "Unknown option $1" ;;
    esac
    shift
  done
  if ((!ios && !android)); then ios=1 android=1; fi
  if [[ $os == Linux ]]; then ios=0; fi
  ((ios || android)) || fail "iOS requires macOS."
  case "$flow" in
    back|share) ((android)) || fail "$flow requires Android."; ios=0 ;;
    ''|launch|sign-in|upload|open-report|deep-link|sign-out) ;;
    *) fail "Unknown flow $flow" ;;
  esac
  if ((serve)); then
    if ! command -v python3 >/dev/null; then
      if lsof -nP -iTCP:4780 -sTCP:LISTEN >/dev/null; then
        fail "Port 4780 is in use. Free the port or use --no-serve."
      fi
    else
      python3 -c '
import socket
with socket.socket() as sock:
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.bind(("", 4780))
    sock.listen()
' 2>/dev/null || fail "Cannot bind results server to port 4780. Free the port or use --no-serve."
    fi
  fi
  if ((watch)) && [[ -n ${LAB_SOURCE:-} ]]; then
    watched=$(git -C "$LAB_SOURCE" ls-remote --exit-code origin "refs/heads/$ref")
  fi
  umask 077
  exec </dev/null
  phase="tool setup"
  setup
  exec 3>&1
  while :; do
    trap 'failure="Interrupted during $BASH_COMMAND"; exit 130' INT TERM HUP
    exit_code=0 run_failure='' failure=''
    phase=checkout
    checkout
    phase="lab run"
    stamp=$(date -u +%Y%m%dT%H%M%SZ)
    result="$LAB/results/$stamp"
    private="$LAB/logs/$stamp"
    mkdir -p "$private" "$result"
    work="$private/source"
    scripts="$work/apps/mobile/scripts"
    sample="$work/apps/api/fixtures/golden/sample-2025.pdf"
    echo "Building $commit. Private output goes to $private/build.log"
    set +e
    (set -e; run_lab) </dev/null >"$private/build.log" 2>&1
    status_code=$?
    set -e
    if ((status_code)); then
      exit_code=1
      verdict=FAIL
      step=''
      if [[ -f $result/run.log ]]; then
        step=$(awk '$3 == "fail" {print $1, $2; exit} $2 == "failed." {print $1; exit}' "$result/run.log")
      fi
      run_failure="${step:-Lab setup} failed. See $private/build.log"
    else
      verdict=PASS
    fi
    if [[ ! -f $result/run.log ]]; then echo "Setup $verdict" > "$result/run.log"; fi
    printf '\n=== Device lab %s ===\nCommit %s\nResults %s\nLogs %s\n' "$verdict" "$commit" "$result" "$private"
    trap 'failure=$run_failure; exit "$exit_code"' INT TERM HUP
    if ((serve)) && [[ -z ${server:-} ]]; then
      phase="results server"
      python3 -m http.server 4780 --directory "$LAB/results" &
      server=$!
      sleep 1
      kill -0 "$server" || fail "Cannot serve on port 4780."
      echo "Results at http://$(hostname):4780/ (Ctrl-C to stop)"
    fi
    if ((!watch)); then break; fi
    phase="watch"
    while :; do
      sleep 60
      if [[ -n ${LAB_SOURCE:-} ]]; then
        latest=$(git -C "$source_dir" ls-remote --exit-code origin "refs/heads/$ref") || continue
        if [[ $latest != "$watched" ]]; then watched=$latest; break; fi
        continue
      fi
      git -C "$source_dir" fetch origin "$ref" || continue
      [[ $(git -C "$source_dir" rev-parse 'FETCH_HEAD^{commit}') == "$commit" ]] || break
    done
  done
  if ((serve)); then wait "$server" || true; fi
  failure=$run_failure
  exit "$exit_code"
}

main "$@"
