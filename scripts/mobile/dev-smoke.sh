#!/usr/bin/env bash
# Proves that `pnpm dev` still brings up both halves of the app. This is gate 4
# of the run: the merge agent calls it after every squash, so a merge that
# breaks the dev server is caught at the merge and not the next morning.
#
# It starts `pnpm dev`, waits for the server's /api/health on 3005 and for the
# Vite dev server's index.html on 5173, then shuts everything down.
#
# It BINDS 3005 and 5173, because that is what `pnpm dev` is configured to use
# and the point of the check is that the real command works. The ports are not
# configurable here: packages/server/package.json pins the server to 3005 and
# packages/web/vite.config.ts pins Vite to 5173, so a different number in this
# script would only move the probes, not the servers.
#
# Two runs of this script queue on a kernel lock instead of racing for the
# ports. A port held by anything else is an operator condition, not a
# regression, so it exits 2 rather than 1, and the merge agent logs the line to
# RUN.md and retries rather than failing the merge. That covers a listener that
# was there before the start, one that appears while `pnpm dev` is starting,
# and our own server or Vite reporting that a port was taken.
#
# Every run gets a fresh database and uploads directory in its own temporary
# directory, removed on exit. The server applies migrations on start, and
# Drizzle skips any migration not newer than the last one it recorded, so a
# database carried over from an earlier run, possibly of another branch, could
# fail or skip a migration that is correct on this one.
#
# Exit codes:
#   0    both halves came up
#   1    one of them did not, or the process died
#   2    a required port was held by another process, before the start or
#        while `pnpm dev` was starting, or another run of this script held
#        the lock for the whole wait
#   130  interrupted by SIGINT (Ctrl-C), after the same cleanup
#   143  terminated by SIGTERM, after the same cleanup
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
# Guarded: this script has to keep working in a task worktree where env.sh has
# not been merged yet, and `set -u` would otherwise abort on the first unbound
# variable it would have set.
# shellcheck source=/dev/null
[ -f "$here/env.sh" ] && . "$here/env.sh"

readonly server_port=3005
readonly web_port=5173
timeout_secs="${BACKSPACE_DEV_SMOKE_TIMEOUT:-180}"
log_file="${BACKSPACE_DEV_SMOKE_LOG:-/tmp/backspace-dev-smoke.log}"
lock_file="${BACKSPACE_DEV_SMOKE_LOCK:-/tmp/backspace-dev-smoke.flock}"
# A holder runs for at most the timeout plus about fifteen seconds of cleanup,
# so a waiter outlasts one full run with margin.
lock_timeout="${BACKSPACE_DEV_SMOKE_LOCK_TIMEOUT:-$(( timeout_secs + 60 ))}"

log() { printf '[dev-smoke] %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

for value in "$timeout_secs" "$lock_timeout"; do
  case "$value" in
    ''|*[!0-9]*) log "timeouts must be whole seconds, got '$value'"; exit 1 ;;
  esac
done

dev_pid=""
dev_pgid=""
run_dir=""
lock_pid=""

group_alive() {
  [ -n "$dev_pgid" ] && kill -0 -"$dev_pgid" 2>/dev/null
}

# Polls in fifths of a second until the process group is gone or $1 polls have
# passed, then reaps pnpm. bash reports a job killed by a signal
# ("... Terminated: 15 pnpm dev ...") when it reaps it; the redirection on the
# function body sends that report to /dev/null instead of into the caller's log.
await_group_exit() {
  local tries=0
  while group_alive && [ "$tries" -lt "$1" ]; do
    sleep 0.2
    tries=$((tries + 1))
  done
  if ! group_alive; then
    wait "$dev_pid" || true
  fi
} 2>/dev/null

