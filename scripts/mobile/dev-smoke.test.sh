#!/usr/bin/env bash
# Tests dev-smoke.sh without the real dev server: every case below that gets
# past the preflight runs a stub `pnpm` placed first on PATH, which plays one
# part (both halves answering, a hang, a bind failure in the log, a stranger
# taking a port). The real `pnpm dev` is exercised by running the smoke itself,
# which the task does as its own step and the merge agent does on every merge.
# Run: scripts/mobile/dev-smoke.test.sh
#
# The cases bind the real ports 3005 and 5173, because the script under test
# does not take others, so the test refuses to start while either is in use.
# Each call of the script under test gets a short timeout, so a broken check
# fails this test in seconds rather than minutes.
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
sut="$here/dev-smoke.sh"
failures=0
fail() { printf 'FAIL %s\n' "$*" >&2; failures=$((failures + 1)); }
ok()   { printf 'ok   %s\n' "$*"; }
# check <description> <expected> <actual>
check() {
  if [ "$2" = "$3" ]; then ok "$1"; else fail "$1 (expected $2, got $3)"; fi
}

listening() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

for port in 3005 5173; do
  if listening "$port"; then
    printf 'dev-smoke.test.sh: port %s is in use; stop whatever holds it and run again\n' "$port" >&2
    exit 2
  fi
done

if [ -x "$sut" ]; then ok "dev-smoke.sh is executable"; else fail "dev-smoke.sh is executable"; fi

work="$(mktemp -d /tmp/backspace-dev-smoke-test.XXXXXX)"
stranger_pid=""
holder_pid=""
finish() {
  [ -n "$stranger_pid" ] && kill "$stranger_pid" 2>/dev/null
  [ -n "$holder_pid" ] && kill "$holder_pid" 2>/dev/null
  if [ -f "$work/stub.pid" ]; then kill "$(cat "$work/stub.pid")" 2>/dev/null; fi
  if [ -f "$work/stranger.pid" ]; then kill "$(cat "$work/stranger.pid")" 2>/dev/null; fi
  rm -rf "$work"
}
trap finish EXIT

# The stub `pnpm`. It records its pid and the database path it was handed, then
# does what STUB_MODE says. Its children stay in its process group, like the
# real pnpm's, except the stranger, which leaves it on purpose.
mkdir -p "$work/bin"
cat > "$work/bin/pnpm" <<'STUB'
#!/usr/bin/env bash
printf '%s\n' "$$" > "$STUB_DIR/stub.pid"
printf '%s\n' "$DB_PATH" >> "$STUB_DIR/db-paths"
case "$STUB_MODE" in
  serve)
    python3 "$STUB_DIR/serve.py" &
    wait
    ;;
  hang)
    exec sleep 300
    ;;
  eaddrinuse)
    printf 'packages/server dev: Error: listen EADDRINUSE: address already in use 0.0.0.0:3005\n'
    exec sleep 300
    ;;
  vite-moved)
    printf 'packages/web dev: Port 5173 is in use, trying another one...\n'
    exec sleep 300
    ;;
  stranger)
    python3 "$STUB_DIR/stranger.py" &
    exec sleep 300
    ;;
esac
STUB
chmod +x "$work/bin/pnpm"

# Both halves: /api/health on 3005 over IPv4 like the server, index.html on
# 5173 over the IPv6 loopback like Vite on macOS.
cat > "$work/serve.py" <<'PY'
import http.server, socket, threading

