#!/usr/bin/env bash
# Starts livekit-server in dev mode in the background so voice has a media
# server without Docker. Dev mode fixes the key pair to devkey/secret, which is
# what env.sh exports.
# Usage: livekit-dev.sh [start|stop|status]
#
# One server is shared by every caller: `start` prints the pid file and exits
# 0 whether it launched the server or found the one a previous `start`
# launched, and `status` exits 0 exactly when `start` would. start and stop
# are serialised by a lock, because the tasks of a level run in parallel
# worktrees and share this pid file; without the lock two starts race for the
# port and both record a pid that is not the listener.
#
# The lock is a kernel flock(2) on the lock file, taken with lockf(1) on a
# descriptor this script holds open. The kernel drops it when the last
# descriptor closes, which happens however the holder ends, SIGKILL included,
# so there is no stale state for a waiter to judge and nothing to reclaim. A
# lock that is a directory plus a pid file cannot give that: the pid is written
# after the directory exists, so a waiter can see a live holder with no pid,
# and two waiters that both find a dead holder both remove the directory, the
# second one removing the lock the first has just taken. The launched server
# must not inherit the descriptor, or it would hold the lock for its lifetime.
#
# Exit codes:
#   75  port LIVEKIT_PORT is held by a process this script did not start and
#       stayed held for the whole wait (a docker livekit, another run, or an
#       unrelated server). That is an operator condition, never a failure of
#       the caller's own check: nothing here kills a process it did not start,
#       and nothing adopts a server whose keys it cannot know.
#       Also returned when the lock stays held for the whole lock wait, which
#       only a wedged holder can cause.
#    2  usage error.
#    1  the server this script launched did not come up, or the lock file
#       could not be opened; see the log.
#
# BACKSPACE_LIVEKIT_STATE_PREFIX moves the pid, log and lock files together
# (default /tmp/backspace-livekit, giving the documented
# /tmp/backspace-livekit.pid and /tmp/backspace-livekit.log). It exists so
# livekit-dev.test.sh never touches the state of a server a real caller shares.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=/dev/null
. "$here/env.sh"

state_prefix="${BACKSPACE_LIVEKIT_STATE_PREFIX:-/tmp/backspace-livekit}"
pid_file="${state_prefix}.pid"
log_file="${state_prefix}.log"
lock_file="${state_prefix}.flock"
ready_timeout="${BACKSPACE_LIVEKIT_READY_TIMEOUT:-30}"
busy_timeout="${BACKSPACE_LIVEKIT_BUSY_TIMEOUT:-60}"
# A holder does at most one busy wait and one ready wait; a waiter outlasts
# that with margin, so the only way to time out on the lock is a wedged holder.
lock_timeout="${BACKSPACE_LIVEKIT_LOCK_TIMEOUT:-$(( busy_timeout + ready_timeout + 30 ))}"

log() { printf '[livekit-dev] %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

# The pid file is trusted only while the pid it names is still a
# livekit-server. Pids recycle and /tmp survives a reboot, so a stale file
# must never turn into a kill of whatever process inherited the number.
owned_pid() {
  local pid comm
  [ -f "$pid_file" ] || return 1
  pid="$(cat "$pid_file")"
  [ -n "$pid" ] || return 1
  comm="$(ps -p "$pid" -o comm= 2>/dev/null)" || return 1
  case "$(basename "$comm")" in
    livekit-server*) printf '%s' "$pid"; return 0 ;;
    *) return 1 ;;
  esac
}

# Whoever holds the TCP listener on the port, one pid per line.
listener_pids() {
  lsof -nP -iTCP:"$LIVEKIT_PORT" -sTCP:LISTEN -t 2>/dev/null || true
}

# Bounded, because it runs inside the lock: a listener that accepts and never
# answers must not hold every other caller for good.
listening() {
  curl -fsS --max-time 3 -o /dev/null "http://127.0.0.1:${LIVEKIT_PORT}/" 2>/dev/null
}