cleanup() {
  # A second Ctrl-C or TERM must not cut the cleanup short and leave the dev
  # servers running; the escalation below bounds it at about fifteen seconds.
  trap '' INT TERM
  if [ -n "$lock_pid" ]; then
    # Interrupted while waiting for the lock: the waiter must not take it later.
    kill -TERM "$lock_pid" 2>/dev/null || true
    wait "$lock_pid" 2>/dev/null || true
  fi
  if [ -n "$dev_pgid" ]; then
    # Negative pid: the whole process group, so tsx and vite go too.
    kill -TERM -"$dev_pgid" 2>/dev/null || kill -TERM "$dev_pid" 2>/dev/null || true
    # Wait for the group to be gone rather than for a fixed second, so the
    # ports are free when this script returns and the merge agent's immediate
    # retry does not read a dying dev server as a busy port.
    await_group_exit 50
    if group_alive; then
      log "process group $dev_pgid ignored SIGTERM for 10s; sending SIGKILL"
      kill -KILL -"$dev_pgid" 2>/dev/null || true
      await_group_exit 25
    fi
  fi
  # Only after the group is gone: the server holds the database open.
  if [ -n "$run_dir" ]; then
    rm -rf "$run_dir"
  fi
}
# The EXIT trap is the only one that cleans up. INT and TERM only turn the
# signal into an exit, so the loop below does not resume and the group is not
# taken down twice.
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# The lock is a kernel flock(2) taken with lockf(1) on descriptor 9, which this
# shell holds open until it exits, so it is released however the run ends,
# SIGKILL included, and there is no stale state to judge. `pnpm dev` is started
# with the descriptor closed so a dev server that outlives us cannot hold it.
if ! command -v lockf >/dev/null 2>&1; then
  log "lockf(1) is not available; this script needs it to serialise runs"
  exit 1
fi
if ! exec 9>>"$lock_file"; then
  log "cannot open the lock file $lock_file"
  exit 1
fi
# lockf runs in the background and is waited for, because bash runs a trap only
# once the foreground command returns: a SIGTERM during a foreground wait for
# the lock would otherwise sit unanswered for the whole lock timeout. The lock
# belongs to the open file description, which lockf shares with this shell's
# descriptor 9, so it stays held after lockf exits.
lockf -s -t "$lock_timeout" 9 &
lock_pid=$!
wait "$lock_pid"
lock_status=$?
lock_pid=""
if [ "$lock_status" -eq 75 ]; then
  log "another dev-smoke run held $lock_file for the whole ${lock_timeout}s wait; it is the one using ports $server_port and $web_port."
  exit 2
elif [ "$lock_status" -ne 0 ]; then
  log "could not lock $lock_file (lockf exit $lock_status)"
  exit 1
fi

port_in_use() {
  # -sTCP:LISTEN so an outbound connection to the port does not read as a server.
  lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
}

for port in "$server_port" "$web_port"; do
  if port_in_use "$port"; then
    log "port $port is already in use; refusing to start. Stop whatever holds it and run again."
    exit 2
  fi
done

cd "$root" || { log "cannot enter the repository root $root"; exit 1; }

run_dir="$(mktemp -d /tmp/backspace-dev-smoke.XXXXXX)" || {
  log "cannot create a temporary directory under /tmp"
  exit 1
}

# `pnpm dev` runs the server with tsx, which needs a JWT secret and a database.
# There is no .env in this worktree by design, so the values come from here and
# the smoke never writes into the real data directory.
export JWT_SECRET="${BACKSPACE_DEV_JWT_SECRET:-backspace-dev-smoke-fallback-jwt-signing-key-0000}"
export DOMAIN="${DOMAIN:-dev.test.local}"
export DB_PATH="${BACKSPACE_DEV_SMOKE_DB:-$run_dir/dev.db}"
export UPLOAD_DIR="${BACKSPACE_DEV_SMOKE_UPLOADS:-$run_dir/uploads}"
export BACKUP_DISABLED=true
export DISABLE_FEDERATION_WORKERS=1
mkdir -p "$(dirname "$DB_PATH")" "$UPLOAD_DIR"

