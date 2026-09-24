#!/usr/bin/env bash
# Tests the device lock. Uses a private lock root and short timeouts so the
# whole file runs in well under a minute, and every assertion is scoped to that
# root, so a real device hold by another pipeline on this machine cannot turn
# the suite red.
# Run: scripts/mobile/with-device.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
sut="$here/with-device.sh"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

export BACKSPACE_DEVICE_LOCK_ROOT="$work"
export BACKSPACE_DEVICE_POLL_SECS=1

failures=0
fail() { printf 'FAIL %s\n' "$*" >&2; failures=$((failures + 1)); }
ok()   { printf 'ok   %s\n' "$*"; }
now()  { date -u +%s; }

# Reads a start/end marker file and prints the number of starts that happened
# while another holder was still inside, which is zero when the lock works.
overlaps_in() {
  local open=0 overlaps=0 ev rest
  while read -r ev rest; do
    if [ "$ev" = S ]; then
      open=$((open + 1))
      [ "$open" -gt 1 ] && overlaps=$((overlaps + 1))
    else
      open=$((open - 1))
    fi
  done < "$1"
  printf '%s' "$overlaps"
}

# ── 1. Two concurrent holders serialise ────────────────────────────────────
# Each writes its start and end marker to the same file. If the lock works, the
# second holder's start is after the first holder's end. Paths reach the
# wrapped shells as positional parameters, never spliced into the script text.
order="$work/order"
: > "$order"
BACKSPACE_DEVICE_WAIT_SECS=30 "$sut" android \
  bash -c 'printf "A-start\n" >> "$1"; sleep 2; printf "A-end\n" >> "$1"' _ "$order" &
a=$!
sleep 0.3
BACKSPACE_DEVICE_WAIT_SECS=30 "$sut" android \
  bash -c 'printf "B-start\n" >> "$1"; printf "B-end\n" >> "$1"' _ "$order" &
b=$!
wait "$a"; a_status=$?
wait "$b"; b_status=$?

[ "$a_status" -eq 0 ] && ok "first holder succeeded" || fail "first holder succeeded (status $a_status)"
[ "$b_status" -eq 0 ] && ok "second holder succeeded" || fail "second holder succeeded (status $b_status)"
if [ "$(tr '\n' ' ' < "$order")" = "A-start A-end B-start B-end " ]; then
  ok "the two holders serialised"
else
  fail "the two holders serialised (order: $(tr '\n' ' ' < "$order"))"
fi

# ── 2. A dead-pid lock is reclaimed ────────────────────────────────────────
stale="$work/backspace-device-ios.lock"
rm -rf "$stale"; mkdir -p "$stale"
# A pid that cannot be alive: start a shell, record it, wait for it to exit.
bash -c 'exit 0' & dead=$!; wait "$dead" 2>/dev/null
printf '%s\n' "$dead" > "$stale/pid"
now > "$stale/heartbeat"

reclaim_log="$work/reclaim.log"
if BACKSPACE_DEVICE_WAIT_SECS=10 "$sut" ios true 2>"$reclaim_log"; then
  ok "a dead-pid lock was reclaimed"
else
  fail "a dead-pid lock was reclaimed"
fi
grep -q 'reclaiming' "$reclaim_log" \
  && ok "the reclaim was logged" || fail "the reclaim was logged"

# ── 3. A live holder with a STALE heartbeat is reclaimed ───────────────────
# This is the case the heartbeat exists for: the pid is alive, but the process
# stopped refreshing, so it is wedged rather than working.
wedged="$work/backspace-device-ios.lock"
rm -rf "$wedged"; mkdir -p "$wedged"
sleep 60 & wedged_pid=$!
printf '%s\n' "$wedged_pid" > "$wedged/pid"
printf '%s\n' "$(( $(now) - 3600 ))" > "$wedged/heartbeat"

