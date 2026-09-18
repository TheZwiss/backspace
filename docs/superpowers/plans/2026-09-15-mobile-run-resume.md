# Mobile app run: how to start, pause and resume

This is the entry point for any session, now or months from now. Nothing
about the run lives in a conversation; everything is in the worktree
`~/backspace-mobile` on branch `feat/mobile-app`.

## What exists

| File | Purpose |
|---|---|
| `docs/superpowers/specs/2026-09-15-mobile-app-run-design.md` | the approved design |
| `docs/superpowers/plans/2026-09-15-mobile-run-master.md` | interfaces, task map, phase levels, workflow shape, report contract |
| `docs/superpowers/plans/2026-09-15-mobile-run-P0.md` | the P0 plan, written with full code before the format was corrected; treat it as a verified reference for the tricky details (SDK ids, flags, selectors), not as a transcript |
| `docs/superpowers/plans/2026-09-15-mobile-run-P0-review.md` | review findings still to apply to the P0 plan before P0 launches |
| `docs/decisions/0001-mobile-client-architecture.md` | the ADR the run implements |
| `OVERSEER.md` (git-excluded) | the prompt for the next phase process; its first line `Phase: P<n>` says which phase is next |
| `RUN.md` (git-excluded) | the journal; the last lines say where the run stands |
| `HANDOFF.md` (git-excluded) | what Jannis has to do on a phone, if anything, and where to write the result |
| `reports/P<n>.md`, `reports/P<n>.json` (git-excluded) | one report per finished phase |
| `scripts/mobile/run-phase.sh` | the launcher |

## Decisions taken at close on 2026-09-15

- **Plans are task briefs, not code.** Jannis's rule: the plan launches agents,
  the agents write the code. Every phase plan from P1 on is a set of briefs of
  thirty to sixty lines per task (files, interfaces consumed and produced,
  tests to add, docs to update, acceptance criteria, commit subject), written
  by the phase's first workflow stage from the master plan's task table. The
  P1 plan that was being written in the old format was stopped and deleted.
  Do not write code into plans again.
- **All agents run on Opus.** The launcher passes `--model opus` to the phase
  process and workflow agents inherit it.
- **Token cost is the constraint.** Planning alone cost about 850k tokens,
  mostly in code-heavy plans and repo-verifying reviews. A phase of the run
  will cost several million. Before the first launch, decide a per-phase
  ceiling and write it into `OVERSEER.md`; the phase process reads its own
  usage from the workflow `budget` and stops cleanly when it is reached.
- The session was closed by Jannis before P0 launched because the plan quota
  was spent. Nothing has been executed: no tool installed, no code in the
  repo, no phase launched.

## State on 2026-09-18 (P0 launched, stopped by hand at the end of L0)

- P0 launched 2026-09-17. Level L0 (toolchain, device scripts, seed) ran
  its implement, build gate and review stages; the plan's usage limit
  interrupted the fix rounds once, and the phase process continued with a
  hand-authored continuation workflow. Jannis asked for a stop, so the
  phase was killed at the end of L0. L1 (P0.4 to P0.7) has not started.
  `RUN.md` has the exact position; `reports/P0.md` does not exist yet.
- `scripts/mobile/supervise-phase.sh <n> [start|resume]` now owns a phase:
  it launches or resumes, waits, and on a usage-limit exit (HTTP 429)
  cleans stale task worktrees and resumes the same session every thirty
  minutes until accepted. It stops on `P<n> DONE` or `P<n> STOPPED`, and on
  any other exit it writes the reason to `RUN.md` and stops for a human.
  Run it detached: `nohup caffeinate -is scripts/mobile/supervise-phase.sh 0 resume > reports/P0.supervisor.log 2>&1 &`
- The launcher sets `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0`; without it,
  print mode kills the background workflow 600 s after the model's turn
  ends. It also pins a session id per phase in `reports/P<n>.session`, so a
  resume continues the same session and the phase process keeps its context.
- Workflow resume is order-sensitive across parallel tasks: a plain
  `resumeFromRunId` replayed implement stages. The phase process handles
  that itself by hand-authoring a continuation script from the journal
  (its resume prompt says so). Expect one such switch per interruption.
- The runaway guard in `OVERSEER.md` is 12M output tokens per phase and is
  never mentioned to agents; a healthy phase uses a fraction of it.
- Cost so far: the first P0 process cost about 17 dollars API-equivalent
  reading documents before it was replaced; the phase itself was at about
  86 dollars when the limit first hit, with L0 nearly through review.

## Starting a session

Start Claude Code in `~/backspace-public` (that is where the project memory
lives, and the memory index points here) and say:

```
Continue the mobile app run. Read docs/superpowers/plans/2026-09-15-mobile-run-resume.md in ~/backspace-mobile first.
```

The session then reads `RUN.md` and `OVERSEER.md`, decides whether a phase is
running, finished or needs launching, and acts. It never does phase work
itself; it starts the supervisor for a phase and reads the phase's report.

## Before the first launch (once)

1. In Claude Code, set the workflow size guideline to dynamic in `/config`.
2. Keep the Mac on power. The launcher runs `caffeinate` itself.
3. Optional until H3: sign in to Xcode with the free Apple ID.

## Launching a phase

```
cd ~/backspace-mobile
nohup caffeinate -is scripts/mobile/supervise-phase.sh <n> start > reports/P<n>.supervisor.log 2>&1 &
```

The supervisor calls `scripts/mobile/run-phase.sh <n>` and resumes it across
usage-limit windows. The launcher refuses unless `OVERSEER.md` names `Phase: P<n>`. It starts a
headless process in the background, writes its pid to `reports/P<n>.pid`, its
JSON result to `reports/P<n>.json` and its stderr to `reports/P<n>.launch.log`,
and stamps the launch in `RUN.md`. The process appends to `RUN.md` while it
works and writes `reports/P<n>.md` when it finishes; `P<n> DONE` or
`P<n> STOPPED` at the end of `RUN.md` is the signal.

## Checking on a running phase

```
tail -20 ~/backspace-mobile/RUN.md
kill -0 "$(cat ~/backspace-mobile/reports/P<n>.pid)" && echo running || echo exited
```

## Pausing

Kill the supervisor first (`pkill -f "supervise-phase.sh <n>"`), then the
phase process: `kill "$(cat reports/P<n>.pid)"`. Task worktrees
under the Claude worktree directory keep their branches; the workflow can be
resumed with the run id recorded in `RUN.md`. Merged tasks are already on
`feat/mobile-app`. Nothing else needs saving.

## Resuming after a pause

Say the starting sentence above. The session sees the launch stamp without a
matching `DONE` line, checks the pid, and either starts the supervisor in
`resume` mode (the phase process resumes or continues its workflow, finished
agents return cached) or, if the phase actually finished, moves to the next one.

## After a phase finishes

The session reads `reports/P<n>.md`, copies any handoff outcome from
`HANDOFF.md` into `RUN.md`, rewrites `OVERSEER.md` for the next phase from the
master plan's I9 (same structure as the P0 handover, with the phase's levels,
the parked backlog and the environment state from the report), and launches
it. Between phases is the natural place to stop for any length of time.

## Handoffs

`HANDOFF.md` is rewritten by the phase that makes a handoff possible. Do the
checklist when convenient, write the outcome under it, and the next phase
picks it up. The run never waits for a handoff.

## Ending the run

After P4 the branch holds everything; nothing has been pushed. What goes
public, and how, is a separate decision made after testing on the phones.
