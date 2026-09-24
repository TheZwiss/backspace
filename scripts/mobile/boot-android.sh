#!/usr/bin/env bash
# Boots the pinned AVD headless and returns once Android reports a completed boot.
# Usage: boot-android.sh [start|stop|status]
# Always call it through with-device.sh android, never directly.
#
# The emulator runs on the console port devices.env pins, so its adb serial
# (ANDROID_SERIAL, emulator-<port>) is known before it boots and every adb call
# here names it. A handoff phone on USB or a developer's own emulator is never
# what this script talks to, and stop() only ever shuts down the instance on
# that port.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=/dev/null
. "$here/env.sh"
# shellcheck source=/dev/null
. "$here/devices.env"

pid_file=/tmp/backspace-emulator.pid
log_file=/tmp/backspace-emulator.log
boot_timeout="${BACKSPACE_EMULATOR_BOOT_TIMEOUT:-300}"
serial="$ANDROID_SERIAL"

log() { printf '[boot-android] %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

adb_dev() { adb -s "$serial" "$@"; }

booted() {
  [ "$(adb_dev shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]
}

# adb knows the serial in any state (offline, device, unauthorized).
attached() {
  adb devices 2>/dev/null | grep -q "^${serial}[[:space:]]"
}

# The pid file is trusted only while the pid it names is still an emulator.
# Pids recycle and /tmp survives a reboot, so a stale file must never turn
# into a kill of whatever process inherited the number. The emulator launcher
# execs qemu, so the recorded pid may show either name.
owned_pid() {
  local pid comm
  [ -f "$pid_file" ] || return 1
  pid="$(cat "$pid_file")"
  [ -n "$pid" ] || return 1
  comm="$(ps -p "$pid" -o comm= 2>/dev/null)" || return 1
  case "$(basename "$comm")" in
    emulator*|qemu-system*) printf '%s' "$pid"; return 0 ;;
    *) return 1 ;;
  esac
}

# Shuts down the instance on the pinned port and reaps the process this script
# recorded. Used by stop and by a failed start, so a boot that timed out never
# leaves a wedged emulator for the next lock holder to collide with.
teardown() {
  local pid
  if attached; then
    adb_dev emu kill >/dev/null 2>&1 || true
  fi
  if pid="$(owned_pid)"; then
    local waited=0
    while kill -0 "$pid" 2>/dev/null && [ "$waited" -lt 15 ]; do
      sleep 1
      waited=$((waited + 1))
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      sleep 2
      kill -9 "$pid" 2>/dev/null || true
    fi
  fi
  rm -f "$pid_file"
}

launch() {
  adb start-server >/dev/null 2>&1 || true
  log "starting $AVD_NAME headless on $serial"
  # -port pins the console port and with it the adb serial. -no-window keeps it
  # off the screen, swiftshader_indirect avoids the GPU that a headless session
  # does not have, -no-snapshot makes every boot identical.
  emulator -avd "$AVD_NAME" -port "$ANDROID_EMULATOR_PORT" \
    -no-window -no-audio -no-boot-anim -no-snapshot \
    -gpu swiftshader_indirect \
    -netdelay none -netspeed full \
    > "$log_file" 2>&1 &
  printf '%s\n' "$!" > "$pid_file"
  log "emulator pid $(cat "$pid_file"), log $log_file"
}

start() {
  if booted; then
    log "already booted on $serial"
    return 0
  fi
  local launched=0
  if attached; then
    # The pinned port is taken by an instance that has not finished booting:
    # a previous holder's boot that is still in progress. Waiting is right;
    # a second instance of the same AVD is refused by the emulator anyway.
    log "$serial is attached but not booted; waiting for it"
  else
    launch
    launched=1
  fi

  # NOT `adb wait-for-device`: that call has no timeout, and this runs inside
  # the device lock, where anything that blocks forever holds the lock forever.
  # Polling keeps the single deadline below in charge of both waits.
  local deadline
  deadline=$(( $(date -u +%s) + boot_timeout ))
  until booted; do
    if [ "$launched" -eq 1 ] && ! owned_pid >/dev/null; then
      log "emulator exited during start; see $log_file"
      rm -f "$pid_file"
      return 1
    fi
    if [ "$(date -u +%s)" -ge "$deadline" ]; then
      if ! attached; then
        log "$serial did not attach within ${boot_timeout}s; see $log_file"
      else
        log "sys.boot_completed did not reach 1 on $serial within ${boot_timeout}s; see $log_file"
      fi
      log "tearing down the instance on $serial so the next boot starts clean"
      teardown
      return 1
    fi
    sleep 3
  done
  # The property flips slightly before the launcher is usable; settling here is
  # cheaper than a flaky first Maestro tap.
  adb_dev shell input keyevent 82 >/dev/null 2>&1 || true
  log "booted $serial"
}

stop() {
  teardown
  log "stopped $serial"
}

status() {
  if booted; then printf 'booted %s\n' "$serial"; else printf 'not booted\n'; return 1; fi
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) printf 'usage: boot-android.sh [start|stop|status]\n' >&2; exit 2 ;;
esac