class Health(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        body = b'{"status":"ok"}' if self.path == "/api/health" else b"<!doctype html><title>stub</title>"
        self.send_response(200)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
    def log_message(self, *args):
        pass

class V6(http.server.ThreadingHTTPServer):
    address_family = socket.AF_INET6

api = http.server.ThreadingHTTPServer(("0.0.0.0", 3005), Health)
web = V6(("::1", 5173), Health)
threading.Thread(target=api.serve_forever, daemon=True).start()
web.serve_forever()
PY

# A listener that leaves the stub's process group before it binds 3005, which
# is what another dev server taking the port after the preflight looks like.
cat > "$work/stranger.py" <<'PY'
import os, socket, sys, time
os.setsid()
with open(os.path.join(os.environ["STUB_DIR"], "stranger.pid"), "w") as f:
    f.write(str(os.getpid()))
s = socket.socket()
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(("0.0.0.0", 3005))
s.listen(1)
time.sleep(60)
PY

# Runs the script under test with the stub first on PATH, its own lock and log,
# and a short timeout. Extra environment comes in as arguments to env.
run_sut() {
  env PATH="$work/bin:$PATH" STUB_DIR="$work" \
    BACKSPACE_DEV_SMOKE_LOCK="$work/lock" BACKSPACE_DEV_SMOKE_LOG="$work/dev.log" \
    BACKSPACE_DEV_SMOKE_TIMEOUT=20 "$@" "$sut" >"$work/sut.out" 2>&1
}

stub_gone() {
  local pid
  pid="$(cat "$work/stub.pid" 2>/dev/null)" || return 0
  ! kill -0 "$pid" 2>/dev/null
}

ports_free() { ! listening 3005 && ! listening 5173; }

wait_for_file() {
  local _
  for _ in $(seq 1 100); do
    [ -s "$1" ] && return 0
    sleep 0.1
  done
  return 1
}

# Starts a python listener on $1 ($2 is the address family) and waits for it.
squat() {
  python3 -c '
import socket, sys, time
family = socket.AF_INET6 if sys.argv[2] == "6" else socket.AF_INET
host = "::1" if sys.argv[2] == "6" else "127.0.0.1"
s = socket.socket(family)
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind((host, int(sys.argv[1])))
s.listen(1)
sys.stdout.write("ready\n"); sys.stdout.flush()
time.sleep(30)
' "$1" "$2" > "$work/squat.ready" &
  stranger_pid=$!
  wait_for_file "$work/squat.ready"
}

unsquat() {
  kill "$stranger_pid" 2>/dev/null; wait "$stranger_pid" 2>/dev/null
  stranger_pid=""
  rm -f "$work/squat.ready"
}

# Also takes down a stub the previous case left running, which only happens
# when the script under test failed to clean up; the failure is already counted.
reset_stub() {
  if [ -f "$work/stub.pid" ]; then kill "$(cat "$work/stub.pid")" 2>/dev/null; fi
  if [ -f "$work/stranger.pid" ]; then kill "$(cat "$work/stranger.pid")" 2>/dev/null; fi
  rm -f "$work/stub.pid" "$work/stranger.pid" "$work/dev.log"
}

# A listener on the server port must be reported as a busy port, not as a
# failing server: the two have very different fixes and the merge agent reads
# the exit code.
squat 3005 4
run_sut STUB_MODE=hang
status=$?
unsquat
check "an occupied port 3005 exits 2" 2 "$status"
check "an occupied port never starts pnpm dev" absent "$([ -f "$work/stub.pid" ] && echo present || echo absent)"

# A leftover Vite dev server is the common case, and Vite listens on
# `localhost`, which on macOS is the IPv6 loopback only. The preflight has to
# see a listener on either family.
squat 5173 6
run_sut STUB_MODE=hang
status=$?
unsquat
check "an occupied IPv6 loopback port 5173 exits 2" 2 "$status"

# Both halves answer: exit 0, and by the time the script returns the whole
# group is gone and both ports are free, so an immediate retry does not trip
# over them.
reset_stub
rm -f "$work/db-paths"
run_sut STUB_MODE=serve
status=$?
check "both halves answering exits 0" 0 "$status"
check "the process group is gone on return" yes "$(stub_gone && echo yes || echo no)"
check "both ports are free on return" yes "$(ports_free && echo yes || echo no)"

# Every run gets its own database under /tmp, removed on exit, so no run
# inherits another's migration history.
reset_stub
run_sut STUB_MODE=serve
status=$?
check "a second run exits 0" 0 "$status"
first_db="$(sed -n 1p "$work/db-paths")"
second_db="$(sed -n 2p "$work/db-paths")"
case "$first_db" in
  /tmp/backspace-dev-smoke.*/dev.db) ok "the database lives in a per-run directory under /tmp" ;;
  *) fail "the database lives in a per-run directory under /tmp (got '$first_db')" ;;
