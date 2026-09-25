#!/usr/bin/env bash
# Launches one phase of the mobile app run in a fresh headless Claude Code process.
# Usage: scripts/mobile/run-phase.sh <phase-number> [resume]
# The process reads OVERSEER.md as its prompt, works in this worktree, writes
# reports/P<n>.md and RUN.md itself, and leaves its raw JSON result in reports/P<n>.json.
# With "resume", the same session is continued (reports/P<n>.session) and told to
# resume its workflow from the run id recorded in RUN.md; finished agents return cached.
set -euo pipefail

phase="${1:?usage: run-phase.sh <phase-number> [resume]}"
mode="${2:-start}"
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
session_file="reports/P${phase}.session"
started="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

case "$mode" in
  start)
    session="$(uuidgen | tr 'A-Z' 'a-z')"
    echo "$session" > "$session_file"
    prompt="$(cat OVERSEER.md)"
    session_args=(--session-id "$session")
    printf '%s launch P%s session %s\n' "$started" "$phase" "$session" >> RUN.md
    ;;
  resume)
    session="$(cat "$session_file")"
    # The runaway guard is a prompt directive and does not carry into a resumed
    # session on its own (P0 ran unguarded after its first session), so every
    # resume restates the guard line from OVERSEER.md.
    guard="$(grep -E '^\+[0-9]+k$' OVERSEER.md | head -n 1 || true)"
    prompt="The previous process of this phase was terminated while its workflow was running (usually the plan's usage limit; the limit has reset). Continue phase P${phase} exactly as OVERSEER.md describes. Find the most recent workflow you recorded in RUN.md and relaunch it now with the Workflow tool, using its scriptPath and resumeFromRunId so completed agents return cached. If the cache chain would replay stages that already finished (it is order-sensitive across parallel tasks), do what you did before instead: hand-author a continuation script that embeds the recorded state and starts each task at its next stage. Stale task worktrees have been removed; task branches remain at their last commit, and any uncommitted work of an interrupted agent is gone, so that agent starts from its branch again. Then carry on to the phase end as OVERSEER.md says. Do not end your turn while the workflow is running."
    if [ -n "$guard" ]; then
      prompt="${prompt}

The runaway guard from OVERSEER.md, restated for this session:

${guard}"
    fi
    session_args=(--resume "$session")
    printf '%s resume P%s session %s\n' "$started" "$phase" "$session" >> RUN.md
    ;;
  *)
    echo "unknown mode $mode" >&2
    exit 4
    ;;
esac

# caffeinate keeps the Mac awake for exactly as long as the phase process lives.
# CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0: print mode otherwise kills background
# tasks (the phase workflow) 600 s after the model's turn ends.
CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0 nohup caffeinate -dims \
  claude -p "$prompt" \
    "${session_args[@]}" \
    --output-format json \
    --dangerously-skip-permissions \
    --model opus \
    > "$json" 2> "$log" &
echo $! > "reports/P${phase}.pid"
echo "P${phase} ${mode}, pid $(cat "reports/P${phase}.pid"), session ${session}, result -> $json, stderr -> $log"
