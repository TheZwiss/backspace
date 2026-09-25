#!/usr/bin/env bash
# Overseer watcher for the mobile run. Usage: scripts/mobile/watch-phase.sh <phase-number>
# Run it in the background from the overseer session; it exits (and so wakes the overseer) on
# new RUN.md lines (batched 90 s), when the phase process and supervisor are gone or the
# supervisor is gone, or after 90 minutes of journal silence. Re-arm it after every wake-up.
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"; n="${1:?usage: watch-phase.sh <phase-number>}"
start=$(wc -l < RUN.md); last_change=$(date +%s)
while true; do
  now=$(date +%s); cur=$(wc -l < RUN.md)
  if [ "$cur" -gt "$start" ]; then sleep 90; echo "== new journal lines"; tail -n +$((start+1)) RUN.md | cut -c1-1500; exit 0; fi
  if ! kill -0 "$(cat reports/P${n}.pid)" 2>/dev/null; then
    if ! pgrep -f "supervise-phase.sh ${n}" >/dev/null; then echo "== phase process and supervisor both gone"; tail -5 RUN.md; exit 0; fi
  fi
  if ! pgrep -f "supervise-phase.sh ${n}" >/dev/null; then echo "== supervisor gone"; tail -5 RUN.md; exit 0; fi
  if [ $((now-last_change)) -gt 5400 ]; then echo "== journal silent 90 min"; tail -3 RUN.md | cut -c1-400; exit 0; fi
  sleep 30
done
