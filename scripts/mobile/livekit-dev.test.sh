#!/usr/bin/env bash
# Exercises livekit-dev.sh against the real livekit-server on the real port:
# a killed lock holder leaves nothing a later start has to reclaim, concurrent
# starts converge on one server, the launched server does not keep the lock, a
# live holder turns a wait into exit 75, stop frees the port, and a foreign
# listener is waited on and reported with 75, never adopted and never killed.
# Run: scripts/mobile/livekit-dev.test.sh
#
# The pid, log and lock files live under a private prefix, so the test never
# reads or removes the state of a server a real caller shares. The port cannot
# be private (livekit-server --dev always binds LIVEKIT_PORT), so when a
# listener is already there the test changes nothing and exits 75, the same
# operator condition livekit-dev.sh reports.
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
script="$here/livekit-dev.sh"
failures=0

fail() { printf 'FAIL %s\n' "$*" >&2; failures=$((failures + 1)); }
ok()   { printf 'ok   %s\n' "$*"; }

# shellcheck source=/dev/null
. "$here/env.sh"

for tool in livekit-server lockf lsof curl node; do
  if ! command -v "$tool" >/dev/null 2>&1; then
    printf 'livekit-dev.test.sh: %s is not on PATH\n' "$tool" >&2
    exit 1
  fi
done

listeners() { lsof -nP -iTCP:"$LIVEKIT_PORT" -sTCP:LISTEN -t 2>/dev/null || true; }

if [ -n "$(listeners)" ]; then
  printf 'livekit-dev.test.sh: port %s is held by pid(s) %s; not touching it, rerun when it is free\n' \
    "$LIVEKIT_PORT" "$(listeners | tr '\n' ' ')" >&2
  exit 75
fi

work="$(mktemp -d /tmp/backspace-livekit-test.XXXXXX)"
export BACKSPACE_LIVEKIT_STATE_PREFIX="$work/livekit"
pid_file="$work/livekit.pid"
log_file="$work/livekit.log"
lock_file="$work/livekit.flock"
helpers=()

# shellcheck disable=SC2329 # invoked by the EXIT trap
cleanup() {
  local pid
  for pid in "${helpers[@]+"${helpers[@]}"}"; do
    kill -9 "$pid" 2>/dev/null || true
  done
  BACKSPACE_LIVEKIT_LOCK_TIMEOUT=10 "$script" stop >/dev/null 2>&1 || true
  # A broken livekit-dev.sh can leave a server it launched behind a lost pid
  # file. Every server launched under this prefix writes to this prefix's log,
  # so the processes holding that log open are exactly the ones this test
  # caused, and no other caller's server can be among them.
  for pid in $(lsof -t "$log_file" 2>/dev/null || true); do
    kill -9 "$pid" 2>/dev/null || true
  done
  rm -rf "$work"
}
trap cleanup EXIT

# Takes the lock the way livekit-dev.sh does, on a descriptor of its own
# process, then becomes a sleep so a SIGKILL ends the only holder. The wait is
# bounded and the output detached: against a broken livekit-dev.sh whose
# server keeps the lock, an unbounded lockf would outlive the test as an
# orphan and hold the caller's pipe open.
hold_lock() {
  exec 9>>"$lock_file" >/dev/null 2>&1 </dev/null
  lockf -s -t 10 9 || exit 1
  exec sleep 300
}

lock_is_free() { lockf -s -t 0 -k "$lock_file" true; }

wait_until_locked() {
  local tries=0
  while lock_is_free; do
    tries=$((tries + 1))
    [ "$tries" -lt 50 ] || return 1
    sleep 0.1
  done
}

port_frees_within() {
  local limit="$1" waited=0
  while [ -n "$(listeners)" ]; do
    [ "$waited" -lt "$limit" ] || return 1
    sleep 1
    waited=$((waited + 1))
  done
}

# 1. A holder killed while it held the lock leaves nothing behind.
( hold_lock ) &
holder=$!
helpers+=("$holder")
if wait_until_locked; then ok "a live holder keeps the lock"; else fail "a live holder keeps the lock"; fi
kill -9 "$holder" 2>/dev/null
wait "$holder" 2>/dev/null
sleep 0.2
if lock_is_free; then ok "a SIGKILLed holder releases the lock"; else fail "a SIGKILLed holder releases the lock"; fi

# 2. Concurrent starts right after that converge on one server. The lock wait
# is shortened so a lock that leaks into the server fails here in seconds
# rather than after the two-minute default.
contenders=6
for i in $(seq 1 "$contenders"); do
  ( BACKSPACE_LIVEKIT_LOCK_TIMEOUT=30 "$script" start >"$work/start-$i.out" 2>"$work/start-$i.err"; printf '%s' "$?" >"$work/start-$i.rc" ) &
