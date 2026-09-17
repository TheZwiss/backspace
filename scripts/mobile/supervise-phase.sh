#!/usr/bin/env bash
# Keeps one phase of the mobile app run going across usage-limit windows.
# Usage: scripts/mobile/supervise-phase.sh <phase-number> [start|resume]
# Launches the phase (run-phase.sh), waits for the process to exit, and:
#   - stops when RUN.md ends the phase with "P<n> DONE" or "P<n> STOPPED";
#   - on a usage-limit exit (HTTP 429), removes stale task worktrees, waits,
#     and resumes the same session, retrying every 30 minutes until accepted;
#   - on any other exit, writes the reason to RUN.md and stops for a human.
# Runs detached: nohup scripts/mobile/supervise-phase.sh <n> start &
set -uo pipefail

phase="${1:?usage: supervise-phase.sh <phase-number> [start|resume]}"
mode="${2:-start}"
root="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$root"
main_repo="$(git rev-parse --path-format=absolute --git-common-dir)/.."
json="reports/P${phase}.json"
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }

clean_stale_worktrees() {
  # Task worktrees of the workflow live under the main repo's .claude/worktrees
  # as wf_<run>-<n>; cached agents do not need theirs, rerun agents get new ones.
  # Branches keep their commits; only uncommitted work of interrupted agents goes.
  git -C "$main_repo" worktree list --porcelain | awk '/^worktree /{print $2}' | grep '/wf_' | while read -r wt; do
    git -C "$main_repo" worktree remove --force "$wt" 2>/dev/null && printf '%s supervisor removed stale worktree %s\n' "$(now)" "$wt" >> RUN.md
  done
  git -C "$main_repo" worktree prune
  # The integration worktree must be clean and not mid-rebase when the next merge agent arrives.
  if [ -d "$(git rev-parse --git-path rebase-merge)" ] || [ -d "$(git rev-parse --git-path rebase-apply)" ]; then
    git rebase --abort && printf '%s supervisor aborted a half-done rebase in the integration worktree\n' "$(now)" >> RUN.md
  fi
  if [ -f "$(git rev-parse --git-path MERGE_HEAD)" ]; then
    git merge --abort && printf '%s supervisor aborted a half-done merge in the integration worktree\n' "$(now)" >> RUN.md
  fi
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    git checkout -- . && printf '%s supervisor discarded uncommitted changes in the integration worktree\n' "$(now)" >> RUN.md
  fi
  if [ -d /tmp/backspace-merge.lock ] && ! kill -0 "$(cat /tmp/backspace-merge.lock/pid 2>/dev/null)" 2>/dev/null; then
    rm -rf /tmp/backspace-merge.lock && printf '%s supervisor removed a dead merge lock\n' "$(now)" >> RUN.md
  fi
}

phase_ended() { tail -n 20 RUN.md | grep -qE "P${phase} (DONE|STOPPED)$"; }
limit_hit() { python3 -c "
import json,sys
try: d=json.load(open('$json'))
except Exception: sys.exit(1)
sys.exit(0 if d.get('api_error_status')==429 or 'limit' in str(d.get('result','')).lower() else 1)"; }

printf '%s supervisor started for P%s (%s)\n' "$(now)" "$phase" "$mode" >> RUN.md
while true; do
  [ "$mode" = resume ] && clean_stale_worktrees
  scripts/mobile/run-phase.sh "$phase" "$mode" || { printf '%s supervisor: launcher failed, stopping\n' "$(now)" >> RUN.md; exit 2; }
  mode=resume
  pid="$(cat "reports/P${phase}.pid")"
  while kill -0 "$pid" 2>/dev/null; do sleep 60; done
  if phase_ended; then
    printf '%s supervisor: phase P%s ended, stopping\n' "$(now)" "$phase" >> RUN.md
    exit 0
  fi
  if limit_hit; then
    printf '%s supervisor: usage limit hit, waiting 30 minutes before resuming\n' "$(now)" >> RUN.md
    sleep 1800
    continue
  fi
  printf '%s supervisor: P%s process exited without ending the phase and not on the usage limit; see reports/P%s.json and .launch.log; stopping for a human\n' "$(now)" "$phase" "$phase" >> RUN.md
  exit 1
done
