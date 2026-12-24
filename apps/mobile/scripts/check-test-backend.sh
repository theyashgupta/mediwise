#!/bin/sh

web=$1
[ -d "$web" ] || exit 0

headers="$(dirname "$0")/../../web/public/_headers"
hosts=$(awk -v RS=';' '
  {
    for (i = 1; i <= NF && $i != "connect-src"; i++) {}
    for (i++; i <= NF; i++) {
      if (!sub(/^https:\/\//, "", $i)) continue
      sub(/[\/:].*/, "", $i)
      if ($i !~ /(^|\.)cashfree\.com$/) print $i
    }
  }
' 2>/dev/null < "$headers")

if [ -z "$hosts" ]; then
  echo "error: Cannot read production hosts from connect-src in $headers." >&2
  exit 1
fi

set -f
for host in $hosts; do
  matches=$(find "$web" -type f \( -name '*.js' -o -name '*.html' \) -exec grep -Fil -e "$host" {} +)
  if [ -n "$matches" ]; then
    echo "error: Found production host $host. Please sync again with the dev values." >&2
    exit 1
  fi
done
exit 0