# Running means: our recorded livekit-server is alive, it is the process on
# the port, and the port answers. Any weaker test lets a foreign server or a
# lost bind race pass as ours.
running() {
  local pid
  pid="$(owned_pid)" || return 1
  listener_pids | grep -qx "$pid" || return 1
  listening
}

# Waits for a port held by somebody else to free up. Returns 0 once nothing
# listens, 75 when the wait runs out.
wait_for_port() {
  local deadline holders
  deadline=$(( $(date -u +%s) + busy_timeout ))
  holders="$(listener_pids | tr '\n' ' ')"
  log "port ${LIVEKIT_PORT} is held by pid(s) ${holders}not started by this script; waiting up to ${busy_timeout}s for it to free"
  while [ -n "$(listener_pids)" ] || listening; do
    if [ "$(date -u +%s)" -ge "$deadline" ]; then
      log "port ${LIVEKIT_PORT} still held after ${busy_timeout}s; not killing a process this script did not start"
      return 75
    fi
    sleep 2
  done
  log "port ${LIVEKIT_PORT} freed"
}

start_locked() {
  if running; then
    log "already running, pid $(cat "$pid_file")"
    printf '%s\n' "$pid_file"
    return 0
  fi
  if [ -n "$(listener_pids)" ] || listening; then
    wait_for_port || return $?
  fi
  rm -f "$pid_file"
  # 0.0.0.0 so the Android emulator (10.0.2.2) and the phones on the LAN reach it.
  # 9>&- keeps the lock descriptor out of the server; see the header.
  livekit-server --dev --bind 0.0.0.0 > "$log_file" 2>&1 9>&- &
  local pid=$!
  printf '%s\n' "$pid" > "$pid_file"
  local deadline
  deadline=$(( $(date -u +%s) + ready_timeout ))
  until running; do
    if ! owned_pid >/dev/null; then
      log "livekit-server exited during start; see $log_file"
      rm -f "$pid_file"
      return 1
    fi
    if [ "$(date -u +%s)" -ge "$deadline" ]; then
      log "port ${LIVEKIT_PORT} did not answer from pid $pid within ${ready_timeout}s; see $log_file"
      kill "$pid" 2>/dev/null || true
      rm -f "$pid_file"
      return 1
    fi
    sleep 1
  done
  log "running, pid $pid, log $log_file"
  printf '%s\n' "$pid_file"
}

stop_locked() {
  local pid waited=0
  if pid="$(owned_pid)"; then
    kill "$pid" 2>/dev/null || true
    while kill -0 "$pid" 2>/dev/null && [ "$waited" -lt 10 ]; do
      sleep 1
      waited=$((waited + 1))
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -9 "$pid" 2>/dev/null || true
    fi
    log "stopped pid $pid"
  elif [ -f "$pid_file" ]; then
    log "pid file named $(cat "$pid_file"), which is not a livekit-server; removing the stale file, nothing killed"
  else
    log "nothing to stop"
  fi
  rm -f "$pid_file"
}

# Runs "$@" holding the lock on descriptor 9. The redirection opens the lock
# file for the block only, so the descriptor, and with it the lock, is closed
# when the block ends; lockf exits 75 (EX_TEMPFAIL) when the wait runs out.
with_lock() {
  local rc=1 opened=0
  {
    opened=1
    if lockf -s -t "$lock_timeout" 9; then
      if "$@"; then rc=0; else rc=$?; fi
    else
      rc=$?
      if [ "$rc" -eq 75 ]; then
        log "$lock_file stayed locked for ${lock_timeout}s; giving up"
      else
        log "could not lock $lock_file (lockf exit $rc)"
        rc=1
      fi
    fi
  } 9>>"$lock_file" || true
  if [ "$opened" -eq 0 ]; then
    log "could not open $lock_file"
    return 1
  fi
  return "$rc"
}

status() {
  if running; then printf 'running %s\n' "$(cat "$pid_file")"; else printf 'not running\n'; return 1; fi
}

case "${1:-start}" in
  start) with_lock start_locked ;;
  stop) with_lock stop_locked ;;
  status) status ;;
  *) printf 'usage: livekit-dev.sh [start|stop|status]\n' >&2; exit 2 ;;
esac