if BACKSPACE_DEVICE_WAIT_SECS=10 BACKSPACE_DEVICE_STALE_SECS=600 "$sut" ios true 2>/dev/null; then
  ok "a stale heartbeat is reclaimed even with a live pid"
else
  fail "a stale heartbeat is reclaimed even with a live pid"
fi
kill "$wedged_pid" 2>/dev/null; wait "$wedged_pid" 2>/dev/null

# ── 4. A live holder with a FRESH heartbeat is never reclaimed ─────────────
held="$work/backspace-device-android.lock"
rm -rf "$held"; mkdir -p "$held"
sleep 60 & holder=$!
printf '%s\n' "$holder" > "$held/pid"
now > "$held/heartbeat"

BACKSPACE_DEVICE_WAIT_SECS=2 BACKSPACE_DEVICE_STALE_SECS=600 "$sut" android true
busy_status=$?
[ "$busy_status" -eq 75 ] && ok "a fresh heartbeat is respected and the waiter exits 75" \
  || fail "a fresh heartbeat is respected and the waiter exits 75 (got $busy_status)"
[ -d "$held" ] && ok "the respected lock still exists" || fail "the respected lock still exists"
kill "$holder" 2>/dev/null; wait "$holder" 2>/dev/null
rm -rf "$held"

# ── 5. The holder actually refreshes its heartbeat ─────────────────────────
refresh_lock="$work/backspace-device-android.lock"
rm -rf "$refresh_lock"
BACKSPACE_DEVICE_WAIT_SECS=10 BACKSPACE_DEVICE_HEARTBEAT_SECS=1 "$sut" android \
  bash -c 'cat "$1/heartbeat" > "$2/hb-first"; sleep 4; cat "$1/heartbeat" > "$2/hb-last"' _ "$refresh_lock" "$work"
first="$(cat "$work/hb-first" 2>/dev/null || printf 0)"
last="$(cat "$work/hb-last" 2>/dev/null || printf 0)"
[ "$last" -gt "$first" ] && ok "the heartbeat advances while the lock is held" \
  || fail "the heartbeat advances while the lock is held ($first -> $last)"

# ── 6. The command's own exit status is passed through ─────────────────────
rm -rf "$work/backspace-device-ios.lock"
BACKSPACE_DEVICE_WAIT_SECS=5 "$sut" ios bash -c 'exit 3'
pass_status=$?
[ "$pass_status" -eq 3 ] && ok "the command status is passed through" \
  || fail "the command status is passed through (got $pass_status)"

# ── 7. The lock is released even when the command fails ────────────────────
[ ! -d "$work/backspace-device-ios.lock" ] \
  && ok "the lock is released after a failing command" \
  || fail "the lock is released after a failing command"

# ── 8. No refresher survives the run ───────────────────────────────────────
# Scoped to this suite's lock root: the refresher carries its lock path in its
# argument list, and a refresher belonging to a real device hold elsewhere on
# this machine is not a leak of ours.
sleep 1
if pgrep -f "heartbeat-refresher $work/" >/dev/null 2>&1; then
  fail "no refresher process is left behind"
else
  ok "no refresher process is left behind"
fi

# ── 9. A bad device name is a usage error, not a wait ──────────────────────
"$sut" toaster true >/dev/null 2>&1
usage_status=$?
[ "$usage_status" -eq 2 ] && ok "an unknown device is exit 2" \
  || fail "an unknown device is exit 2 (got $usage_status)"

# ── 10. A reclaimed holder neither refreshes nor removes the lock it lost ──
# Holder A takes the lock with a three-second refresher. The suite then makes
# A's heartbeat look an hour old and holder B reclaims it. From that moment A's
# refresher must stop writing (B's heartbeat stays put while A is still alive)
# and A's exit must leave B's lock in place; B's own exit removes it.
lost="$work/backspace-device-android.lock"
rm -rf "$lost"
BACKSPACE_DEVICE_WAIT_SECS=10 BACKSPACE_DEVICE_HEARTBEAT_SECS=3 "$sut" android sleep 5 2>/dev/null &
a=$!
sleep 0.5
printf '%s\n' "$(( $(now) - 3600 ))" > "$lost/heartbeat"
BACKSPACE_DEVICE_WAIT_SECS=10 BACKSPACE_DEVICE_STALE_SECS=600 BACKSPACE_DEVICE_HEARTBEAT_SECS=1000 \
  "$sut" android sleep 8 2>"$work/lost.log" &
