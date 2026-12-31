#!/usr/bin/env bash
# sentry-cli for Bugsink: Bugsink matches source maps by debug ID and rejects
# uploads tied to a release, which Sentry's Gradle script always passes. This
# drops --release/--dist and runs the real sentry-cli. Set as `cli.executable`
# by plugins/withBugsinkSourceMaps.js.
# sentry-cli 3 ignores defaults.url in sentry.properties and falls back to
# sentry.io, sending the token there, so the URL goes in SENTRY_URL; no URL, no upload.
set -euo pipefail
url="${SENTRY_URL:-$(sed -n 's/^defaults\.url=//p' "${SENTRY_PROPERTIES:-/dev/null}")}"
[ -n "$url" ] || { echo "error: no Bugsink URL (SENTRY_URL or defaults.url in SENTRY_PROPERTIES)" >&2; exit 1; }
export SENTRY_URL="$url"
args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --release | --dist) shift 2 ;;
    *) args+=("$1"); shift ;;
  esac
done
cli="$(node -p "require.resolve('@sentry/cli/bin/sentry-cli', { paths: [require.resolve('@sentry/react-native/package.json')] })")"
exec "$cli" "${args[@]}"
