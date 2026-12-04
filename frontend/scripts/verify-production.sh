#!/usr/bin/env bash
# Verify the published build, allowing bounded cache propagation after FTPS rename.
set -euo pipefail

: "${FRONTEND_URL:?Missing FRONTEND_URL}"
: "${GITHUB_SHA:?Missing GITHUB_SHA}"
dist="${1:-dist}"
verified="${2:-node_modules/.cache/ftps-deploy/verified}"
max_wait="${FRONTEND_VERIFY_MAX_WAIT_SECONDS:-300}"
retry_delay="${FRONTEND_VERIFY_RETRY_DELAY_SECONDS:-10}"
request_timeout="${FRONTEND_VERIFY_REQUEST_TIMEOUT_SECONDS:-20}"
# A failed new check must never leave a success marker from an earlier attempt.
rm -f "$verified"
for value in "$max_wait" "$request_timeout"; do
  [[ "$value" =~ ^[1-9][0-9]*$ ]] || { echo 'Verification time limits must be positive integers' >&2; exit 1; }
done
[[ "$retry_delay" =~ ^[0-9]+$ ]] || { echo 'Invalid verification retry delay' >&2; exit 1; }

entry_path=$(sed -n 's/.*<script[^>]*src="\([^"]*\.js\)".*/\1/p' "$dist/index.html" | head -n 1)
case "$entry_path" in
  /assets/*.js) ;;
  *) echo 'Unable to find the build JavaScript entry in index.html' >&2; exit 1 ;;
esac
[[ "$entry_path" != *'..'* && "$entry_path" != *'?'* && "$entry_path" != *'#'* ]] || exit 1
test -f "$dist$entry_path"
test -f "$dist/discord-preview.html"
grep -q '<div id="app"></div>' "$dist/index.html"

temporary=$(mktemp -d)
trap 'rm -rf "$temporary"' EXIT
# Python is already required by the FTPS rehearsal in this job. A monotonic
# millisecond clock avoids Bash SECONDS rounding at a wall-clock boundary.
monotonic_milliseconds() {
  python3 -c 'import time; print(time.clock_gettime_ns(time.CLOCK_MONOTONIC) // 1000000)'
}
deadline_ms=$(( $(monotonic_milliseconds) + max_wait * 1000 ))
attempt=0

fetch_file() {
  local path="$1" output="$2" agent="${3:-}" remaining_ms timeout_ms timeout
  remaining_ms=$((deadline_ms - $(monotonic_milliseconds)))
  (( remaining_ms > 0 )) || return 1
  timeout_ms=$((request_timeout * 1000))
  (( timeout_ms <= remaining_ms )) || timeout_ms="$remaining_ms"
  printf -v timeout '%d.%03d' "$((timeout_ms / 1000))" "$((timeout_ms % 1000))"
  local -a arguments=(--fail --silent --show-error --location --max-time "$timeout"
    --header 'Cache-Control: no-cache'
    --dump-header "$temporary/headers" --output "$output")
  if [[ -n "$agent" ]]; then arguments+=(--user-agent "$agent"); fi
  # A new URL for each round avoids reusing an earlier edge-cache response.
  curl "${arguments[@]}" "${FRONTEND_URL%/}${path}?deploy=${GITHUB_SHA}&verify=${nonce}"
}

verify_files() {
  fetch_file / "$temporary/index.html" || return 1
  if ! cmp "$dist/index.html" "$temporary/index.html"; then
    echo "index.html does not match this build (expected entry: $entry_path)" >&2
    return 1
  fi
  fetch_file "$entry_path" "$temporary/entry.js" || return 1
  if ! grep -Eiq '^content-type: *(application|text)/(javascript|ecmascript)' "$temporary/headers"; then
    echo 'Production entry has an invalid JavaScript content type' >&2
    return 1
  fi
  if grep -Eiq '<!doctype +html|<html' "$temporary/entry.js"; then
    echo 'Production JavaScript entry returned HTML' >&2
    return 1
  fi
  cmp "$dist$entry_path" "$temporary/entry.js" || return 1
  fetch_file / "$temporary/preview.html" Discordbot || return 1
  cmp "$dist/discord-preview.html" "$temporary/preview.html" || return 1
}

while (( $(monotonic_milliseconds) < deadline_ms )); do
  attempt=$((attempt + 1))
  nonce="${GITHUB_RUN_ID:-local}-${GITHUB_RUN_ATTEMPT:-1}-${attempt}-${RANDOM}"
  if verify_files; then
    mkdir -p "$(dirname "$verified")"
    touch "$verified"
    echo "Production HTML, JavaScript and Discord preview match the build (attempt $attempt)."
    exit 0
  fi
  remaining_ms=$((deadline_ms - $(monotonic_milliseconds)))
  (( remaining_ms > 0 )) || break
  delay_ms=$((retry_delay * 1000))
  (( delay_ms <= remaining_ms )) || delay_ms="$remaining_ms"
  printf -v delay '%d.%03d' "$((delay_ms / 1000))" "$((delay_ms % 1000))"
  echo "Production verification not ready; retrying in ${delay}s ($(((remaining_ms + 999) / 1000))s left)." >&2
  sleep "$delay"
done

echo "Production verification failed after ${max_wait}s; release state remains pending." >&2
if [[ -f "$temporary/headers" ]]; then
  grep -Ei '^(HTTP/|Date:|Last-Modified:|Age:|ETag:|Cache-Control:|Content-Type:)' "$temporary/headers" >&2 || true
fi
exit 1
