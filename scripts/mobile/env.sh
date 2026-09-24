#!/usr/bin/env bash
# Environment shared by every script of the mobile run. SOURCE it, do not run it:
#   . scripts/mobile/env.sh
#   . scripts/mobile/devices.env
#
# Java 25 stays on PATH untouched. Only JAVA_HOME moves, because Gradle and the
# Android tooling read JAVA_HOME and the Capacitor 8.5 template compiles against
# Java 21 (sourceCompatibility VERSION_21 in the template's build.gradle).

# A JDK 21, wherever it lives. A caller-exported JAVA_HOME is kept only when the
# java it holds really reports version 21; the path is not inspected, because a
# 17.0.21 or a 25.0.21 build also has "21" in its directory name. Otherwise
# java_home is asked rather than hardcoding a path, so this works with the JDK
# that is already installed and with a later one.
backspace_java_is_21() {
  [ -n "${1:-}" ] && [ -x "$1/bin/java" ] || return 1
  case "$("$1/bin/java" -version 2>&1 | head -1)" in
    *\"21.*) return 0 ;;
    *) return 1 ;;
  esac
}
if ! backspace_java_is_21 "${JAVA_HOME:-}"; then
  JAVA_HOME="$(/usr/libexec/java_home -v 21 2>/dev/null || true)"
fi
export JAVA_HOME

# A user-owned SDK root. Every component lives here, installed by
# `sdkmanager --sdk_root="$ANDROID_HOME" ...`, including cmdline-tools;latest:
# avdmanager and sdkmanager derive the SDK root from their own location
# (-Dcom.android.sdkmanager.toolsdir in their launchers) and ignore
# ANDROID_HOME, so only the copy inside the SDK root can see the platforms and
# system images installed there, and it is the only one that can create the
# pinned AVD. The homebrew android-commandlinetools cask is the bootstrap that
# installs that copy on a fresh machine:
#   /opt/homebrew/share/android-commandlinetools/cmdline-tools/latest/bin/sdkmanager \
#     --sdk_root="$HOME/Library/Android/sdk" "cmdline-tools;latest"
# It stays on PATH behind the SDK root's copy for exactly that case.
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"

BACKSPACE_SDK_CMDLINE_TOOLS="$ANDROID_HOME/cmdline-tools/latest/bin"
BACKSPACE_BOOTSTRAP_CMDLINE_TOOLS=/opt/homebrew/share/android-commandlinetools/cmdline-tools/latest/bin
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$BACKSPACE_SDK_CMDLINE_TOOLS:$BACKSPACE_BOOTSTRAP_CMDLINE_TOOLS:$HOME/.maestro/bin:$PATH"

# LiveKit dev credentials. `livekit-server --dev` hardcodes this pair; they are
# not a secret and only ever reach a server bound to this machine.
export LIVEKIT_API_KEY=devkey
export LIVEKIT_API_SECRET=secret
export LIVEKIT_PORT=7880

# A fixed development JWT signing key for the instances this run boots. Local
# only, never deployed, and long enough for the config.ts length guard.
export BACKSPACE_DEV_JWT_SECRET=backspace-mobile-run-development-jwt-signing-key-0000

# The LAN address the phones dial during the handoffs. en0 first (Wi-Fi on this
# machine), en1 as the fallback when a dock supplies wired ethernet.
mobile_lan_ip() {
  ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || printf '127.0.0.1'
}

# The LiveKit URL differs per consumer because each reaches this machine by a
# different name. Spec section 3 T0 fixes all four.
livekit_url_for() {
  case "${1:-}" in
    playwright) printf 'ws://127.0.0.1:%s' "$LIVEKIT_PORT" ;;
    android)    printf 'ws://10.0.2.2:%s' "$LIVEKIT_PORT" ;;
    ios)        printf 'ws://localhost:%s' "$LIVEKIT_PORT" ;;
    lan)        printf 'ws://%s:%s' "$(mobile_lan_ip)" "$LIVEKIT_PORT" ;;
    *)          printf 'livekit_url_for: unknown target %s\n' "${1:-<none>}" >&2; return 2 ;;
  esac
}

# The default target is the one the Playwright fixture uses.
LIVEKIT_URL="$(livekit_url_for playwright)"
export LIVEKIT_URL
