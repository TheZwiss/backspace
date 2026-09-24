#!/usr/bin/env bash
# Serialises every emulator and simulator use across the agents of the run.
# Usage: with-device.sh android|ios <command> [args...]
#
# There is one Android emulator and one iOS simulator on this machine, three
# task pipelines in flight and an eight-agent runtime cap, so two agents running
# `maestro test` at once would interleave taps on the same device and produce
# failures that look like product bugs. This wraps every such command in a
# directory lock.
#
# Exit codes:
#   75  the device stayed busy for the whole wait. Callers report "device busy"
#       and never a test failure; 75 is EX_TEMPFAIL and is not produced by adb,
#       simctl, maestro or gradle.
#   78  the lock root is not a writable directory, or the lock's bookkeeping
#       cannot be written there. EX_CONFIG: a configuration error, never a
#       busy device.
#    2  usage error.
#   otherwise the wrapped command's own status.
set -uo pipefail

usage() {
  printf 'usage: with-device.sh android|ios <command> [args...]\n' >&2
  exit 2
}

[ $# -ge 2 ] || usage
device="$1"; shift
case "$device" in
  android|ios) ;;
  *) printf 'with-device.sh: unknown device "%s"\n' "$device" >&2; usage ;;
esac

lock_root="${BACKSPACE_DEVICE_LOCK_ROOT:-/tmp}"
lock="$lock_root/backspace-device-$device.lock"
guard="$lock.guard"
wait_secs="${BACKSPACE_DEVICE_WAIT_SECS:-1800}"
# Ten minutes, not twenty: a live holder refreshes every sixty seconds, so ten
# stale minutes means the holder is wedged, not merely slow.
stale_secs="${BACKSPACE_DEVICE_STALE_SECS:-600}"
poll_secs="${BACKSPACE_DEVICE_POLL_SECS:-5}"
heartbeat_secs="${BACKSPACE_DEVICE_HEARTBEAT_SECS:-60}"
# The guard is held for milliseconds. One this old belongs to a process that
# died inside it, whatever its pid says (pids get reused).
guard_stale_secs=60
owner=$$
refresher=""
released=""
# The last observation of the guard, filled by observe_guard.
seen_holder=""
seen_inode=""
seen_age=""

now() { date -u +%s; }
log() { printf '[with-device] %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

if ! [ -d "$lock_root" ] || ! [ -w "$lock_root" ]; then
  log "the lock root $lock_root is not a writable directory"
  exit 78
fi

# A stat field for the path itself (lstat, so a symlink answers for itself),
# GNU stat first and BSD stat second. Prints nothing when neither answers with
# a number, and callers then skip the rule that needed it rather than reason
# about garbage. $1 is the GNU format, $2 the BSD one.
stat_field() {
  local t
  t="$(stat -c "$1" "$3" 2>/dev/null || stat -f "$2" "$3" 2>/dev/null || printf '')"
  case "$t" in
    ''|*[!0-9]*) printf '' ;;
    *) printf '%s' "$t" ;;
  esac
}
mtime_of() { stat_field %Y %m "$1"; }
inode_of() { stat_field %i %i "$1"; }

# ── The guard ────────────────────────────────────────────────────────────────
# mkdir is atomic, but a lock directory has to be filled with its pid and
# heartbeat after it is made, and a stale lock has to be judged before it is
# removed. Both are read-then-write sequences, and two waiters interleaving
# them can end up with two holders: one reads a dead pid, another reclaims and
# re-acquires, the first then deletes the fresh lock it never re-read. So every
# change to the lock directory (taking it with its bookkeeping, reclaiming it,
# releasing it) happens inside one critical section, and the only write that
# stays outside is the refresher's heartbeat, which lands by rename.
#
# The guard is a symlink whose target is the holder's pid: symlink(2) is one
# atomic create-if-absent syscall that records who took it, with no second
# write for a reader to catch half done. -n keeps ln from following a guard
# whose target happens to name a directory, which would otherwise create the
# link inside it and report success.
#
# A guard is only ever orphaned by a process killed inside the critical
# section, which is milliseconds long. Judging that needs care: a pid read
# from the guard can die legitimately a moment later, after it dropped the
# guard and another waiter took it, and acting on that read would displace a
# live holder. So an orphan is one symlink instance (same inode) seen twice,
# a second apart, with its pid dead or its age past what a critical section
# can be, both times. Only then is it moved aside by rename, which one waiter
# wins, checked to be that same instance, and removed. A guard grabbed by
# mistake in the last gap is put back; the holder it belongs to sees a guard
# naming its own pid and treats it as its own, so the put-back cannot wedge
# it.
guard_looks_dead() {
  local holder="$1" age="$2"
  ! kill -0 "$holder" 2>/dev/null && return 0
  [ -n "$age" ] && [ "$age" -ge "$guard_stale_secs" ] && return 0
  return 1
}