b=$!
sleep 1.5
[ "$(cat "$lost/pid" 2>/dev/null || printf '')" = "$b" ] \
  && ok "a wedged holder is reclaimed by a second holder" \
  || fail "a wedged holder is reclaimed by a second holder (pid file: $(cat "$lost/pid" 2>/dev/null))"
hb_b="$(cat "$lost/heartbeat" 2>/dev/null || printf '')"
sleep 2.5
if kill -0 "$a" 2>/dev/null && [ "$(cat "$lost/heartbeat" 2>/dev/null || printf '')" = "$hb_b" ]; then
  ok "the reclaimed holder's refresher stops writing"
else
  fail "the reclaimed holder's refresher stops writing (a alive: $(kill -0 "$a" 2>/dev/null && echo yes || echo no), heartbeat $hb_b -> $(cat "$lost/heartbeat" 2>/dev/null))"
fi
wait "$a" 2>/dev/null
if [ -d "$lost" ] && [ "$(cat "$lost/pid" 2>/dev/null || printf '')" = "$b" ]; then
  ok "the reclaimed holder's exit leaves the new holder's lock alone"
else
  fail "the reclaimed holder's exit leaves the new holder's lock alone"
fi
wait "$b" 2>/dev/null
[ ! -d "$lost" ] && ok "the new holder releases the lock on exit" \
  || fail "the new holder releases the lock on exit"

# ── 11. Waiters that all see a dead lock still yield one holder at a time ──
# Six waiters poll a dead-pid lock with no pause between polls. Exactly one
# reclaim happens, and every wrapped command runs alone with the lock's pid
# file naming its own wrapper.
crowd="$work/backspace-device-ios.lock"
rm -rf "$crowd"; mkdir -p "$crowd"
bash -c 'exit 0' & dead=$!; wait "$dead" 2>/dev/null
printf '%s\n' "$dead" > "$crowd/pid"
now > "$crowd/heartbeat"
crowd_trace="$work/crowd"; : > "$crowd_trace"
crowd_log="$work/crowd.log"; : > "$crowd_log"
crowd_pids=()
for i in 1 2 3 4 5 6; do
  BACKSPACE_DEVICE_WAIT_SECS=30 BACKSPACE_DEVICE_POLL_SECS=0 "$sut" ios \
    bash -c 'printf "S %s %s\n" "$PPID" "$(cat "$2/pid")" >> "$1"; sleep 0.2; printf "E\n" >> "$1"' _ "$crowd_trace" "$crowd" \
    2>>"$crowd_log" &
  crowd_pids+=($!)
done
crowd_failed=0
for p in "${crowd_pids[@]}"; do wait "$p" || crowd_failed=$((crowd_failed + 1)); done
[ "$crowd_failed" -eq 0 ] && ok "every waiter of the crowd got the lock" \
  || fail "every waiter of the crowd got the lock ($crowd_failed failed)"
crowd_overlaps="$(overlaps_in "$crowd_trace")"
[ "$crowd_overlaps" -eq 0 ] && ok "concurrent reclaim never yields two holders" \
  || fail "concurrent reclaim never yields two holders ($crowd_overlaps overlaps)"
mismatched="$(awk '$1 == "S" && $2 != $3' "$crowd_trace" | wc -l | tr -d ' ')"
[ "$mismatched" -eq 0 ] && ok "every holder runs with the lock naming its own pid" \
  || fail "every holder runs with the lock naming its own pid ($mismatched mismatches)"
