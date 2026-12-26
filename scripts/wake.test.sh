#!/usr/bin/env bash
set -euo pipefail
src=${SRC_DIR:-$(dirname "$0")/..}
lab=$(mktemp -d)
export http_proxy=http://127.0.0.1:1
export https_proxy=$http_proxy HTTPS_PROXY=$http_proxy ALL_PROXY=$http_proxy all_proxy=$http_proxy
export NO_PROXY=127.0.0.1 no_proxy=127.0.0.1 CURL_HOME=$lab
unset WEB_URL

node - "$lab" <<'JS' &
const fs = require('node:fs')
const dir = process.argv[2]
const server = require('node:http').createServer((req, res) => {
  if (!req.headers['user-agent']?.startsWith('curl/')) return res.writeHead(404).end()
  const path = req.url.split('?')[0]
  fs.appendFileSync(dir + '/hits', path + '\n')
  const [cms, api] = fs.readFileSync(dir + '/mode', 'utf8').trim().split(' ')
  const mode = path === '/storage/v1/bucket' ? 'ok' : path === '/api/content/export' ? cms : api
  if (mode === 'stall') return setTimeout(() => req.socket.destroy(), 5000)
  if (mode === 'drop') return req.socket.destroy()
  if (mode === 'refused') res.writeHead(429, {'X-ReNdEr-Routing': 'hibernate-rate-limited'})
  if (mode === 'challenge') res.writeHead(403, {'Cf-MiTiGaTeD': 'challenge'})
  if (mode === '503' || mode === '429') res.writeHead(Number(mode))
  res.end(JSON.stringify({status: mode === 'bad' ? 'down' : 'ok'}))
})
server.listen(0, '127.0.0.1', () => fs.writeFileSync(dir + '/port', String(server.address().port)))
JS
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; rm -rf "$lab"' EXIT
while [ ! -s "$lab/port" ]; do kill -0 "$pid" || exit 1; sleep 0.05; done
url=http://127.0.0.1:$(cat "$lab/port")
export GITHUB_STEP_SUMMARY=$lab/summary
export PROD_URL=$url DEV_URL=$url PROD_KEY=fake DEV_KEY=fake
export API_URL=$url SUPABASE_URL=$url SUPABASE_ANON_KEY=fake
export SMOKE_EMAIL=test@example.invalid SMOKE_PASSWORD=fake

shorten_timeout() { sed -E 's/--max-time ([0-9]+|"\$max")/--max-time 1/g'; }
shorten_timeout < "$src/scripts/smoke.sh" > "$lab/smoke.sh"
awk '/^        run: \|$/ {block=1; next}
     block && /^          / {print substr($0,11); next}
     block && NF {exit}' "$src/.github/workflows/keep-alive.yml" |
  sed -E "s|https://[a-zA-Z0-9.:-]+/|$url/|g" > "$lab/original"
shorten_timeout < "$lab/original" > "$lab/run"
if ! awk 'index(tolower($0), "https://") {exit 1}' "$lab/run"; then
  echo "Refusing to run with an HTTPS host" >&2
  exit 1
fi

die() { echo "FAIL $case_name: $*" >&2; cat "$lab/out" "$lab/summary" "$lab/hits" >&2; exit 1; }
hits() {
  count=$(grep -Fxc "$1" "$lab/hits" || true)
  [ "$count" = "$2" ] || die "$1 got $count hits, expected $2"
}
contains() { grep -Fq -- "$2" "$1" || die "missing $2"; }
check_guide() {
  case $1 in
    refused|challenge|stall)
      contains "$lab/out" "Do not send the request again"
      contains "$lab/out" "docs/DEPLOY.md" ;;
  esac
}
reset_case() {
  case_name=$1
  echo "$2 $3" > "$lab/mode"
  : > "$lab/hits"
  : > "$lab/summary"
  rc=0
}
timeouts() {
  reset_case "120-second wake timeouts" ok ok
  awk '/\\$/ {sub(/\\$/, ""); printf "%s", $0; next} {print}' "$src/scripts/smoke.sh" |
    grep -E 'curl .*--max-time 120 .*[$]API_URL/health"' > "$lab/out" || die "missing /health timeout"
  sed -n '/^render()/,/^}/p' "$lab/original" |
    grep -E 'curl .*--max-time 120([[:space:]]|$)' > "$lab/out" || die "missing render timeout"
  echo "PASS $case_name"
}
smoke() {
  reset_case "smoke $1" ok "$1"
  "$BASH" "$lab/smoke.sh" > "$lab/out" 2>&1 || rc=$?
  hits /health 1
  if [ "$1" != ok ]; then
    [ "$rc" != 0 ] || die "expected failure"
    [ "$(awk 'END {print NR}' "$lab/hits")" = 1 ] || die "extra request"
  fi
  contains "$lab/out" "$2"
  check_guide "$1"
  case $1 in
    refused|challenge|stall) contains "$lab/out" "Render free: sleep and wake" ;;
  esac
  if [ "$1" = stall ]; then contains "$lab/out" "Render logs"; fi
  echo "PASS $case_name"
}
workflow() {
  reset_case "workflow CMS=$1 API=$2" "$1" "$2"
  "$BASH" -e "$lab/run" > "$lab/out" 2>&1 || rc=$?
  hits /storage/v1/bucket 2
  hits /health/reads 1
  hits /api/content/export 1
  hits /health 0
  [ "$(awk 'END {print NR}' "$lab/hits")" = 4 ] || die "expected four requests"
  check_guide "$1"
  check_guide "$2"
  [ "$rc" = "$3" ] || die "exit $rc, expected $3"
  contains "$lab/summary" "mediwise-prod: 200"
  contains "$lab/summary" "mediwise-dev: 200"
  contains "$lab/summary" "CMS export: $4"
  contains "$lab/summary" "API reads: $5"
  if [ "$1" != ok ]; then contains "$lab/out" "::warning::CMS export: $4"; fi
  if [ "$2" != ok ]; then contains "$lab/out" "::error::API reads: $5"; fi
  echo "PASS $case_name"
}
failures=0
total=0
run_case() {
  total=$((total + 1))
  ( "$@" ) || failures=$((failures + 1))
}
run_case timeouts
run_case smoke refused "Render refused the wake (HTTP 429)"
run_case smoke challenge "Cloudflare challenge"
run_case smoke stall "timed out"
run_case smoke 503 "HTTP 503"
run_case smoke 429 "returned HTTP 429"
run_case smoke bad "status is not ok"
run_case smoke drop "no answer"
run_case smoke ok "PASS  GET /health"
run_case workflow ok ok 0 200 200
workflow_errors() {
  run_case workflow "$1" ok 0 "$2" 200
  run_case workflow ok "$1" 1 200 "$2"
}
workflow_errors refused "Render refused the wake (HTTP 429)"
workflow_errors challenge "Cloudflare challenge"
workflow_errors stall "Request timed out"
workflow_errors 503 "HTTP 503"
workflow_errors 429 "HTTP 429"
echo "$failures of $total cases failed"
if [ "$failures" -ne 0 ]; then exit 1; fi
