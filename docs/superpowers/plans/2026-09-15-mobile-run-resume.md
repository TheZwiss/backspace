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
| `docs/superpowers/plans/2026-09-15-mobile-run-P0-review.md` | the nineteen review findings on the P0 plan, all applied in commit 9936543c; keep for spot-checks |
| `docs/decisions/0001-mobile-client-architecture.md` | the ADR the run implements |
| `OVERSEER.md` (git-excluded) | the prompt for the next phase process; its first line `Phase: P<n>` says which phase is next |
| `RUN.md` (git-excluded) | the journal; the last lines say where the run stands |
| `HANDOFF.md` (git-excluded) | what Jannis has to do on a phone, if anything, and where to write the result |
| `reports/P<n>.md`, `reports/P<n>.json` (git-excluded) | one report per finished phase |
| `scripts/mobile/supervise-phase.sh` | the supervisor: owns a phase and resumes it across usage-limit windows |
| `scripts/mobile/run-phase.sh` | the launcher the supervisor calls |
| `reports/P<n>.session`, `reports/P<n>.pid` (git-excluded) | the phase's pinned session id and last process id |
| `reports/P<n>.supervisor.log`, `reports/P<n>.launch.log` (git-excluded) | supervisor output and the phase process's stderr |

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
  was spent. (Superseded: P0 has since launched. See the state section below.)
- The per-phase ceiling decided at the first launch became a *runaway guard*
  instead, for the reason recorded in the state section.

## State on 2026-09-24 (P0 launched, interrupted inside level L0)

Nothing is running. No supervisor, no phase process, no agents, no task
worktrees. The last run activity was 2026-09-18T00:19Z.

What happened, in order:

1. P0 launched 2026-09-17. The first process died to the print-mode
   background wait ceiling; the launcher now disables it.
2. Level L0 (P0.1 toolchain, P0.2 device scripts, P0.3 seed) went through
   implement, build gate, a three-lens review panel and adversarial
   verification of every finding.
3. The plan's usage limit (HTTP 429) killed the process during the review
   fix rounds. The supervisor resumed it, and the phase process continued
   with a hand-authored continuation workflow.
4. Jannis asked for a stop. The supervisor was killed so nothing could
   auto-resume, and a watcher was set to kill the phase at the L0 gate.
   The usage limit hit first, so the phase died mid-L0 before the gate.
   The watcher therefore never wrote a stop line; `RUN.md` ends with the
   supervisor-stopped line, and `reports/P0.json` records the 429.

Where the work stands:

- Nothing is merged into `feat/mobile-app` yet. The branch holds only run
  infrastructure and documents, and is clean.
- All three L0 tasks kept their work on task branches, each with its review
  fix round committed:

  | Task | Branch | Commit at stop |
  |---|---|---|
  | P0.1 toolchain and scripts | `mobile/t0-toolchain` | 7f08af2c |
  | P0.2 device lock | `mobile/t0-device-lock` | 6001688e |
  | P0.3 development seed | `mobile/t0-seed` | d4e22ced |

  `mobile/probe-wt` (59de7043) is an old throwaway probe and can be deleted.
- L0 still owes: re-review of the fix rounds, three merges under the merge
  lock, and the L0 level gate. L1 (P0.4 to P0.7) has not started.
- P0 gained an eighth task on 2026-09-24, after the run had stopped: P0.8, a
  native feasibility spike in a new level L2. It answers on the emulator
  whether a UnifiedPush notification arrives with the app force-stopped and no
  Google services, and whether native LiveKit audio survives a foreground
  service with the screen off. Both were otherwise first tested in phase 3,
  two phases of work later, and either can move the finish line. It is a
  spike, so it commits only a findings document; the phase 3 plan-writing
  stage reads it. The spec's section 9 carries the fallbacks for a negative
  verdict. `OVERSEER.md` names the new level, so the resumed phase picks it up
  without any further instruction.
- `reports/P0.md` does not exist; no phase report has been written.
- The machine is already provisioned by P0.1: JDK 21 (Microsoft 21.0.9),
  Android SDK 36 under `~/Library/Android/sdk` with platform-tools 37.0.1,
  build-tools 36.0.0, emulator 37.1.11, the arm64 google_apis system image,
  and `cmdline-tools;latest` 23.0. The Homebrew command-line-tools cask is
  only the bootstrap; `avdmanager` derives its SDK root from its own
  location, so the copy inside `~/Library/Android/sdk` is the one that works.

To resume:

```
cd ~/backspace-mobile
nohup caffeinate -is scripts/mobile/supervise-phase.sh 0 resume > reports/P0.supervisor.log 2>&1 &
```

The phase process continues the same session, finds its latest workflow in
`RUN.md`, and either resumes it or hand-authors a continuation. Tell it that
the three L0 branches already carry their fix rounds so it does not redo them.

## How the run survives its own environment

- `scripts/mobile/supervise-phase.sh <n> [start|resume]` owns a phase: it
  launches or resumes, waits for the process, and on a usage-limit exit
  cleans stale task worktrees, waits thirty minutes and resumes the same
  session, repeating until accepted. It stops on `P<n> DONE` or
  `P<n> STOPPED`; any other exit is written to `RUN.md` and it stops for a
  human. The interactive session cannot do this itself: the usage limit hits
  the session and the phase process at the same moment.
- The launcher sets `CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS=0`. Without it,
  print mode kills the background workflow 600 s after the model's turn ends.
  It also pins a session id per phase in `reports/P<n>.session`.
- Workflow `resumeFromRunId` is order-sensitive across parallel tasks: in
  practice it replayed implement stages instead of resuming after them. The
  phase process is told to hand-author a continuation script from the
  workflow journal when that happens. Expect one such switch per interruption.
- `OVERSEER.md` carries a runaway guard of 12M output tokens per phase,
  checked only between levels, and agents are never told about it. An earlier
  version framed it as a 3M ceiling; that was replaced because a coordinator
  that knows a budget passes cost pressure into agent prompts and the work
  gets cut short. A healthy phase uses a fraction of the guard.
- Cost seen so far: about 17 dollars API-equivalent for the discarded first
  process, and about 86 dollars for the phase up to the first limit, with L0
  through review. Merges and the level gate were not reached.

## Cleaning up before a resume

The supervisor does this itself, but by hand:

```
git -C ~/backspace-public worktree list | grep wf_          # stale task worktrees
git -C ~/backspace-public worktree remove --force <path>    # remove each
git -C ~/backspace-public worktree prune
rm -rf /tmp/backspace-merge.lock                            # only if its pid is dead
```

Task worktrees live under `~/backspace-public/.claude/worktrees/`, which is
git-ignored and shares the repository. Jannis's own working tree is never
touched by the run.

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
   Without it a phase workflow is capped at fifteen agents, which is far
   below what a phase needs.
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
phase process: `kill "$(cat reports/P<n>.pid)"`. In that order, or the
supervisor relaunches what you just killed. Task branches keep every
committed stage, so a stopped task resumes from its branch; uncommitted work
of an agent that was mid-edit is lost and that agent runs again. Merged tasks
are already on `feat/mobile-app`. Nothing else needs saving.

A phase that dies on the usage limit is the same situation: leave it, or
start the supervisor in `resume` mode when the limit resets.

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