done
wait
all_zero=1
for i in $(seq 1 "$contenders"); do
  [ "$(cat "$work/start-$i.rc")" = "0" ] || all_zero=0
done
if [ "$all_zero" -eq 1 ]; then ok "all $contenders concurrent starts exit 0"; else
  fail "all $contenders concurrent starts exit 0 (codes: $(cat "$work"/start-*.rc | tr '\n' ' '))"
fi
launches="$(cat "$work"/start-*.err | grep -c 'Z running, pid' || true)"
shared="$(cat "$work"/start-*.err | grep -c 'Z already running' || true)"
if [ "$launches" = "1" ] && [ "$shared" = "$((contenders - 1))" ]; then
  ok "exactly one start launched a server, the others shared it"
else
  fail "exactly one start launched a server (launched $launches, shared $shared)"
fi
all_print_pid_file=1
for i in $(seq 1 "$contenders"); do
  [ "$(cat "$work/start-$i.out")" = "$pid_file" ] || all_print_pid_file=0
done
if [ "$all_print_pid_file" -eq 1 ]; then ok "every start printed the pid file"; else fail "every start printed the pid file"; fi
listener_list="$(listeners)"
if [ -n "$listener_list" ] && [ "$(printf '%s\n' "$listener_list" | wc -l | tr -d ' ')" = "1" ] \
  && [ "$listener_list" = "$(cat "$pid_file" 2>/dev/null)" ]; then
  ok "the one listener is the recorded pid"
else
  fail "the one listener is the recorded pid (listeners: $(printf '%s' "$listener_list" | tr '\n' ' '), pid file: $(cat "$pid_file" 2>/dev/null))"
fi
if "$script" status >/dev/null 2>&1; then ok "status agrees with start"; else fail "status agrees with start"; fi

# 3. The running server does not hold the lock.
if lock_is_free; then ok "the launched server does not keep the lock"; else fail "the launched server does not keep the lock"; fi

# 4. A live holder turns a stop into exit 75 and changes nothing.
( hold_lock ) &
holder=$!
helpers+=("$holder")
wait_until_locked
BACKSPACE_LIVEKIT_LOCK_TIMEOUT=2 "$script" stop >/dev/null 2>"$work/busy.err"
rc=$?
if [ "$rc" -eq 75 ]; then ok "a held lock makes stop exit 75"; else fail "a held lock makes stop exit 75 (got $rc)"; fi
if "$script" status >/dev/null 2>&1; then ok "the server survives the refused stop"; else fail "the server survives the refused stop"; fi
kill -9 "$holder" 2>/dev/null
wait "$holder" 2>/dev/null

# 5. stop kills the server it started and frees the port.
if BACKSPACE_LIVEKIT_LOCK_TIMEOUT=10 "$script" stop >/dev/null 2>&1; then ok "stop exits 0"; else fail "stop exits 0"; fi
if port_frees_within 10; then ok "stop frees the port"; else fail "stop frees the port"; fi
if [ ! -e "$pid_file" ]; then ok "stop removes the pid file"; else fail "stop removes the pid file"; fi

# 6. A foreign listener is waited on, reported with 75, and left alive.
node -e "require('node:net').createServer().listen(Number(process.argv[1]), '127.0.0.1')" "$LIVEKIT_PORT" \
  >/dev/null 2>&1 </dev/null &
foreign=$!
helpers+=("$foreign")
tries=0
while [ -z "$(listeners)" ] && [ "$tries" -lt 50 ]; do sleep 0.1; tries=$((tries + 1)); done
BACKSPACE_LIVEKIT_BUSY_TIMEOUT=3 "$script" start >/dev/null 2>"$work/foreign.err"
rc=$?
if [ "$rc" -eq 75 ]; then ok "a foreign listener makes start exit 75"; else fail "a foreign listener makes start exit 75 (got $rc)"; fi
if kill -0 "$foreign" 2>/dev/null; then ok "the foreign listener is not killed"; else fail "the foreign listener is not killed"; fi
if [ ! -e "$pid_file" ]; then ok "no pid is recorded for a foreign listener"; else fail "no pid is recorded for a foreign listener"; fi
kill -9 "$foreign" 2>/dev/null
wait "$foreign" 2>/dev/null

if [ "$failures" -eq 0 ]; then
  printf '\nlivekit-dev.test.sh: all checks passed\n'
  exit 0
fi
printf '\nlivekit-dev.test.sh: %d check(s) failed\n' "$failures" >&2
exit 1