esac
if [ -n "$first_db" ] && [ "$first_db" != "$second_db" ]; then
  ok "two runs get two databases"
else
  fail "two runs get two databases (got '$first_db' and '$second_db')"
fi
check "the per-run directory is removed on exit" gone \
  "$([ -e "$(dirname "$first_db")" ] || [ -e "$(dirname "$second_db")" ] && echo left || echo gone)"

# A stranger that binds a port after the preflight is the same operator
# condition as one that was there before, and must not end in a timeout.
reset_stub
started=$(date +%s)
run_sut STUB_MODE=stranger
status=$?
elapsed=$(( $(date +%s) - started ))
if [ -f "$work/stranger.pid" ]; then kill "$(cat "$work/stranger.pid")" 2>/dev/null; fi
check "a port taken after the preflight exits 2" 2 "$status"
check "a port taken after the preflight is caught before the timeout" yes "$([ "$elapsed" -lt 15 ] && echo yes || echo no)"
check "the process group is gone after a late stranger" yes "$(stub_gone && echo yes || echo no)"

# Our own server failing to bind, and our Vite moving to another port, are what
# a stranger leaves behind when it is already gone again by the next poll.
reset_stub
run_sut STUB_MODE=eaddrinuse
check "EADDRINUSE in the dev log exits 2" 2 "$?"
reset_stub
run_sut STUB_MODE=vite-moved
check "Vite moving off 5173 exits 2" 2 "$?"

# SIGTERM to the script exits 143 after the cleanup.
reset_stub
env PATH="$work/bin:$PATH" STUB_DIR="$work" STUB_MODE=hang \
  BACKSPACE_DEV_SMOKE_LOCK="$work/lock" BACKSPACE_DEV_SMOKE_LOG="$work/dev.log" \
  BACKSPACE_DEV_SMOKE_TIMEOUT=20 "$sut" >"$work/sut.out" 2>&1 &
sut_pid=$!
wait_for_file "$work/stub.pid"
sleep 0.5
kill -TERM "$sut_pid"
wait "$sut_pid"
check "SIGTERM exits 143" 143 "$?"
check "the process group is gone after SIGTERM" yes "$(stub_gone && echo yes || echo no)"

# Ctrl-C from a terminal: the terminal sends SIGINT to its foreground process
# group, not to the script's pid, so this runs the script on a pseudo-terminal
# and types ^C into it.
reset_stub
tty_status="$(env PATH="$work/bin:$PATH" STUB_DIR="$work" STUB_MODE=hang \
  BACKSPACE_DEV_SMOKE_LOCK="$work/lock" BACKSPACE_DEV_SMOKE_LOG="$work/dev.log" \
  BACKSPACE_DEV_SMOKE_TIMEOUT=20 python3 -c '
import os, pty, select, sys, time
sut, pid_file = sys.argv[1], sys.argv[2]

def drain(fd, seconds):
    end = time.time() + seconds
    while time.time() < end:
        ready, _, _ = select.select([fd], [], [], 0.1)
        if ready:
            try:
                os.read(fd, 4096)
            except OSError:
                return

pid, fd = pty.fork()
if pid == 0:
    os.execv(sut, [sut])
end = time.time() + 10
while time.time() < end and not os.path.exists(pid_file):
    drain(fd, 0.1)
drain(fd, 0.5)
os.write(fd, b"\x03")
end = time.time() + 20
while time.time() < end:
    done, status = os.waitpid(pid, os.WNOHANG)
    if done:
        print(os.waitstatus_to_exitcode(status))
        sys.exit(0)
    drain(fd, 0.1)