observe_guard() {
  local born
  seen_holder="$(readlink "$guard" 2>/dev/null || printf '')"
  seen_inode="$(inode_of "$guard")"
  seen_age=''
  born="$(mtime_of "$guard")"
  [ -n "$born" ] && seen_age=$(( $(now) - born ))
  [ -n "$seen_holder" ] && [ -n "$seen_inode" ]
}

remove_orphaned_guard() {
  local holder inode age grave
  observe_guard || return 1
  holder="$seen_holder"; inode="$seen_inode"; age="$seen_age"
  guard_looks_dead "$holder" "$age" || return 1
  sleep 1
  observe_guard || return 1
  [ "$seen_inode" = "$inode" ] && [ "$seen_holder" = "$holder" ] || return 1
  guard_looks_dead "$holder" "$seen_age" || return 1
  grave="$guard.orphan.$owner"
  mv "$guard" "$grave" 2>/dev/null || return 1
  if [ "$(inode_of "$grave")" = "$inode" ]; then
    rm -f "$grave"
    log "removed the guard $guard orphaned by pid $holder (${seen_age:-unknown}s old)"
    return 0
  fi
  if ! mv "$grave" "$guard" 2>/dev/null; then
    rm -f "$grave"
    log "displaced a live guard while removing an orphan and could not put it back; its holder recovers by the age rule"
  fi
  return 1
}

take_guard() {
  local tries=0
  while :; do
    ln -sn "$owner" "$guard" 2>/dev/null && return 0
    [ "$(readlink "$guard" 2>/dev/null || printf '')" = "$owner" ] && return 0
    tries=$((tries + 1))
    [ "$tries" -le 20 ] || return 1
    remove_orphaned_guard && continue
    sleep 0.05
  done
}

drop_guard() {
  [ "$(readlink "$guard" 2>/dev/null || printf '')" = "$owner" ] && rm -f "$guard"
  return 0
}

# ── The lock ─────────────────────────────────────────────────────────────────
# Runs inside the guard. mkdir is the atomic claim; the bookkeeping is written
# before the guard is dropped, so no reader inside the guard ever sees a lock
# without its pid and heartbeat. Returns 0 taken, 1 held by someone else, 2
# when the root is broken.
claim() {
  if ! mkdir "$lock" 2>/dev/null; then
    [ -d "$lock" ] && return 1
    log "cannot create $lock: the lock root is not usable"
    return 2
  fi
  if printf '%s\n' "$owner" > "$lock/pid" 2>/dev/null && now > "$lock/heartbeat" 2>/dev/null; then
    return 0
  fi
  log "cannot write the bookkeeping under $lock"
  rm -rf "$lock"
  return 2
}

# A background refresher rather than a single start time, because a legitimate
# hold can be long: a cold Gradle build plus a Maestro suite runs past any fixed
# age limit, and a start-time rule would have another agent reclaim the device
# out from under it. A stale heartbeat means the holder stopped running, which
# is the only case worth reclaiming.
#
# The refresher is a plain external command whose name is its $0, so the test
# can assert none is left behind. It ticks once a second and writes the
# heartbeat every interval ticks: the one-second tick bounds how long an
# orphaned sleep can outlive it, and lets it notice within a second that the
# lock was removed, was re-owned, or that its owner is dead, so a SIGKILLed
# holder cannot keep a heartbeat alive from beyond the grave. The heartbeat is
# written to a private file and renamed into place: a waiter judging the lock
# reads either the old value or the new one, never a truncated file.
start_refresher() {
  bash -c '
    lock="$1"; owner="$2"; interval="$3"; tick=0
    while :; do
      sleep 1
      [ -d "$lock" ] || exit 0
      [ "$(cat "$lock/pid" 2>/dev/null || printf "")" = "$owner" ] || exit 0
      kill -0 "$owner" 2>/dev/null || exit 0
      tick=$((tick + 1))
      if [ "$tick" -ge "$interval" ]; then
        if date -u +%s > "$lock/heartbeat.$$" 2>/dev/null; then
          mv -f "$lock/heartbeat.$$" "$lock/heartbeat" 2>/dev/null || rm -f "$lock/heartbeat.$$"
        fi
        tick=0
      fi
    done
  ' "backspace-device-${device}-heartbeat-refresher" "$lock" "$owner" "$heartbeat_secs" &
  refresher=$!
}

