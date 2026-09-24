#!/usr/bin/env bash
# Asserts that env.sh and devices.env give every later script what it assumes.
# Run: scripts/mobile/env.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
failures=0

fail() { printf 'FAIL %s\n' "$*" >&2; failures=$((failures + 1)); }
ok()   { printf 'ok   %s\n' "$*"; }

check() {
  local label="$1"; shift
  if "$@" >/dev/null 2>&1; then ok "$label"; else fail "$label"; fi
}

# shellcheck source=/dev/null
. "$here/env.sh"
# shellcheck source=/dev/null
. "$here/devices.env"

[ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/java" ] \
  && ok "JAVA_HOME points at a jdk" || fail "JAVA_HOME points at a jdk"

case "$("$JAVA_HOME/bin/java" -version 2>&1 | head -1)" in
  *\"21.*) ok "JAVA_HOME is Java 21" ;;
  *) fail "JAVA_HOME is Java 21 (got: $("$JAVA_HOME/bin/java" -version 2>&1 | head -1))" ;;
esac

[ -d "${ANDROID_HOME:-/nonexistent}" ] && ok "ANDROID_HOME exists" || fail "ANDROID_HOME exists"
[ "${ANDROID_SDK_ROOT:-}" = "${ANDROID_HOME:-}" ] \
  && ok "ANDROID_SDK_ROOT mirrors ANDROID_HOME" || fail "ANDROID_SDK_ROOT mirrors ANDROID_HOME"

check "adb on PATH" command -v adb
check "emulator on PATH" command -v emulator
check "avdmanager on PATH" command -v avdmanager
check "sdkmanager on PATH" command -v sdkmanager
check "maestro on PATH" command -v maestro
check "livekit-server on PATH" command -v livekit-server
check "lockf on PATH" command -v lockf
check "xcrun on PATH" command -v xcrun

# avdmanager and sdkmanager derive the SDK root from their own location, so
# the copies on PATH must be the ones inside ANDROID_HOME (cmdline-tools;latest
# installed there), or they see no platforms and cannot recreate the AVD.
case "$(command -v avdmanager)" in
  "$ANDROID_HOME"/cmdline-tools/*) ok "avdmanager is the SDK root's copy" ;;
  *) fail "avdmanager is the SDK root's copy (got: $(command -v avdmanager))" ;;
esac
case "$(command -v sdkmanager)" in
  "$ANDROID_HOME"/cmdline-tools/*) ok "sdkmanager is the SDK root's copy" ;;
  *) fail "sdkmanager is the SDK root's copy (got: $(command -v sdkmanager))" ;;
esac
android_platform="${ANDROID_SYSTEM_IMAGE#system-images;}"
android_platform="${android_platform%%;*}"
avdmanager list target 2>/dev/null | grep -q "\"$android_platform\"" \
  && ok "avdmanager sees $android_platform in the SDK root" \
  || fail "avdmanager sees $android_platform in the SDK root"
[ -d "$ANDROID_HOME/${ANDROID_SYSTEM_IMAGE//;//}" ] \
  && ok "the pinned system image is installed" || fail "the pinned system image is installed"

[ "${LIVEKIT_API_KEY:-}" = "devkey" ] && ok "LIVEKIT_API_KEY is devkey" || fail "LIVEKIT_API_KEY is devkey"
[ "${LIVEKIT_API_SECRET:-}" = "secret" ] && ok "LIVEKIT_API_SECRET is secret" || fail "LIVEKIT_API_SECRET is secret"
[ "${LIVEKIT_PORT:-}" = "7880" ] && ok "LIVEKIT_PORT is 7880" || fail "LIVEKIT_PORT is 7880"

[ "$(livekit_url_for playwright)" = "ws://127.0.0.1:7880" ] \
  && ok "livekit_url_for playwright" || fail "livekit_url_for playwright"
[ "$(livekit_url_for android)" = "ws://10.0.2.2:7880" ] \
  && ok "livekit_url_for android" || fail "livekit_url_for android"
[ "$(livekit_url_for ios)" = "ws://localhost:7880" ] \
  && ok "livekit_url_for ios" || fail "livekit_url_for ios"
case "$(livekit_url_for lan)" in
  ws://[0-9]*.[0-9]*.[0-9]*.[0-9]*:7880) ok "livekit_url_for lan" ;;
  *) fail "livekit_url_for lan (got: $(livekit_url_for lan))" ;;
esac

[ "${#BACKSPACE_DEV_JWT_SECRET}" -ge 32 ] \
  && ok "BACKSPACE_DEV_JWT_SECRET is at least 32 chars" \
  || fail "BACKSPACE_DEV_JWT_SECRET is at least 32 chars"

[ "${AVD_NAME:-}" = "backspace-pixel" ] && ok "AVD_NAME pinned" || fail "AVD_NAME pinned"
# The emulator accepts even console ports from 5554 to 5682 only.
if printf '%s' "${ANDROID_EMULATOR_PORT:-}" | grep -Eq '^[0-9]+$' \
  && [ "$ANDROID_EMULATOR_PORT" -ge 5554 ] && [ "$ANDROID_EMULATOR_PORT" -le 5682 ] \
  && [ $((ANDROID_EMULATOR_PORT % 2)) -eq 0 ]; then
  ok "ANDROID_EMULATOR_PORT is an even console port"
else
  fail "ANDROID_EMULATOR_PORT is an even console port (got: ${ANDROID_EMULATOR_PORT:-unset})"
fi
[ "${ANDROID_SERIAL:-}" = "emulator-${ANDROID_EMULATOR_PORT:-}" ] \
  && ok "ANDROID_SERIAL names the pinned console port" || fail "ANDROID_SERIAL names the pinned console port"
env | grep -q '^ANDROID_SERIAL=' && ok "ANDROID_SERIAL is exported" || fail "ANDROID_SERIAL is exported"
emulator -list-avds 2>/dev/null | grep -qx "$AVD_NAME" \
  && ok "the AVD exists" || fail "the AVD exists"
[ -n "${IOS_UDID:-}" ] && xcrun simctl list devices | grep -q "$IOS_UDID" \
  && ok "IOS_UDID exists" || fail "IOS_UDID exists"

if [ "$failures" -eq 0 ]; then
  printf '\nenv.test.sh: all checks passed\n'
  exit 0
fi
printf '\nenv.test.sh: %d check(s) failed\n' "$failures" >&2
exit 1
