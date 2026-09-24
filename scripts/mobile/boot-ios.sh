#!/usr/bin/env bash
# Boots the pinned iOS simulator and returns once SpringBoard is running.
# Usage: boot-ios.sh [start|stop|status]
# Always call it through with-device.sh ios, never directly.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=/dev/null
. "$here/env.sh"
# shellcheck source=/dev/null
. "$here/devices.env"

boot_timeout="${BACKSPACE_SIMULATOR_BOOT_TIMEOUT:-180}"

log() { printf '[boot-ios] %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

# An Xcode upgrade rebuilds the device set and retires UDIDs, so fall back to
# the device name under the pinned runtime rather than failing on a stale pin.
# The runtime matters: simctl lists every runtime that has an "iPhone 16", and
# the first one in its text output is whichever it happens to print first.
resolve_udid() {
  if xcrun simctl list devices available | grep -q "$IOS_UDID"; then
    printf '%s' "$IOS_UDID"
    return 0
  fi
  local resolved
  resolved="$(xcrun simctl list -j devices available | node -e '
    const [runtime, name] = process.argv.slice(1);
    const listing = JSON.parse(require("fs").readFileSync(0, "utf8"));
    const devices = listing.devices[runtime] ?? [];
    const hit = devices.find((d) => d.name === name && d.isAvailable !== false);
    if (hit) process.stdout.write(hit.udid);
  ' "$IOS_RUNTIME" "$IOS_DEVICE_NAME")"
  if [ -z "$resolved" ]; then
    log "neither $IOS_UDID nor a device named $IOS_DEVICE_NAME under $IOS_RUNTIME is available"
    return 1
  fi
  log "pinned UDID is gone; resolved $IOS_DEVICE_NAME under $IOS_RUNTIME to $resolved. Update devices.env."
  printf '%s' "$resolved"
}

device_state() {
  xcrun simctl list devices 2>/dev/null | grep -F "($1)" | sed -E 's/.*\(([A-Za-z ]+)\)[[:space:]]*$/\1/'
}

# `launchctl list` inside the device names SpringBoard with its pid once it is
# running (a `-` in the pid column means registered but not started). NOT
# `launchctl print system`: that is a short domain summary that never lists
# SpringBoard, so a check on it is false on a fully booted device. The output
# is captured whole rather than piped into grep -q so no writer can see EPIPE
# under pipefail. SpringBoard gets its pid about a second into the boot, long
# before the system app is usable, so this alone is not "booted"; see
# boot_finished_within.
springboard_up() {
  local jobs
  jobs="$(xcrun simctl spawn "$1" launchctl list 2>/dev/null)" || return 1
  printf '%s\n' "$jobs" | grep -Eq '^[0-9]+[[:space:]]+[-0-9]+[[:space:]]+com\.apple\.SpringBoard$'
}

# `simctl bootstatus` is CoreSimulator's own "boot finished" signal: it waits
# through data migration and "Waiting on System App" and exits 0 when the boot
# is terminal, or at once on a device that is already fully booted. It has no
# timeout of its own, and on a shut-down device it waits for a boot that may
# never come, so it runs in the background under a deadline and is killed when
# the deadline passes. Nothing inside the device lock may block without one.
boot_finished_within() {
  local udid="$1" secs="$2" pid end
  xcrun simctl bootstatus "$udid" >/dev/null 2>&1 &
  pid=$!
  end=$(( $(date -u +%s) + secs ))
  while kill -0 "$pid" 2>/dev/null; do
    if [ "$(date -u +%s)" -ge "$end" ]; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
      return 1
    fi
    sleep 1
  done
  wait "$pid"
}

# A device that is not even in the Booted state is answered without waiting
# on bootstatus, which would otherwise sit out its whole bound.
booted() {
  [ "$(device_state "$1")" = "Booted" ] || return 1
  boot_finished_within "$1" "${2:-5}" && springboard_up "$1"
}

start() {
  local udid
  udid="$(resolve_udid)"
  if booted "$udid"; then
    log "already booted $udid"
    return 0
  fi
  local deadline
  deadline=$(( $(date -u +%s) + boot_timeout ))
  # simctl boot returns at once; code 149 with "current state: Booted" is the
  # one failure that is fine (a boot already in flight). Anything else is a
  # real failure and is said so, not swallowed.
  local boot_out
  if ! boot_out="$(xcrun simctl boot "$udid" 2>&1)"; then
    case "$boot_out" in
      *"current state: Booted"*) ;;
      *)
        log "simctl boot $udid failed: $boot_out"
        return 1
        ;;
    esac
  fi
  local remaining
  remaining=$(( deadline - $(date -u +%s) ))
  [ "$remaining" -gt 0 ] || remaining=1
  if ! boot_finished_within "$udid" "$remaining"; then
    log "boot of $udid did not finish within ${boot_timeout}s (device state: $(device_state "$udid"))"
    log "shutting $udid down so the next boot starts clean"
    xcrun simctl shutdown "$udid" >/dev/null 2>&1 || true
    return 1
  fi
  until springboard_up "$udid"; do
    if [ "$(date -u +%s)" -ge "$deadline" ]; then
      log "SpringBoard did not come up on $udid within ${boot_timeout}s (device state: $(device_state "$udid"))"
      log "shutting $udid down so the next boot starts clean"
      xcrun simctl shutdown "$udid" >/dev/null 2>&1 || true
      return 1
    fi
    sleep 2
  done
  log "booted $udid"
}

stop() {
  local udid
  udid="$(resolve_udid)" || return 0
  xcrun simctl shutdown "$udid" >/dev/null 2>&1 || true
  log "shut down $udid"
}

status() {
  local udid
  udid="$(resolve_udid)"
  if booted "$udid"; then printf 'booted %s\n' "$udid"; else printf 'not booted\n'; return 1; fi
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) printf 'usage: boot-ios.sh [start|stop|status]\n' >&2; exit 2 ;;
esac