# Runs inside the guard. A lock is reclaimable when its owner is gone, when it
# is missing its bookkeeping, or when its heartbeat has not moved for
# stale_secs. An agent killed mid-run leaves the first case; a machine that
# slept leaves the third. Missing bookkeeping can only mean a holder that died
# between mkdir and its writes, because a live claim finishes its writes
# before it drops the guard this runs under.
reclaim_if_stale() {
  local pid heartbeat age reason=''
  [ -d "$lock" ] || return 1
  pid="$(cat "$lock/pid" 2>/dev/null || printf '')"
  heartbeat="$(cat "$lock/heartbeat" 2>/dev/null || printf '')"

  if [ -z "$pid" ] || [ -z "$heartbeat" ]; then
    reason='the lock is missing its pid or heartbeat'
  elif ! printf '%s' "$heartbeat" | grep -Eq '^[0-9]+$'; then
    reason='the lock has an unreadable heartbeat'
  elif ! kill -0 "$pid" 2>/dev/null; then
    reason="the owner pid $pid is gone"
  else
    age=$(( $(now) - heartbeat ))
    if [ "$age" -ge "$stale_secs" ]; then
      reason="pid $pid is alive but its heartbeat is ${age}s old, past the ${stale_secs}s limit"
    fi
  fi

  [ -n "$reason" ] || return 1
  log "reclaiming $lock: $reason"
  # A reclaimed holder's refresher may drop one last heartbeat file in between
  # rm emptying the directory and removing it; a second pass clears that.
  rm -rf "$lock" 2>/dev/null || rm -rf "$lock"
  return 0
}

# One acquisition attempt under the guard: take the lock, or reclaim a stale
# one and take it. Returns 0 on success, 1 to poll again; exits 78 when the
# lock root is broken, which no amount of waiting fixes.
attempt() {
  local rc
  take_guard || return 1
  claim; rc=$?
  if [ "$rc" -eq 1 ] && reclaim_if_stale; then
    claim; rc=$?
  fi
  drop_guard
  [ "$rc" -eq 2 ] && exit 78
  return "$rc"
}

# Only the owner releases, and only inside the guard, so a waiter judging this
# lock stale at the same moment cannot have its fresh lock deleted from under
# it. If this process was itself reclaimed, the lock now belongs to somebody
# else and is left alone. The refresher dies either way, so a reclaimed holder
# cannot keep writing a heartbeat. release runs from the EXIT trap and again
# from the INT and TERM traps, so it does its work once and is a no-op after.
#
# The refresher is stopped with SIGKILL, not SIGTERM. /usr/bin/env bash is 3.2
# on macOS, and a child it has forked but not yet exec'd still carries bash's
# own SIGTERM handler, which only records the signal; the execve then discards
# the record and the refresher lives on with the parent blocked in wait. A
# wrapped command that finishes before the child has exec'd (true, a version
# check) hits that window every time. SIGKILL cannot be recorded or deferred,
# and the refresher has nothing to clean up. wait reaps it directly, so bash
# prints no job notice on the caller's stderr.
release() {
  local tries=0
  [ -z "$released" ] || return 0
  released=1
  if [ -n "$refresher" ]; then
    kill -KILL "$refresher" 2>/dev/null || true
    wait "$refresher" 2>/dev/null || true
    refresher=""
  fi
  until take_guard; do
    tries=$((tries + 1))
    if [ "$tries" -ge 5 ]; then
      log "could not take the guard to release $lock; the next waiter reclaims it by the dead-pid rule"
      return 0
    fi
  done
  if [ "$(cat "$lock/pid" 2>/dev/null || printf '')" = "$owner" ]; then
    rm -rf "$lock"
  fi
  drop_guard
}

deadline=$(( $(now) + wait_secs ))
while :; do
  attempt && break
  if [ "$(now)" -ge "$deadline" ]; then
    log "device $device busy for ${wait_secs}s; giving up"
    exit 75
  fi
  sleep "$poll_secs"
done

trap release EXIT INT TERM
start_refresher

"$@"
status=$?
exit "$status"