os.kill(pid, 9)
os.waitpid(pid, 0)
print("still running 20s after ^C")
' "$sut" "$work/stub.pid")"
check "Ctrl-C on a terminal exits 130" 130 "$tty_status"
check "the process group is gone after Ctrl-C" yes "$(stub_gone && echo yes || echo no)"

# Two runs queue on the lock. One that cannot get it within its wait exits 2
# without starting anything; one that can runs once the holder lets go.
python3 -c '
import fcntl, sys, time
f = open(sys.argv[1], "a")
fcntl.flock(f, fcntl.LOCK_EX)
open(sys.argv[2], "w").write("held\n")
time.sleep(float(sys.argv[3]))
' "$work/lock" "$work/held" 30 &
holder_pid=$!
wait_for_file "$work/held"
reset_stub
run_sut STUB_MODE=serve BACKSPACE_DEV_SMOKE_LOCK_TIMEOUT=1
status=$?
kill "$holder_pid" 2>/dev/null; wait "$holder_pid" 2>/dev/null
holder_pid=""
rm -f "$work/held"
check "a lock held for the whole wait exits 2" 2 "$status"
check "a lock held for the whole wait never starts pnpm dev" absent "$([ -f "$work/stub.pid" ] && echo present || echo absent)"

# A SIGTERM while waiting for the lock is answered at once, not when the wait
# ends, and leaves no waiter behind to take the lock later.
python3 -c '
import fcntl, sys, time
f = open(sys.argv[1], "a")
fcntl.flock(f, fcntl.LOCK_EX)
open(sys.argv[2], "w").write("held\n")
time.sleep(float(sys.argv[3]))
' "$work/lock" "$work/held" 30 &
holder_pid=$!
wait_for_file "$work/held"
reset_stub
env PATH="$work/bin:$PATH" STUB_DIR="$work" STUB_MODE=hang \
  BACKSPACE_DEV_SMOKE_LOCK="$work/lock" BACKSPACE_DEV_SMOKE_LOG="$work/dev.log" \
  BACKSPACE_DEV_SMOKE_TIMEOUT=20 BACKSPACE_DEV_SMOKE_LOCK_TIMEOUT=60 "$sut" >"$work/sut.out" 2>&1 &
sut_pid=$!
sleep 1
started=$(date +%s)
kill -TERM "$sut_pid"
wait "$sut_pid"
status=$?
elapsed=$(( $(date +%s) - started ))
kill "$holder_pid" 2>/dev/null; wait "$holder_pid" 2>/dev/null
holder_pid=""
rm -f "$work/held"
check "SIGTERM while waiting for the lock exits 143" 143 "$status"
check "SIGTERM while waiting for the lock is answered within 3s" yes "$([ "$elapsed" -le 3 ] && echo yes || echo no)"
check "no lockf waiter outlives the script" none \
  "$(pgrep -f "lockf -s -t 60 9" >/dev/null && echo left || echo none)"

python3 -c '
import fcntl, sys, time
f = open(sys.argv[1], "a")
fcntl.flock(f, fcntl.LOCK_EX)
open(sys.argv[2], "w").write("held\n")
time.sleep(float(sys.argv[3]))
' "$work/lock" "$work/held" 3 &
holder_pid=$!
wait_for_file "$work/held"
reset_stub
run_sut STUB_MODE=serve BACKSPACE_DEV_SMOKE_LOCK_TIMEOUT=20
status=$?
wait "$holder_pid" 2>/dev/null
holder_pid=""
check "a run waits for the lock and then succeeds" 0 "$status"

if [ "$failures" -eq 0 ]; then
  printf '\ndev-smoke.test.sh: all checks passed\n'
  exit 0
fi
printf '\ndev-smoke.test.sh: %d check(s) failed\n' "$failures" >&2
exit 1
