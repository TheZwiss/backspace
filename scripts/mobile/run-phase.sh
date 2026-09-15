#!/usr/bin/env bash
# Launches one phase of the mobile app run in a fresh headless Claude Code process.
# Usage: scripts/mobile/run-phase.sh <phase-number>
# The process reads OVERSEER.md as its prompt, works in this worktree, writes
# reports/P<n>.md and RUN.md itself, and leaves its raw JSON result in reports/P<n>.json.
set -euo pipefail

phase="${1:?usage: run-phase.sh <phase-number>}"
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"

if [ ! -f OVERSEER.md ]; then
  echo "OVERSEER.md missing in $root" >&2
  exit 2
fi
if ! grep -q "^Phase: P${phase}\$" OVERSEER.md; then
  echo "OVERSEER.md does not name Phase: P${phase}; refusing to launch the wrong phase" >&2
  exit 3
fi

mkdir -p reports
log="reports/P${phase}.launch.log"
json="reports/P${phase}.json"
started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
printf '%s launch P%s\n' "$started" "$phase" >> RUN.md

# caffeinate keeps the Mac awake for exactly as long as the phase process lives.
nohup caffeinate -dims \
  claude -p "$(cat OVERSEER.md)" \
    --output-format json \
    --dangerously-skip-permissions \
    --model opus \
    > "$json" 2> "$log" &
echo $! > "reports/P${phase}.pid"
echo "P${phase} launched, pid $(cat "reports/P${phase}.pid"), result -> $json, stderr -> $log"