log "starting pnpm dev, log $log_file"
# Job control is on for this one command only. It puts the background job in
# its own process group, which is the only way to take down pnpm and both of
# the children it spawns in parallel (macOS has no setsid). Left on, it would
# also give every later foreground command, each curl and sleep, a process
# group of its own, and a Ctrl-C from a terminal would kill only that command
# and never reach this shell's INT trap. stdin is /dev/null because with job
# control bash no longer does that for a background job, and a dev server
# reading a terminal from the background would be stopped by SIGTTIN.
set -m
pnpm dev < /dev/null > "$log_file" 2>&1 9>&- &
dev_pid=$!
set +m
dev_pgid=$dev_pid

# True when a listener on port $1 belongs to our process group.
port_owned_by_us() {
  local pid pgid
  for pid in $(lsof -nP -t -iTCP:"$1" -sTCP:LISTEN 2>/dev/null); do
    pgid="$(ps -o pgid= -p "$pid" 2>/dev/null | tr -d ' ')"
    [ "$pgid" = "$dev_pgid" ] && return 0
  done
  return 1
}

# The preflight cannot close the window between its check and the bind. A
# process that takes a port in that window makes our server fail to bind inside
# `tsx watch`, which stays alive, and makes our Vite, which is not strictPort,
# move to the next port. Neither would ever answer, and the run would end in a
# timeout that reads as a regression. So every poll looks for all three signs:
# a listener outside our group on a required port, and the two log lines.
port_taken_by_other() {
  local port
  for port in "$server_port" "$web_port"; do
    if port_in_use "$port" && ! port_owned_by_us "$port"; then
      log "port $port is held by a process outside this run; it was taken after the preflight."
      return 0
    fi
  done
  if grep -q 'EADDRINUSE' "$log_file" 2>/dev/null; then
    log "a dev process could not bind its port (EADDRINUSE); another process took it after the preflight. See $log_file"
    return 0
  fi
  if grep -q "Port ${web_port} is in use" "$log_file" 2>/dev/null; then
    log "Vite found port $web_port in use and moved to another; another process took it after the preflight. See $log_file"
    return 0
  fi
  return 1
}

server_ok=0
web_ok=0
deadline=$(( $(date -u +%s) + timeout_secs ))

while [ "$(date -u +%s)" -lt "$deadline" ]; do
  if ! kill -0 "$dev_pid" 2>/dev/null; then
    log "pnpm dev exited before both halves were up; see $log_file"
    tail -40 "$log_file" >&2
    exit 1
  fi

  if port_taken_by_other; then
    exit 2
  fi

  # Probed by name, not by 127.0.0.1: Vite listens on `localhost` by default,
  # and on macOS that resolves to ::1 first, so the dev server is on the IPv6
  # loopback only and an IPv4 probe would never see it. curl tries every
  # address `localhost` resolves to, which also reaches the API server on
  # 0.0.0.0. --max-time keeps one hung request from outliving the deadline.
  # An answer counts only when our group owns the port: a stranger that bound
  # it between the check above and the probe is the same operator condition.
  if [ "$server_ok" -eq 0 ]; then
    if curl -fsS --max-time 5 "http://localhost:${server_port}/api/health" 2>/dev/null | grep -q '"status":"ok"'; then
      if ! port_owned_by_us "$server_port"; then
        log "port $server_port answered from a process outside this run; it was taken after the preflight."
        exit 2
      fi
      server_ok=1
      log "server answered /api/health on ${server_port}"
    fi
  fi

  if [ "$web_ok" -eq 0 ]; then
    if curl -fsS --max-time 5 "http://localhost:${web_port}/" 2>/dev/null | tr '[:upper:]' '[:lower:]' | grep -q '<!doctype html'; then
      if ! port_owned_by_us "$web_port"; then
        log "port $web_port answered from a process outside this run; it was taken after the preflight."
        exit 2
      fi
      web_ok=1
      log "vite served index.html on ${web_port}"
    fi
  fi

  if [ "$server_ok" -eq 1 ] && [ "$web_ok" -eq 1 ]; then
    log "both halves are up"
    exit 0
  fi
  sleep 2
done

log "timed out after ${timeout_secs}s (server_ok=$server_ok web_ok=$web_ok); see $log_file"
tail -40 "$log_file" >&2
exit 1