reclaims="$(grep -c 'reclaiming' "$crowd_log")"
[ "$reclaims" -eq 1 ] && ok "the dead lock is reclaimed exactly once" \
  || fail "the dead lock is reclaimed exactly once ($reclaims reclaims)"

# ── 12. A live, refreshing holder is never reclaimed by eager waiters ──────
# The holder refreshes every second; four waiters poll without pause for the
# whole hold, probing the bookkeeping as it is written and rewritten.
busy_trace="$work/busy"; : > "$busy_trace"
busy_log="$work/busy.log"; : > "$busy_log"
rm -rf "$work/backspace-device-ios.lock"
BACKSPACE_DEVICE_WAIT_SECS=30 BACKSPACE_DEVICE_HEARTBEAT_SECS=1 "$sut" ios \
  bash -c 'printf "S\n" >> "$1"; sleep 3; printf "E\n" >> "$1"' _ "$busy_trace" 2>>"$busy_log" &
busy_holder=$!
sleep 0.3
busy_pids=()
for i in 1 2 3 4; do
  BACKSPACE_DEVICE_WAIT_SECS=30 BACKSPACE_DEVICE_POLL_SECS=0 "$sut" ios \
    bash -c 'printf "S\n" >> "$1"; sleep 0.1; printf "E\n" >> "$1"' _ "$busy_trace" 2>>"$busy_log" &
  busy_pids+=($!)
done
wait "$busy_holder"
for p in "${busy_pids[@]}"; do wait "$p"; done
busy_reclaims="$(grep -c 'reclaiming' "$busy_log")"
[ "$busy_reclaims" -eq 0 ] && ok "a live refreshing holder is never reclaimed" \
  || fail "a live refreshing holder is never reclaimed ($busy_reclaims reclaims: $(grep 'reclaiming' "$busy_log" | head -1))"
busy_overlaps="$(overlaps_in "$busy_trace")"
[ "$busy_overlaps" -eq 0 ] && ok "eager waiters queue behind a live holder" \
  || fail "eager waiters queue behind a live holder ($busy_overlaps overlaps)"

# ── 13. A guard left by a process killed inside it is removed ─────────────
# The guard serialises lock changes and is held for milliseconds; one whose
# pid is dead was left by a kill inside that window and must not block the
# device.
guard="$work/backspace-device-ios.lock.guard"
rm -rf "$work/backspace-device-ios.lock" "$guard"
bash -c 'exit 0' & dead=$!; wait "$dead" 2>/dev/null
ln -s "$dead" "$guard"
guard_log="$work/guard.log"
if BACKSPACE_DEVICE_WAIT_SECS=10 "$sut" ios true 2>"$guard_log"; then
  ok "an orphaned guard is removed"
else
  fail "an orphaned guard is removed"
fi
grep -q 'orphaned' "$guard_log" && ok "the orphaned guard removal is logged" \
  || fail "the orphaned guard removal is logged"
[ ! -L "$guard" ] && ok "no guard is left after the run" || fail "no guard is left after the run"

# ── 14. A lock root that cannot be used is a configuration error ──────────
# Not a busy device: the waiter says so at once and exits 78.
BACKSPACE_DEVICE_LOCK_ROOT="$work/missing" BACKSPACE_DEVICE_WAIT_SECS=2 "$sut" ios true 2>/dev/null
root_status=$?
[ "$root_status" -eq 78 ] && ok "a missing lock root is exit 78" \
  || fail "a missing lock root is exit 78 (got $root_status)"

# ── 15. Still no refresher of ours after the multi-holder checks ──────────
sleep 1
if pgrep -f "heartbeat-refresher $work/" >/dev/null 2>&1; then
  fail "no refresher process is left behind after the multi-holder checks"
else
  ok "no refresher process is left behind after the multi-holder checks"
fi

if [ "$failures" -eq 0 ]; then
  printf '\nwith-device.test.sh: all checks passed\n'
  exit 0
fi
printf '\nwith-device.test.sh: %d check(s) failed\n' "$failures" >&2
exit 1
