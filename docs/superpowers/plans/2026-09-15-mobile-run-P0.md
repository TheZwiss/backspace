# Mobile App Run, Phase 0: Tooling Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the environment every later phase of the mobile run assumes: an Android emulator and an iOS simulator that boot on demand behind one lock, a deterministic seeded instance, a Playwright harness that runs the real production shape on two mobile projects, and the three checks (dev smoke, LiveKit, PNG evidence) the merge gate calls.

**Architecture:** Everything lands in two places. Shell and Node tooling goes to `scripts/mobile/`, which is a flat directory of single-purpose scripts sourced from one `env.sh`; nothing in it imports anything from `packages/`. Test fixtures go to `packages/server/scripts/` (the seed, which writes through Drizzle against the real schema) and `packages/web/e2e/` (the Playwright fixture, which boots the real server as a child process in exactly the shape `packages/server/test/helpers/twoInstanceHarness.ts` uses and lets it serve the built web bundle). No phase-0 code is imported by application code.

**Tech Stack:** bash, Node 20+ with `node --test`, pnpm workspaces, Drizzle ORM over better-sqlite3, bcryptjs, sharp, `@playwright/test`, Android command-line tools with an AVD, `xcrun simctl`, Maestro, `livekit-server --dev`.

**Spec:** `docs/superpowers/specs/2026-09-15-mobile-app-run-design.md` (sections 2, 3 T0, 5, 6, 9)

**Master plan:** `docs/superpowers/plans/2026-09-15-mobile-run-master.md` (the P0 tasks table, and interface blocks I7, I8, I9)

## Global Constraints

- Local only: no `git push`, no PR, no GitHub comment, no deploy. `~/backspace-public` is never touched as a checkout.
- Commit author `Jannis Braun <151788261+TheZwiss@users.noreply.github.com>`, applied per commit with `git -c user.name=... -c user.email=... commit`. Conventional-commit subject, prose body, no session links, no co-author trailers, no em dashes, no buzzword register.
- User-facing strings in `packages/web` go through i18next, namespace `mobile`, with `en`, `de`, `ru` entries. Nothing in P0 adds a user-facing string.
- `pnpm typecheck` at the repository root is the typecheck. It runs `pnpm --filter @backspace/shared build`, then `pnpm -r typecheck`, then `node scripts/check-i18n.mjs`.
- `pnpm dev` must start server and web without errors after every merge.
- TypeScript strict, no `any`, no placeholders, no TODO comments, complete implementations.
- `docs/systems/*.md` are updated in the same task that changes the structure they describe.
- New dependencies need a one-line justification and an Apache-2.0, MIT, BSD or ISC licence.
- Android: API 24 to 36, Capacitor 8.5, AGP 8.13, JDK 21. iOS: 15 and later.
- Every emulator or simulator use goes through `scripts/mobile/with-device.sh`.
- Task worktrees run `pnpm install --offline`, retry online once, never a symlinked `node_modules`.
- Installs in this phase are user level. No `sudo`, no Docker, no change to the Java 25 already on `PATH`.

## Levels and gating

The master plan's dependency rule is now levels rather than per-task "after"
lists. Every task in a level merges before the next level starts.

| Level | Tasks | Why |
|---|---|---|
| L0 | Task 1 (P0.1), Task 2 (P0.2), Task 3 (P0.3) | No task here needs another's output. |
| L1 | Task 4 (P0.4), Task 5 (P0.5), Task 6 (P0.6), Task 7 (P0.7) | Task 4 needs the seed from task 3; task 5 sources `env.sh` from task 1; task 6 needs the LiveKit install from task 1; task 7 needs the boot scripts from task 1 and the lock from task 2. |
| L2 | Task 8 (P0.8) | The spike reuses the throwaway app, the emulator and the flows from task 7, and the LiveKit dev server from task 6. |

The per-task "after" lines in the task headers stay: they say what a task reads,
which an implementer needs even when the schedule is level based.

**Per-task merge stage.** After the rebase onto `feat/mobile-app`, the merge
agent runs `pnpm install --offline || pnpm install` first, because the
integration worktree's `node_modules` has to follow the lockfile the task
brought (task 4 changes it). Then, and only then: `pnpm typecheck`, the vitest
suites of the packages the task touched with `--maxWorkers=2`, and
`scripts/mobile/dev-smoke.sh` once that script exists (from task 5 on). It then
squashes the task branch into one commit with the task's subject. A gate script
that does not exist yet is skipped and the skip is logged, which is how this
phase bootstraps its own gates.

**Level gate.** After every level's merges, and again at the end of the phase,
the phase process runs `pnpm install --offline || pnpm install`, then
`pnpm -r test`, `pnpm --filter @backspace/web build`, and, once task 4 has
merged, `pnpm --filter @backspace/web e2e` on both projects. The full block in
"Verification of P0 as a whole" is the phase-end form of this gate.

**Merge lock.** Merges are serialised by `/tmp/backspace-merge.lock/`, a
directory holding `pid` and `heartbeat`, with the heartbeat refreshed every
sixty seconds by a background refresher the exit trap kills. A waiter reclaims
it when the owning pid is dead or the heartbeat is older than ten minutes, and
logs the reclaim to `RUN.md`. This is the same shape as the device lock in task
2, for the same reason.

**Exit 2 from `dev-smoke.sh` is not a merge failure.** It means port 3005 or
5173 was already in use on this machine, which is an operator condition and not
a regression. The merge agent logs the line to `RUN.md`, frees the port or waits,
and retries the script once.

## Corrections to the master plan, decided here

These four points in the master plan do not match the repository. Each is resolved as stated and is repeated in the phase report so the master plan can be fixed.

1. **`node-sources.json` is not regenerated by a lockfile change.** `flatpak/README.md` says the committed `flatpak/node-sources.json` belongs to the pinned release and must not be regenerated from a working-tree lockfile, and `.github/workflows/flatpak.yml` generates `flatpak/node-sources.ci.json` from the working-tree lockfile on each run instead. Regeneration also needs `flatpak-node-generator` inside `org.flatpak.Builder`, which is Linux only and cannot run on this Mac. Task 4 therefore changes the lockfile and does **not** touch `flatpak/node-sources.json`.
2. **`.git/info/exclude` is shared with the main checkout.** This is a linked worktree; `git rev-parse --git-common-dir` is `/Users/jbraun/backspace-public/.git`, and git reads `info/exclude` from the common directory. The four entries are already present there. Task 1 verifies rather than rewrites.
3. **Uploads are configured by `UPLOAD_DIR`, not `STORAGE_PATH`.** `packages/server/src/config.ts` reads `UPLOAD_DIR`; `twoInstanceHarness.ts` sets `STORAGE_PATH`, which nothing reads, so harness instances write uploads into the repository's `data/uploads`. The Playwright fixture in task 4 sets `UPLOAD_DIR` so its uploads stay inside the run directory.
4. **`brew install maestro` installs the wrong Maestro.** `brew info maestro` resolves to a cask, "Maestro (AI agent command center)" from runmaestro.ai. The mobile UI testing Maestro is not in homebrew-core. Task 1 uses the vendor installer instead.

## File structure

```
scripts/mobile/
  env.sh                  sourced by every other script: JAVA_HOME, ANDROID_HOME, PATH, LiveKit dev values, LAN address helper
  devices.env             pinned AVD name, system image, iOS device name, runtime and UDID
  with-device.sh          the device lock; every emulator and simulator command goes through it
  with-device.test.sh     shell test for the lock: serialisation, dead-pid reclaim, busy exit 75
  boot-android.sh         boots the AVD headless, waits for sys.boot_completed
  boot-ios.sh             boots the pinned simulator, waits for SpringBoard
  livekit-dev.sh          start and stop livekit-server --dev with a pid file, serialised by a kernel flock
  livekit-dev.test.sh     shell test for it: killed-holder lock, concurrent starts, busy exit 75, foreign listener
  livekit-check.mjs       mints a token and proves the dev server accepts it; exit 0 on success
  livekit-check.test.mjs  node --test cover for its argument and failure handling
  dev-smoke.sh            starts pnpm dev, proves /api/health and the Vite index.html, exits clean
  dev-smoke.test.sh       shell test for the port preflight
  check-png.mjs           asserts a file is a readable PNG and prints its dimensions
  check-png.test.mjs      node --test cover for check-png
  run-phase.sh            already present, untracked; committed by task 1

packages/server/scripts/
  seed-dev.ts             the whole seed, written against packages/server/src/db/schema.ts
  seed-dev.test.ts        vitest: seeds a temp database, asserts the fixture, asserts the refusal
  seed-assets/
    generate.mjs          writes the four PNG fixtures with sharp; no binary is hand-written
    orbit-station.png     1200x800 fixture
    build-log-chart.png   1200x800 fixture
    kobold-map.png        1200x800 fixture
    lounge-snapshot.png   1200x800 fixture
packages/server/tsconfig.scripts.json   typechecks scripts/, which src-only tsconfig.json cannot

packages/web/
  playwright.config.ts    projects mobile-android (Pixel 7, Chromium) and mobile-ios (iPhone 15, WebKit)
  tsconfig.e2e.json       typechecks e2e/ with node types, which the src-only tsconfig.json cannot
  e2e/fixtures/instance.ts  boots one seeded server on an ephemeral port serving the built bundle
  e2e/smoke.spec.ts       logs in as seed_alice on both projects
```

---

### Task 1: Toolchain and the device environment

> **Superseded by the committed files (2026-09-25).** The step blocks of this task no longer match `scripts/mobile/` as merged in `af09c769` and its fix rounds (the serial in `devices.env`, `-port` in `boot-android.sh`, the bounded `bootstatus` in `boot-ios.sh`, the JAVA_HOME check in `env.sh`, the `livekit-dev.test.sh` file). Read the scripts and master plan I8 and I8a; never copy these blocks.

**Files:**
- Create: `scripts/mobile/env.sh`
- Create: `scripts/mobile/devices.env`
- Create: `scripts/mobile/boot-android.sh`
- Create: `scripts/mobile/boot-ios.sh`
- Create: `scripts/mobile/livekit-dev.sh`
- Create: `scripts/mobile/livekit-dev.test.sh`
- Create: `scripts/mobile/env.test.sh`
- Verify present, create only if missing: `RUN.md`, `HANDOFF.md`, `reports/.gitkeep`

**Interfaces:**
- Consumes: nothing.
- Produces, per master plan I8:
  - `scripts/mobile/env.sh`, sourced not executed, exports `JAVA_HOME`, `ANDROID_HOME`, `ANDROID_SDK_ROOT`, `ANDROID_AVD_HOME`, an extended `PATH`, `LIVEKIT_API_KEY=devkey`, `LIVEKIT_API_SECRET=secret`, `LIVEKIT_PORT=7880`, `LIVEKIT_URL`, `BACKSPACE_DEV_JWT_SECRET`, and the shell functions `mobile_lan_ip()` and `livekit_url_for <playwright|android|ios|lan>`.
  - `scripts/mobile/devices.env`, sourced after `env.sh`, defines `AVD_NAME=backspace-pixel`, `ANDROID_SYSTEM_IMAGE`, `ANDROID_DEVICE_PROFILE`, `ANDROID_EMULATOR_PORT=5580`, `IOS_DEVICE_NAME`, `IOS_RUNTIME`, `IOS_UDID`, and exports `ANDROID_SERIAL=emulator-5580`. The adb client reads `ANDROID_SERIAL`; Maestro does not, so every Android `maestro` call passes `--device "$ANDROID_SERIAL"`, as the iOS calls pass `--device "$IOS_UDID"`.
  - `scripts/mobile/boot-android.sh` boots the AVD headless and exits 0 once `sys.boot_completed` is `1`; `stop` shuts it down.
  - `scripts/mobile/boot-ios.sh` boots `IOS_UDID` and exits 0 once SpringBoard is up; `stop` shuts it down.
  - `scripts/mobile/livekit-dev.sh start|stop|status`, pid file `/tmp/backspace-livekit.pid`, log `/tmp/backspace-livekit.log`. Exit 75 means port 7880 is held by a server this script did not start (waited on for `BACKSPACE_LIVEKIT_BUSY_TIMEOUT`, default 60 s, never adopted, never killed) or the start/stop lock stayed held; it is an operator condition, so wait and retry. Exit 1 means the server it launched did not come up.

- [ ] **Step 1: Install the toolchain**

Run each line and read its output. No `sudo` anywhere. Java 25 stays on `PATH` untouched; only `JAVA_HOME` points elsewhere.

```bash
brew install --cask android-commandlinetools android-platform-tools
brew install livekit
curl -fsSL "https://get.maestro.mobile.dev" | bash
/usr/libexec/java_home -v 21
```

Two notes on that block.

The Maestro line is the vendor installer, not `brew install maestro`: homebrew's `maestro` is a cask for an unrelated product (see "Corrections to the master plan", point 4). It installs into `$HOME/.maestro`.

No JDK is installed. A JDK 21 is already present on this machine, which the last line proves by printing its home, and a JDK cask would run `sudo installer` for something already there. This phase installs nothing that needs a password. If `java_home -v 21` prints nothing, install a JDK 21 then and record it in `RUN.md`; the version assertion in `env.test.sh` is what catches the difference either way.

- [ ] **Step 2: Install the Android SDK components the Capacitor 8.5 template names**

The template values were read from `@capacitor/android@8.5.2` (`capacitor/build.gradle`) and `@capacitor/cli@8.5.2` (`assets/android-template.tar.gz`, `variables.gradle`): `minSdkVersion 24`, `compileSdkVersion 36`, `targetSdkVersion 36`, AGP `com.android.tools.build:gradle:8.13.0`, Gradle wrapper `8.14.3`, `sourceCompatibility` and `targetCompatibility` `VERSION_21`. The SDK root is a user directory so `sdkmanager` never needs write access to the homebrew prefix.

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
mkdir -p "$ANDROID_HOME"
SDKMANAGER=/opt/homebrew/share/android-commandlinetools/cmdline-tools/latest/bin/sdkmanager
yes | "$SDKMANAGER" --sdk_root="$ANDROID_HOME" --licenses
"$SDKMANAGER" --sdk_root="$ANDROID_HOME" \
  "cmdline-tools;latest" \
  "platform-tools" \
  "platforms;android-36" \
  "build-tools;36.0.0" \
  "emulator" \
  "system-images;android-36;google_apis;arm64-v8a"
```

`cmdline-tools;latest` is in that list because `avdmanager` and `sdkmanager` derive the SDK root from their own location (`-Dcom.android.sdkmanager.toolsdir` in their launchers) and ignore `ANDROID_HOME`: the homebrew copy sees none of the platforms and images installed under `$ANDROID_HOME` and cannot create the AVD. The homebrew cask is only the bootstrap that installs the SDK root's own copy; `env.sh` puts that copy first on `PATH`, and step 3 uses it.

If `system-images;android-36;google_apis;arm64-v8a` is not offered, take the spec section 9 fallback and install `system-images;android-35;google_apis;arm64-v8a` instead, then use that string in `devices.env` in step 4 and write one line in `RUN.md` saying the image was moved to API 35. The fallback's `avdmanager create avd` needs `ANDROID_HOME` and `ANDROID_SDK_ROOT` exported in the same shell, exactly as step 3 does.

- [ ] **Step 3: Create the AVD**

`avdmanager` has no `--sdk_root` flag and takes its SDK root from its own
location, so the copy step 2 installed inside the SDK root is the one that sees
the system image. `ANDROID_HOME` and `ANDROID_SDK_ROOT` are still exported in
the same shell because the emulator reads them to find that image.

```bash
export ANDROID_HOME="$HOME/Library/Android/sdk"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
AVDMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager"
echo no | "$AVDMANAGER" --silent create avd \
  --name backspace-pixel \
  --package "system-images;android-36;google_apis;arm64-v8a" \
  --device pixel_7 \
  --sdcard 512M
"$ANDROID_HOME/emulator/emulator" -list-avds
```

Expected: the last command prints `backspace-pixel`.

- [ ] **Step 4: Resolve the iOS simulator UDID and write `scripts/mobile/devices.env`**

Read the UDID from the machine rather than trusting a literal, then check the file matches.

```bash
xcrun simctl list devices available | grep -E '^\s+iPhone 16 \('
```

Expected on this machine: `iPhone 16 (39860F16-06A3-42FE-AE31-D3973D58AEB2) (Shutdown)` under `-- iOS 18.5 --`. Write the file with the UDID that command printed:

```bash
cat > scripts/mobile/devices.env <<'EOF'
# Pinned devices for the mobile run. Sourced after env.sh.
# Regenerate IOS_UDID with:
#   xcrun simctl list devices available | grep -E '^\s+iPhone 16 \('
# boot-ios.sh re-resolves by IOS_DEVICE_NAME if this UDID no longer exists,
# which is what happens after an Xcode upgrade rebuilds the device set.

AVD_NAME=backspace-pixel
ANDROID_DEVICE_PROFILE=pixel_7
ANDROID_SYSTEM_IMAGE="system-images;android-36;google_apis;arm64-v8a"

IOS_DEVICE_NAME="iPhone 16"
IOS_RUNTIME=com.apple.CoreSimulator.SimRuntime.iOS-18-5
IOS_UDID=39860F16-06A3-42FE-AE31-D3973D58AEB2
EOF
```

- [ ] **Step 5: Write the failing environment test**

`scripts/mobile/env.test.sh` is the executable statement of what `env.sh` must provide. It runs in a subshell so it cannot leak the environment it builds.

```bash
cat > scripts/mobile/env.test.sh <<'EOF'
#!/usr/bin/env bash
# Asserts that env.sh and devices.env give every later script what it assumes.
# Run: scripts/mobile/env.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
failures=0

fail() { printf 'FAIL %s\n' "$*" >&2; failures=$((failures + 1)); }
ok()   { printf 'ok   %s\n' "$*"; }

check() {
  local label="$1"; shift
  if "$@" >/dev/null 2>&1; then ok "$label"; else fail "$label"; fi
}

# shellcheck source=/dev/null
. "$here/env.sh"
# shellcheck source=/dev/null
. "$here/devices.env"

[ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/java" ] \
  && ok "JAVA_HOME points at a jdk" || fail "JAVA_HOME points at a jdk"

case "$("$JAVA_HOME/bin/java" -version 2>&1 | head -1)" in
  *\"21.*) ok "JAVA_HOME is Java 21" ;;
  *) fail "JAVA_HOME is Java 21 (got: $("$JAVA_HOME/bin/java" -version 2>&1 | head -1))" ;;
esac

[ -d "${ANDROID_HOME:-/nonexistent}" ] && ok "ANDROID_HOME exists" || fail "ANDROID_HOME exists"
[ "${ANDROID_SDK_ROOT:-}" = "${ANDROID_HOME:-}" ] \
  && ok "ANDROID_SDK_ROOT mirrors ANDROID_HOME" || fail "ANDROID_SDK_ROOT mirrors ANDROID_HOME"

check "adb on PATH" command -v adb
check "emulator on PATH" command -v emulator
check "avdmanager on PATH" command -v avdmanager
check "sdkmanager on PATH" command -v sdkmanager
check "maestro on PATH" command -v maestro
check "livekit-server on PATH" command -v livekit-server
check "xcrun on PATH" command -v xcrun

[ "${LIVEKIT_API_KEY:-}" = "devkey" ] && ok "LIVEKIT_API_KEY is devkey" || fail "LIVEKIT_API_KEY is devkey"
[ "${LIVEKIT_API_SECRET:-}" = "secret" ] && ok "LIVEKIT_API_SECRET is secret" || fail "LIVEKIT_API_SECRET is secret"
[ "${LIVEKIT_PORT:-}" = "7880" ] && ok "LIVEKIT_PORT is 7880" || fail "LIVEKIT_PORT is 7880"

[ "$(livekit_url_for playwright)" = "ws://127.0.0.1:7880" ] \
  && ok "livekit_url_for playwright" || fail "livekit_url_for playwright"
[ "$(livekit_url_for android)" = "ws://10.0.2.2:7880" ] \
  && ok "livekit_url_for android" || fail "livekit_url_for android"
[ "$(livekit_url_for ios)" = "ws://localhost:7880" ] \
  && ok "livekit_url_for ios" || fail "livekit_url_for ios"
case "$(livekit_url_for lan)" in
  ws://[0-9]*.[0-9]*.[0-9]*.[0-9]*:7880) ok "livekit_url_for lan" ;;
  *) fail "livekit_url_for lan (got: $(livekit_url_for lan))" ;;
esac

[ "${#BACKSPACE_DEV_JWT_SECRET}" -ge 32 ] \
  && ok "BACKSPACE_DEV_JWT_SECRET is at least 32 chars" \
  || fail "BACKSPACE_DEV_JWT_SECRET is at least 32 chars"

[ "${AVD_NAME:-}" = "backspace-pixel" ] && ok "AVD_NAME pinned" || fail "AVD_NAME pinned"
emulator -list-avds 2>/dev/null | grep -qx "$AVD_NAME" \
  && ok "the AVD exists" || fail "the AVD exists"
[ -n "${IOS_UDID:-}" ] && xcrun simctl list devices | grep -q "$IOS_UDID" \
  && ok "IOS_UDID exists" || fail "IOS_UDID exists"

if [ "$failures" -eq 0 ]; then
  printf '\nenv.test.sh: all checks passed\n'
  exit 0
fi
printf '\nenv.test.sh: %d check(s) failed\n' "$failures" >&2
exit 1
EOF
chmod +x scripts/mobile/env.test.sh
```

- [ ] **Step 6: Run the test to verify it fails**

Run: `scripts/mobile/env.test.sh`
Expected: FAIL, `scripts/mobile/env.sh: No such file or directory`, exit status 1.

- [ ] **Step 7: Write `scripts/mobile/env.sh`**

```bash
cat > scripts/mobile/env.sh <<'EOF'
#!/usr/bin/env bash
# Environment shared by every script of the mobile run. SOURCE it, do not run it:
#   . scripts/mobile/env.sh
#   . scripts/mobile/devices.env
#
# Java 25 stays on PATH untouched. Only JAVA_HOME moves, because Gradle and the
# Android tooling read JAVA_HOME and the Capacitor 8.5 template compiles against
# Java 21 (sourceCompatibility VERSION_21 in the template's build.gradle).

# A JDK 21, wherever it lives. java_home is asked rather than hardcoding a path
# so this works with the JDK that is already installed and with a later one.
if [ -z "${JAVA_HOME:-}" ] || ! printf '%s' "${JAVA_HOME}" | grep -q '21'; then
  JAVA_HOME="$(/usr/libexec/java_home -v 21 2>/dev/null || true)"
fi
export JAVA_HOME

# A user-owned SDK root. Every component is installed here by sdkmanager
# --sdk_root, including cmdline-tools;latest: avdmanager and sdkmanager derive
# the SDK root from their own location and ignore ANDROID_HOME, so only the
# copy inside the SDK root sees what is installed here. The homebrew cask's
# copy stays on PATH behind it as the bootstrap for a fresh machine.
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export ANDROID_AVD_HOME="${ANDROID_AVD_HOME:-$HOME/.android/avd}"

BACKSPACE_SDK_CMDLINE_TOOLS="$ANDROID_HOME/cmdline-tools/latest/bin"
BACKSPACE_BOOTSTRAP_CMDLINE_TOOLS=/opt/homebrew/share/android-commandlinetools/cmdline-tools/latest/bin
export PATH="$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$BACKSPACE_SDK_CMDLINE_TOOLS:$BACKSPACE_BOOTSTRAP_CMDLINE_TOOLS:$HOME/.maestro/bin:$PATH"

# LiveKit dev credentials. `livekit-server --dev` hardcodes this pair; they are
# not a secret and only ever reach a server bound to this machine.
export LIVEKIT_API_KEY=devkey
export LIVEKIT_API_SECRET=secret
export LIVEKIT_PORT=7880

# A fixed development JWT signing key for the instances this run boots. Local
# only, never deployed, and long enough for the config.ts length guard.
export BACKSPACE_DEV_JWT_SECRET=backspace-mobile-run-development-jwt-signing-key-0000

# The LAN address the phones dial during the handoffs. en0 first (Wi-Fi on this
# machine), en1 as the fallback when a dock supplies wired ethernet.
mobile_lan_ip() {
  ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || printf '127.0.0.1'
}

# The LiveKit URL differs per consumer because each reaches this machine by a
# different name. Spec section 3 T0 fixes all four.
livekit_url_for() {
  case "${1:-}" in
    playwright) printf 'ws://127.0.0.1:%s' "$LIVEKIT_PORT" ;;
    android)    printf 'ws://10.0.2.2:%s' "$LIVEKIT_PORT" ;;
    ios)        printf 'ws://localhost:%s' "$LIVEKIT_PORT" ;;
    lan)        printf 'ws://%s:%s' "$(mobile_lan_ip)" "$LIVEKIT_PORT" ;;
    *)          printf 'livekit_url_for: unknown target %s\n' "${1:-<none>}" >&2; return 2 ;;
  esac
}

# The default target is the one the Playwright fixture uses.
export LIVEKIT_URL="$(livekit_url_for playwright)"
EOF
chmod +x scripts/mobile/env.sh
```

- [ ] **Step 8: Run the test to verify it passes**

Run: `scripts/mobile/env.test.sh`
Expected: PASS, every line `ok`, final line `env.test.sh: all checks passed`, exit status 0.

- [ ] **Step 9: Write `scripts/mobile/boot-android.sh`**

```bash
cat > scripts/mobile/boot-android.sh <<'EOF'
#!/usr/bin/env bash
# Boots the pinned AVD headless and returns once Android reports a completed boot.
# Usage: boot-android.sh [start|stop|status]
# Always call it through with-device.sh android, never directly.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=/dev/null
. "$here/env.sh"
# shellcheck source=/dev/null
. "$here/devices.env"

pid_file=/tmp/backspace-emulator.pid
log_file=/tmp/backspace-emulator.log
boot_timeout="${BACKSPACE_EMULATOR_BOOT_TIMEOUT:-300}"

log() { printf '[boot-android] %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

booted() {
  [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = "1" ]
}

start() {
  if booted; then
    log "already booted"
    return 0
  fi
  adb start-server >/dev/null 2>&1 || true
  log "starting $AVD_NAME headless"
  # -no-window keeps it off the screen, swiftshader_indirect avoids the GPU that
  # a headless session does not have, -no-snapshot makes every boot identical.
  emulator -avd "$AVD_NAME" \
    -no-window -no-audio -no-boot-anim -no-snapshot \
    -gpu swiftshader_indirect \
    -netdelay none -netspeed full \
    > "$log_file" 2>&1 &
  printf '%s\n' "$!" > "$pid_file"
  log "emulator pid $(cat "$pid_file"), log $log_file"

  # NOT `adb wait-for-device`: that call has no timeout, and this runs inside
  # the device lock, where anything that blocks forever holds the lock forever.
  # Polling keeps the single deadline below in charge of both waits.
  local deadline
  deadline=$(( $(date -u +%s) + boot_timeout ))
  until booted; do
    if [ "$(date -u +%s)" -ge "$deadline" ]; then
      if ! adb devices | grep -q "device$"; then
        log "no device attached within ${boot_timeout}s; see $log_file"
      else
        log "sys.boot_completed did not reach 1 within ${boot_timeout}s; see $log_file"
      fi
      return 1
    fi
    sleep 3
  done
  # The property flips slightly before the launcher is usable; settling here is
  # cheaper than a flaky first Maestro tap.
  adb shell input keyevent 82 >/dev/null 2>&1 || true
  log "booted"
}

stop() {
  adb emu kill >/dev/null 2>&1 || true
  if [ -f "$pid_file" ]; then
    kill "$(cat "$pid_file")" 2>/dev/null || true
    rm -f "$pid_file"
  fi
  log "stopped"
}

status() {
  if booted; then printf 'booted\n'; else printf 'not booted\n'; return 1; fi
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) printf 'usage: boot-android.sh [start|stop|status]\n' >&2; exit 2 ;;
esac
EOF
chmod +x scripts/mobile/boot-android.sh
```

- [ ] **Step 10: Write `scripts/mobile/boot-ios.sh`**

```bash
cat > scripts/mobile/boot-ios.sh <<'EOF'
#!/usr/bin/env bash
# Boots the pinned iOS simulator and returns once SpringBoard is running.
# Usage: boot-ios.sh [start|stop|status]
# Always call it through with-device.sh ios, never directly.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=/dev/null
. "$here/env.sh"
# shellcheck source=/dev/null
. "$here/devices.env"

boot_timeout="${BACKSPACE_SIMULATOR_BOOT_TIMEOUT:-180}"

log() { printf '[boot-ios] %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

# An Xcode upgrade rebuilds the device set and retires UDIDs, so fall back to
# the device name rather than failing on a stale pin.
resolve_udid() {
  if xcrun simctl list devices available | grep -q "$IOS_UDID"; then
    printf '%s' "$IOS_UDID"
    return 0
  fi
  local resolved
  resolved="$(xcrun simctl list devices available \
    | grep -F "$IOS_DEVICE_NAME (" \
    | head -1 \
    | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')"
  if [ -z "$resolved" ]; then
    log "neither $IOS_UDID nor a device named $IOS_DEVICE_NAME is available"
    return 1
  fi
  log "pinned UDID is gone; resolved $IOS_DEVICE_NAME to $resolved. Update devices.env."
  printf '%s' "$resolved"
}

springboard_up() {
  xcrun simctl spawn "$1" launchctl print system 2>/dev/null | grep -q 'com.apple.SpringBoard'
}

start() {
  local udid
  udid="$(resolve_udid)"
  xcrun simctl boot "$udid" 2>/dev/null || true
  # bootstatus blocks until the device reports booted, or returns at once if it
  # already is. It does not guarantee SpringBoard, which is why the loop follows.
  xcrun simctl bootstatus "$udid" -b >/dev/null 2>&1 || true
  local deadline
  deadline=$(( $(date -u +%s) + boot_timeout ))
  until springboard_up "$udid"; do
    if [ "$(date -u +%s)" -ge "$deadline" ]; then
      log "SpringBoard did not come up on $udid within ${boot_timeout}s"
      return 1
    fi
    sleep 2
  done
  log "booted $udid"
}

stop() {
  local udid
  udid="$(resolve_udid)" || return 0
  xcrun simctl shutdown "$udid" >/dev/null 2>&1 || true
  log "shut down $udid"
}

status() {
  local udid
  udid="$(resolve_udid)"
  if springboard_up "$udid"; then printf 'booted\n'; else printf 'not booted\n'; return 1; fi
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) printf 'usage: boot-ios.sh [start|stop|status]\n' >&2; exit 2 ;;
esac
EOF
chmod +x scripts/mobile/boot-ios.sh
```

- [ ] **Step 11: Write `scripts/mobile/livekit-dev.sh`**

```bash
cat > scripts/mobile/livekit-dev.sh <<'EOF'
#!/usr/bin/env bash
# Starts livekit-server in dev mode in the background so voice has a media
# server without Docker. Dev mode fixes the key pair to devkey/secret, which is
# what env.sh exports.
# Usage: livekit-dev.sh [start|stop|status]
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
# shellcheck source=/dev/null
. "$here/env.sh"

pid_file=/tmp/backspace-livekit.pid
log_file=/tmp/backspace-livekit.log
ready_timeout="${BACKSPACE_LIVEKIT_READY_TIMEOUT:-30}"

log() { printf '[livekit-dev] %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

running() {
  [ -f "$pid_file" ] && kill -0 "$(cat "$pid_file")" 2>/dev/null
}

listening() {
  curl -fsS -o /dev/null "http://127.0.0.1:${LIVEKIT_PORT}/" 2>/dev/null
}

start() {
  if running && listening; then
    log "already running, pid $(cat "$pid_file")"
    printf '%s\n' "$pid_file"
    return 0
  fi
  # 0.0.0.0 so the Android emulator (10.0.2.2) and the phones on the LAN reach it.
  livekit-server --dev --bind 0.0.0.0 > "$log_file" 2>&1 &
  printf '%s\n' "$!" > "$pid_file"
  local deadline
  deadline=$(( $(date -u +%s) + ready_timeout ))
  until listening; do
    if ! running; then
      log "livekit-server exited during start; see $log_file"
      return 1
    fi
    if [ "$(date -u +%s)" -ge "$deadline" ]; then
      log "port ${LIVEKIT_PORT} did not answer within ${ready_timeout}s; see $log_file"
      return 1
    fi
    sleep 1
  done
  log "running, pid $(cat "$pid_file"), log $log_file"
  printf '%s\n' "$pid_file"
}

stop() {
  if [ -f "$pid_file" ]; then
    kill "$(cat "$pid_file")" 2>/dev/null || true
    rm -f "$pid_file"
  fi
  log "stopped"
}

status() {
  if running && listening; then printf 'running %s\n' "$(cat "$pid_file")"; else printf 'not running\n'; return 1; fi
}

case "${1:-start}" in
  start) start ;;
  stop) stop ;;
  status) status ;;
  *) printf 'usage: livekit-dev.sh [start|stop|status]\n' >&2; exit 2 ;;
esac
EOF
chmod +x scripts/mobile/livekit-dev.sh
```

- [ ] **Step 12: Prove the LiveKit script works**

`livekit-dev.sh` touches no device, so it can be exercised here. The two boot
scripts are deliberately NOT run in this task: booting a device outside
`with-device.sh` is the one thing the lock exists to prevent, and this task does
not own the lock. Task 7 boots both, through the lock, and that is their proof.

```bash
scripts/mobile/livekit-dev.sh start && scripts/mobile/livekit-dev.sh status
scripts/mobile/livekit-dev.sh stop
```

Expected: `running <pid>`, then `[livekit-dev] ... stopped pid <pid>`.

The committed `livekit-dev.sh` goes beyond the block in step 11: `start` and
`stop` are serialised by a kernel `flock` taken with `lockf(1)` on a descriptor
the script holds, so a killed holder leaves no stale lock and concurrent starts
share one server; a server is only "running" when the recorded pid is the
listener; a foreign listener is waited on and reported with exit 75. Its shell
test runs the real server on the real port under a private state prefix, and
exits 75 without touching anything when port 7880 is already taken:

```bash
scripts/mobile/livekit-dev.test.sh
```

Expected: every line `ok`, final line `livekit-dev.test.sh: all checks passed`, exit status 0.

- [ ] **Step 13: Initialise the run files and confirm the exclude entries**

All four already exist in this worktree and the exclude entries are already in the shared common directory. Confirm rather than rewrite, and create only what is missing.

```bash
[ -f RUN.md ] || printf '# Mobile app run journal\n\nAppend only. One line per event, UTC timestamps.\n\n' > RUN.md
[ -f HANDOFF.md ] || printf '# Handoffs\n\nNo handoff possible yet. The first one (H1, Android voice) becomes possible after phase 3.\n' > HANDOFF.md
mkdir -p reports
exclude="$(git rev-parse --git-common-dir)/info/exclude"
mkdir -p "$(dirname "$exclude")"
for entry in RUN.md HANDOFF.md OVERSEER.md reports/; do
  grep -qxF "$entry" "$exclude" || printf '%s\n' "$entry" >> "$exclude"
done
git status --short --untracked-files=all
```

Expected: `git status` lists `scripts/mobile/` and nothing else; `RUN.md`, `HANDOFF.md`, `OVERSEER.md` and `reports/` do not appear, because the exclude file already carries them.

- [ ] **Step 14: Append the toolchain line to `RUN.md`**

```bash
printf '%s P0.1 toolchain installed: temurin 21, android sdk 36, avd backspace-pixel, maestro %s, livekit-server %s\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  "$(maestro --version 2>&1 | tail -1)" \
  "$(livekit-server --version 2>&1 | tail -1)" \
  >> RUN.md
```

- [ ] **Step 15: Commit**

```bash
git add scripts/mobile/env.sh scripts/mobile/env.test.sh scripts/mobile/devices.env \
        scripts/mobile/boot-android.sh scripts/mobile/boot-ios.sh \
        scripts/mobile/livekit-dev.sh
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "chore(mobile): add the device environment and boot scripts" -m \
"env.sh is the one place the mobile run learns where Java 21, the Android SDK,
Maestro and the LiveKit dev credentials are. Java 25 stays on PATH; only
JAVA_HOME moves, because the Capacitor template compiles against Java 21.

devices.env pins the AVD and the simulator so every agent drives the same two
devices. boot-android.sh and boot-ios.sh wait for a real completed boot rather
than for the process to exist, and livekit-dev.sh gives voice a media server
without Docker. env.test.sh asserts all of it so a half-installed machine fails
here instead of in the middle of a later phase."
```

---

### Task 2: The device lock

**Files:**
- Create: `scripts/mobile/with-device.sh`
- Create: `scripts/mobile/with-device.test.sh`

**Interfaces:**
- Consumes: nothing from task 1 at runtime; the lock is deliberately free of `env.sh` so it can be tested without a toolchain.
- Produces, per master plan I8:
  - `scripts/mobile/with-device.sh android|ios <command...>`. Holds `${BACKSPACE_DEVICE_LOCK_ROOT:-/tmp}/backspace-device-<name>.lock/`, a directory containing `pid` and `heartbeat` (a UTC epoch second). The holder refreshes `heartbeat` every `BACKSPACE_DEVICE_HEARTBEAT_SECS` (default 60) from a background refresher the exit trap kills, so a live holder is never stale no matter how long its command legitimately runs. A waiter reclaims the lock when `kill -0 $pid` fails, when the bookkeeping is incomplete, or when `heartbeat` is at least `BACKSPACE_DEVICE_STALE_SECS` (default 600, ten minutes) old, and logs the reclaim. It waits at most `BACKSPACE_DEVICE_WAIT_SECS` (default 1800), polling every `BACKSPACE_DEVICE_POLL_SECS` (default 5). On timeout it exits **75**, which callers report as "device busy" and never as a test failure. Otherwise it exits with the command's own status. This is master plan I8 verbatim.

- [ ] **Step 1: Write the failing test**

```bash
cat > scripts/mobile/with-device.test.sh <<'EOF'
#!/usr/bin/env bash
# Tests the device lock. Uses a private lock root and short timeouts so the
# whole file runs in a few seconds.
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

# ── 1. Two concurrent holders serialise ────────────────────────────────────
# Each writes its start and end marker to the same file. If the lock works, the
# second holder's start is after the first holder's end.
order="$work/order"
: > "$order"
BACKSPACE_DEVICE_WAIT_SECS=30 "$sut" android \
  bash -c 'printf "A-start\n" >> '"$order"'; sleep 2; printf "A-end\n" >> '"$order"'' &
a=$!
sleep 0.3
BACKSPACE_DEVICE_WAIT_SECS=30 "$sut" android \
  bash -c 'printf "B-start\n" >> '"$order"'; printf "B-end\n" >> '"$order"'' &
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
  bash -c 'cat '"$refresh_lock"'/heartbeat > '"$work"'/hb-first; sleep 4; cat '"$refresh_lock"'/heartbeat > '"$work"'/hb-last'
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
sleep 1
if pgrep -f "backspace-device-.*heartbeat-refresher" >/dev/null 2>&1; then
  fail "no refresher process is left behind"
else
  ok "no refresher process is left behind"
fi

# ── 9. A bad device name is a usage error, not a wait ──────────────────────
"$sut" toaster true >/dev/null 2>&1
usage_status=$?
[ "$usage_status" -eq 2 ] && ok "an unknown device is exit 2" \
  || fail "an unknown device is exit 2 (got $usage_status)"

if [ "$failures" -eq 0 ]; then
  printf '\nwith-device.test.sh: all checks passed\n'
  exit 0
fi
printf '\nwith-device.test.sh: %d check(s) failed\n' "$failures" >&2
exit 1
EOF
chmod +x scripts/mobile/with-device.test.sh
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `scripts/mobile/with-device.test.sh`
Expected: FAIL, every check reports `FAIL` because `scripts/mobile/with-device.sh` does not exist, exit status 1.

- [ ] **Step 3: Write `scripts/mobile/with-device.sh`**

```bash
cat > scripts/mobile/with-device.sh <<'EOF'
#!/usr/bin/env bash
# Serialises every emulator and simulator use across the agents of the run.
# Usage: with-device.sh android|ios <command> [args...]
#
# There is one Android emulator and one iOS simulator on this machine, three
# task pipelines in flight and an eight-agent runtime cap, so two agents running
# `maestro test` at once would interleave taps on the same device and produce
# failures that look like product bugs. This wraps every such command in a
# directory lock.
#
# Exit codes:
#   75  the device stayed busy for the whole wait. Callers report "device busy"
#       and never a test failure; 75 is EX_TEMPFAIL and is not produced by adb,
#       simctl, maestro or gradle.
#    2  usage error.
#   otherwise the wrapped command's own status.
set -uo pipefail

usage() {
  printf 'usage: with-device.sh android|ios <command> [args...]\n' >&2
  exit 2
}

[ $# -ge 2 ] || usage
device="$1"; shift
case "$device" in
  android|ios) ;;
  *) printf 'with-device.sh: unknown device "%s"\n' "$device" >&2; usage ;;
esac

lock_root="${BACKSPACE_DEVICE_LOCK_ROOT:-/tmp}"
lock="$lock_root/backspace-device-$device.lock"
wait_secs="${BACKSPACE_DEVICE_WAIT_SECS:-1800}"
# Ten minutes, not twenty: a live holder refreshes every sixty seconds, so ten
# stale minutes means the holder is wedged, not merely slow.
stale_secs="${BACKSPACE_DEVICE_STALE_SECS:-600}"
poll_secs="${BACKSPACE_DEVICE_POLL_SECS:-5}"
heartbeat_secs="${BACKSPACE_DEVICE_HEARTBEAT_SECS:-60}"
owner=$$
refresher=""

now() { date -u +%s; }
log() { printf '[with-device] %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

# mkdir is the atomic primitive here: exactly one waiter can create the
# directory, so there is no window between testing and taking the lock.
acquire() {
  mkdir "$lock" 2>/dev/null || return 1
  printf '%s\n' "$owner" > "$lock/pid"
  now > "$lock/heartbeat"
  return 0
}

# A background refresher rather than a single start time, because a legitimate
# hold can be long: a cold Gradle build plus a Maestro suite runs past any fixed
# age limit, and a start-time rule would have another agent reclaim the device
# out from under it. A stale heartbeat means the holder stopped running, which
# is the only case worth reclaiming.
start_refresher() {
  # exec -a names the process so the test can assert none is left behind.
  exec -a "backspace-device-${device}-heartbeat-refresher" bash -c '
    lock="$1"; owner="$2"; interval="$3"
    while :; do
      sleep "$interval"
      [ -d "$lock" ] || exit 0
      [ "$(cat "$lock/pid" 2>/dev/null || printf "")" = "$owner" ] || exit 0
      date -u +%s > "$lock/heartbeat"
    done
  ' _ "$lock" "$owner" "$heartbeat_secs" &
  refresher=$!
}

# A lock is reclaimable when its owner is gone, when it is missing its
# bookkeeping, or when its heartbeat has not moved for stale_secs. An agent
# killed mid-run leaves the first case; a machine that slept leaves the third.
reclaim_if_stale() {
  local pid heartbeat age reason=''
  pid="$(cat "$lock/pid" 2>/dev/null || printf '')"
  heartbeat="$(cat "$lock/heartbeat" 2>/dev/null || printf '')"

  if [ -z "$pid" ] || [ -z "$heartbeat" ]; then
    reason='the lock is missing its pid or heartbeat'
  elif ! printf '%s' "$heartbeat" | grep -Eq '^[0-9]+$'; then
    reason='the lock has an unreadable heartbeat'
  elif ! kill -0 "$pid" 2>/dev/null; then
    reason="the owner pid $pid is gone"
  else
    age=$(( $(now) - heartbeat ))
    if [ "$age" -ge "$stale_secs" ]; then
      reason="pid $pid is alive but its heartbeat is ${age}s old, past the ${stale_secs}s limit"
    fi
  fi

  [ -n "$reason" ] || return 1
  log "reclaiming $lock: $reason"
  rm -rf "$lock"
  return 0
}

# Only the owner releases. If this process was itself reclaimed as stale, the
# lock now belongs to somebody else and must not be removed. The refresher dies
# either way, so a reclaimed holder cannot keep writing a heartbeat.
release() {
  if [ -n "$refresher" ]; then
    kill "$refresher" 2>/dev/null || true
    wait "$refresher" 2>/dev/null || true
  fi
  if [ "$(cat "$lock/pid" 2>/dev/null || printf '')" = "$owner" ]; then
    rm -rf "$lock"
  fi
}

deadline=$(( $(now) + wait_secs ))
while :; do
  acquire && break
  if reclaim_if_stale && acquire; then break; fi
  if [ "$(now)" -ge "$deadline" ]; then
    log "device $device busy for ${wait_secs}s; giving up"
    exit 75
  fi
  sleep "$poll_secs"
done

trap release EXIT INT TERM
start_refresher

"$@"
exit $?
EOF
chmod +x scripts/mobile/with-device.sh
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `scripts/mobile/with-device.test.sh`
Expected: PASS, twelve `ok` lines, final line `with-device.test.sh: all checks passed`, exit status 0.

- [ ] **Step 5: Commit**

```bash
git add scripts/mobile/with-device.sh scripts/mobile/with-device.test.sh
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "chore(mobile): add the device lock with pid and age reclaim" -m \
"One emulator and one simulator serve three task pipelines under an eight-agent
cap, so every simctl, adb and maestro call in the run goes through this wrapper.
The lock is a directory, which makes taking it atomic, and it carries the
owner's pid and a heartbeat the holder refreshes every sixty seconds from a
background process the exit trap kills.

The heartbeat rather than a start time is the point: a cold Gradle build plus a
Maestro suite is a legitimately long hold, and a fixed age limit would have
another agent reclaim the device out from under it. A waiter reclaims only when
the owner is gone or the heartbeat has not moved for ten minutes, and logs that
it did. Giving up exits 75 rather than 1, so a busy device is reported as busy
instead of being read as a failing test."
```

---

### Task 3: The development seed

**Files:**
- Create: `packages/server/scripts/seed-dev.ts`
- Create: `packages/server/scripts/seed-dev.test.ts`
- Create: `packages/server/scripts/seed-assets/generate.mjs`
- Create (generated by that script, then committed): `packages/server/scripts/seed-assets/orbit-station.png`, `build-log-chart.png`, `kobold-map.png`, `lounge-snapshot.png`
- Create: `packages/server/tsconfig.scripts.json`
- Modify: `packages/server/package.json` (add the `seed` script, extend `typecheck`)
- Modify: `docs/systems/database.md` (one subsection recording the seed)

**Interfaces:**
- Consumes: nothing from tasks 1 and 2.
- Produces, per master plan I7:

```ts
// packages/server/scripts/seed-dev.ts
export interface SeedAccount { username: string; password: string; displayName: string }
export const SEED_ACCOUNTS: readonly SeedAccount[]   // seed_admin, seed_alice, seed_bob, seed_carol
export interface SeedCounts {
  users: number; spaces: number; categories: number; channels: number; roles: number;
  messages: number; reactions: number; attachments: number; thumbnails: number; embeds: number;
  dmChannels: number; dmMessages: number; friends: number; friendRequests: number; readStates: number;
}
export class DatabaseNotEmptyError extends Error {}
export async function seedDatabase(options: { dbPath: string; uploadDir: string }): Promise<SeedCounts>
```

  - `seedDatabase` throws `DatabaseNotEmptyError` when the target database already holds a row in `users`.
  - CLI: `pnpm --filter @backspace/server seed`, honouring `DB_PATH` and `UPLOAD_DIR`, printing the four usernames and passwords once and the counts.
  - Message content is byte-identical across runs. Timestamps are anchored to the start of the current UTC day so relative labels in screenshots stay stable; only the absolute instants move.

- [ ] **Step 1: Write the fixture generator and generate the four PNGs**

No binary is hand-written: the four fixtures come out of sharp, at 1200 by 800 so they are wider than the 800 pixel thumbnail threshold in `packages/server/src/utils/thumbnail.ts` and therefore actually exercise thumbnail generation.

```bash
mkdir -p packages/server/scripts/seed-assets
cat > packages/server/scripts/seed-assets/generate.mjs <<'EOF'
#!/usr/bin/env node
/**
 * Writes the seed's image fixtures. Run from the repository root:
 *   node packages/server/scripts/seed-assets/generate.mjs
 *
 * The output is committed. It is generated rather than hand-written so the
 * repository never carries an opaque binary nobody can reproduce, and the
 * dimensions are deliberately above THUMBNAIL_MAX_WIDTH (800) so seeding
 * exercises the real thumbnail path instead of skipping it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '..', '..', 'package.json'));
const sharp = require('sharp');

const WIDTH = 1200;
const HEIGHT = 800;

/** Aether Drift pastel accents, so the fixtures look like the product. */
const FIXTURES = [
  { file: 'orbit-station.png', label: 'Orbit Station', from: '#13131a', to: '#3a5f5a', accent: '#8fd9c0' },
  { file: 'build-log-chart.png', label: 'Build log', from: '#13131a', to: '#4a3f5c', accent: '#c3b0e8' },
  { file: 'kobold-map.png', label: 'Kobold map', from: '#13131a', to: '#5c4438', accent: '#e8b48f' },
  { file: 'lounge-snapshot.png', label: 'Lounge', from: '#13131a', to: '#37485c', accent: '#9fc4e8' },
];

function svg({ label, from, to, accent }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${from}"/>
      <stop offset="100%" stop-color="${to}"/>
    </linearGradient>
  </defs>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="url(#g)"/>
  <circle cx="${WIDTH - 220}" cy="200" r="120" fill="${accent}" fill-opacity="0.28"/>
  <circle cx="240" cy="${HEIGHT - 180}" r="80" fill="${accent}" fill-opacity="0.18"/>
  <rect x="80" y="${HEIGHT / 2 - 40}" width="${WIDTH - 160}" height="4" fill="${accent}" fill-opacity="0.5"/>
  <text x="80" y="${HEIGHT / 2 - 70}" font-family="Helvetica, Arial, sans-serif" font-size="64" fill="${accent}">${label}</text>
  <text x="80" y="${HEIGHT / 2 + 40}" font-family="Helvetica, Arial, sans-serif" font-size="28" fill="#f2f2f7" fill-opacity="0.65">Backspace seed fixture</text>
</svg>`;
}

mkdirSync(here, { recursive: true });
for (const fixture of FIXTURES) {
  const buffer = await sharp(Buffer.from(svg(fixture))).png({ compressionLevel: 9 }).toBuffer();
  const out = path.join(here, fixture.file);
  writeFileSync(out, buffer);
  console.log(`wrote ${path.relative(process.cwd(), out)} (${buffer.length} bytes)`);
}
EOF
node packages/server/scripts/seed-assets/generate.mjs
file packages/server/scripts/seed-assets/*.png
```

Expected: four lines `wrote packages/server/scripts/seed-assets/<name>.png (<n> bytes)`, then four `PNG image data, 1200 x 800` lines from `file`.

- [ ] **Step 2: Write the failing test**

```bash
cat > packages/server/scripts/seed-dev.test.ts <<'EOF'
import { describe, it, expect, beforeEach, afterEach, afterAll } from 'vitest';
import { mkdtempSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { seedDatabase, DatabaseNotEmptyError, SEED_ACCOUNTS } from './seed-dev.js';

/**
 * One test drives the server's own permission resolver, and that resolver goes
 * through getDb(), which reads config.dbPath once at module-evaluation time.
 * These assignments therefore have to happen before anything imports config,
 * which is why the resolver is loaded with a dynamic import inside the test and
 * its database is named here rather than in a beforeEach. seed-dev.ts itself
 * opens its own handle and does not read config, so the other tests are free to
 * use a fresh directory each.
 */
const RESOLVER_DIR = mkdtempSync(path.join(tmpdir(), 'backspace-seed-perm-'));
process.env.DB_PATH = path.join(RESOLVER_DIR, 'resolver.db');
process.env.UPLOAD_DIR = path.join(RESOLVER_DIR, 'uploads');
process.env.BACKUP_DISABLED = 'true';

/**
 * The seed is what every screenshot in the mobile run shows and what the phone
 * handoffs sign into, so it is worth a test that actually seeds a database
 * rather than one that asserts the script parses.
 */
describe('seedDatabase', () => {
  let workDir: string;
  let dbPath: string;
  let uploadDir: string;

  beforeEach(() => {
    // A block body, not an expression body: vitest treats a returned value as a
    // teardown callback and a stray assignment would be registered as one.
    workDir = mkdtempSync(path.join(tmpdir(), 'backspace-seed-'));
    dbPath = path.join(workDir, 'seed.db');
    uploadDir = path.join(workDir, 'uploads');
  });

  afterEach(() => {
    rmSync(workDir, { recursive: true, force: true });
  });

  afterAll(() => {
    rmSync(RESOLVER_DIR, { recursive: true, force: true });
  });

  function open(): Database.Database {
    return new Database(dbPath, { readonly: true });
  }

  function count(db: Database.Database, table: string): number {
    const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number };
    return row.n;
  }

  it('creates the four fixed accounts with working password hashes', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.users).toBe(4);

    const db = open();
    try {
      const bcrypt = (await import('bcryptjs')).default;
      for (const account of SEED_ACCOUNTS) {
        const row = db.prepare('SELECT username, password_hash AS hash, is_admin AS isAdmin FROM users WHERE username = ?')
          .get(account.username) as { username: string; hash: string; isAdmin: number } | undefined;
        expect(row, `${account.username} exists`).toBeDefined();
        expect(await bcrypt.compare(account.password, row!.hash)).toBe(true);
      }
      const admin = db.prepare('SELECT is_admin AS isAdmin FROM users WHERE username = ?')
        .get('seed_admin') as { isAdmin: number };
      expect(admin.isAdmin).toBe(1);
    } finally {
      db.close();
    }
  });

  it('creates both spaces with their categories, channels and roles', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.spaces).toBe(2);
    expect(counts.categories).toBe(4);
    expect(counts.channels).toBe(9);
    expect(counts.roles).toBe(4);

    const db = open();
    try {
      const orbit = db.prepare('SELECT id, visibility FROM spaces WHERE name = ?').get('Orbit Station') as
        { id: string; visibility: string };
      expect(orbit.visibility).toBe('public');

      const names = db.prepare('SELECT name FROM channels WHERE space_id = ? ORDER BY name').all(orbit.id) as
        { name: string }[];
      expect(names.map(n => n.name)).toEqual(
        ['Focus Room', 'Lounge', 'build-log', 'general', 'random', 'welcome'],
      );

      // The @everyone role is keyed by the space id, exactly as routes/spaces.ts writes it.
      const everyone = db.prepare('SELECT name FROM roles WHERE id = ?').get(orbit.id) as { name: string };
      expect(everyone.name).toBe('@everyone');

      // Guest is read-only on #build-log through a channel override.
      const buildLog = db.prepare('SELECT id FROM channels WHERE space_id = ? AND name = ?')
        .get(orbit.id, 'build-log') as { id: string };
      const override = db.prepare(
        'SELECT allow, deny FROM channel_overrides WHERE channel_id = ? AND target_type = ?',
      ).get(buildLog.id, 'role') as { allow: string; deny: string };
      expect(override.allow).toBe('0');
      // 1n << 1n is VIEW_CHANNEL. Written out rather than imported so the
      // assertion cannot drift with the constant it is checking.
      expect(BigInt(override.deny)).toBe(2n);
    } finally {
      db.close();
    }
  });

  it('creates about two hundred messages with replies, reactions and read states', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.messages).toBe(204);
    expect(counts.reactions).toBeGreaterThan(40);
    expect(counts.readStates).toBeGreaterThan(0);

    const db = open();
    try {
      const replies = count(db, 'messages WHERE reply_to_id IS NOT NULL');
      expect(replies).toBeGreaterThan(20);

      // Every seeded account left at least one reaction.
      const reactors = db.prepare(
        'SELECT COUNT(DISTINCT user_id) AS n FROM reactions',
      ).get() as { n: number };
      expect(reactors.n).toBe(4);

      // Ordering by id and by created_at must agree, because the client does
      // both in different places. Inserting chronologically is what makes it so.
      const byId = db.prepare('SELECT created_at AS t FROM messages ORDER BY id').all() as { t: number }[];
      const sorted = [...byId].sort((a, b) => a.t - b.t);
      expect(byId).toEqual(sorted);
    } finally {
      db.close();
    }
  });

  it('copies the image fixtures into the upload directory and generates thumbnails', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.attachments).toBe(4);
    expect(counts.thumbnails).toBe(4);

    const db = open();
    try {
      const rows = db.prepare(
        'SELECT filename, thumbnail_filename AS thumb, width, height, mimetype FROM attachments',
      ).all() as { filename: string; thumb: string | null; width: number; height: number; mimetype: string }[];
      expect(rows).toHaveLength(4);
      for (const row of rows) {
        expect(row.mimetype).toBe('image/png');
        expect(row.width).toBe(1200);
        expect(row.height).toBe(800);
        expect(row.thumb).toBeTruthy();
        expect(existsSync(path.join(uploadDir, row.filename))).toBe(true);
        expect(existsSync(path.join(uploadDir, row.thumb!))).toBe(true);
      }
      // Nothing else is written into the upload directory.
      expect(readdirSync(uploadDir)).toHaveLength(8);
    } finally {
      db.close();
    }
  });

  it('inserts the three link embeds as rows, matching what the resolver would write', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.embeds).toBe(3);

    const db = open();
    try {
      const rows = db.prepare(
        'SELECT url, embed_type AS embedType, provider, embed_url AS embedUrl FROM embeds ORDER BY url',
      ).all() as { url: string; embedType: string; provider: string | null; embedUrl: string | null }[];
      expect(rows.map(r => [r.embedType, r.provider])).toEqual([
        ['generic', null],
        ['rich', 'spotify'],
        ['video', 'youtube'],
      ]);
      expect(rows[2]!.embedUrl).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\//);
      expect(rows[1]!.embedUrl).toMatch(/^https:\/\/open\.spotify\.com\/embed\/track\//);
      // Each embed hangs off a space message, never a DM message.
      const orphaned = db.prepare(
        'SELECT COUNT(*) AS n FROM embeds WHERE message_id IS NULL',
      ).get() as { n: number };
      expect(orphaned.n).toBe(0);
    } finally {
      db.close();
    }
  });

  it('creates two one-on-one DMs, one named group DM, a friendship and a pending request', async () => {
    const counts = await seedDatabase({ dbPath, uploadDir });
    expect(counts.dmChannels).toBe(3);
    expect(counts.dmMessages).toBe(32);
    expect(counts.friends).toBe(1);
    expect(counts.friendRequests).toBe(2);

    const db = open();
    try {
      const group = db.prepare('SELECT id, owner_id AS ownerId FROM dm_channels WHERE name = ?')
        .get('Weekend Plans') as { id: string; ownerId: string | null };
      expect(group.ownerId).not.toBeNull();
      const members = db.prepare('SELECT COUNT(*) AS n FROM dm_members WHERE dm_channel_id = ?')
        .get(group.id) as { n: number };
      expect(members.n).toBe(3);

      // A 1-on-1 DM is owner-less, which is what dm.ts writes and what the
      // group-versus-direct distinction in the client reads.
      const direct = db.prepare(
        'SELECT COUNT(*) AS n FROM dm_channels WHERE owner_id IS NULL',
      ).get() as { n: number };
      expect(direct.n).toBe(2);

      const pending = db.prepare(
        "SELECT COUNT(*) AS n FROM friend_requests WHERE status = 'pending'",
      ).get() as { n: number };
      expect(pending.n).toBe(1);
    } finally {
      db.close();
    }
  });

  it('resolves Guest and Crew permissions the way the server does', async () => {
    const dbPathForResolver = process.env.DB_PATH!;
    const uploadDirForResolver = process.env.UPLOAD_DIR!;
    await seedDatabase({ dbPath: dbPathForResolver, uploadDir: uploadDirForResolver });

    // Loaded here, not at the top: importing it evaluates config.ts, which
    // reads DB_PATH once and never again.
    const { computePermissions, PermissionBits } = await import('../src/utils/permissions.js');

    const reader = new Database(dbPathForResolver, { readonly: true });
    let orbitId: string;
    let generalId: string;
    let buildLogId: string;
    let aliceId: string;
    let bobId: string;
    try {
      orbitId = (reader.prepare('SELECT id FROM spaces WHERE name = ?').get('Orbit Station') as { id: string }).id;
      generalId = (reader.prepare('SELECT id FROM channels WHERE space_id = ? AND name = ?')
        .get(orbitId, 'general') as { id: string }).id;
      buildLogId = (reader.prepare('SELECT id FROM channels WHERE space_id = ? AND name = ?')
        .get(orbitId, 'build-log') as { id: string }).id;
      aliceId = (reader.prepare('SELECT id FROM users WHERE username = ?').get('seed_alice') as { id: string }).id;
      bobId = (reader.prepare('SELECT id FROM users WHERE username = ?').get('seed_bob') as { id: string }).id;
    } finally {
      reader.close();
    }

    const has = (bits: bigint, bit: bigint) => (bits & bit) === bit;

    // seed_bob is a Guest: reads #general, writes nothing.
    const bobInGeneral = computePermissions(bobId, orbitId, generalId);
    expect(has(bobInGeneral, PermissionBits.VIEW_CHANNEL)).toBe(true);
    expect(has(bobInGeneral, PermissionBits.READ_MESSAGE_HISTORY)).toBe(true);
    expect(has(bobInGeneral, PermissionBits.SEND_MESSAGES)).toBe(false);
    expect(has(bobInGeneral, PermissionBits.ADD_REACTIONS)).toBe(false);

    // The role-scoped override hides #build-log from Guests entirely.
    const bobInBuildLog = computePermissions(bobId, orbitId, buildLogId);
    expect(has(bobInBuildLog, PermissionBits.VIEW_CHANNEL)).toBe(false);

    // seed_alice is Crew: @everyone's read rights ORed with Crew's write rights.
    const aliceInGeneral = computePermissions(aliceId, orbitId, generalId);
    expect(has(aliceInGeneral, PermissionBits.VIEW_CHANNEL)).toBe(true);
    expect(has(aliceInGeneral, PermissionBits.SEND_MESSAGES)).toBe(true);
    expect(has(aliceInGeneral, PermissionBits.ADD_REACTIONS)).toBe(true);
    expect(has(computePermissions(aliceId, orbitId, buildLogId), PermissionBits.VIEW_CHANNEL)).toBe(true);
  });

  it('refuses to run on a database that already has users', async () => {
    await seedDatabase({ dbPath, uploadDir });
    await expect(seedDatabase({ dbPath, uploadDir })).rejects.toBeInstanceOf(DatabaseNotEmptyError);
  });

  it('produces identical message content on two independent runs', async () => {
    const first = await seedDatabase({ dbPath, uploadDir });

    const otherDir = mkdtempSync(path.join(tmpdir(), 'backspace-seed-'));
    try {
      const second = await seedDatabase({
        dbPath: path.join(otherDir, 'seed.db'),
        uploadDir: path.join(otherDir, 'uploads'),
      });
      expect(second).toEqual(first);

      const a = new Database(dbPath, { readonly: true });
      const b = new Database(path.join(otherDir, 'seed.db'), { readonly: true });
      try {
        const contentOf = (db: Database.Database) =>
          (db.prepare('SELECT content FROM messages ORDER BY created_at, id').all() as { content: string }[])
            .map(r => r.content);
        expect(contentOf(b)).toEqual(contentOf(a));
      } finally {
        a.close();
        b.close();
      }
    } finally {
      rmSync(otherDir, { recursive: true, force: true });
    }
  });
});
EOF
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `pnpm --filter @backspace/server exec vitest run scripts/seed-dev.test.ts`
Expected: FAIL, `Failed to resolve import "./seed-dev.js"`, zero tests collected.

- [ ] **Step 4: Write `packages/server/scripts/seed-dev.ts`**

```bash
cat > packages/server/scripts/seed-dev.ts <<'EOF'
/**
 * Deterministic development seed.
 *
 * Every screenshot the mobile run judges, every Playwright fixture and every
 * phone handoff signs into a database produced here, so the content has to be
 * the same on every machine and on every run. That is why nothing is scraped
 * (the three link embeds are written as rows, exactly as embedResolver.ts would
 * have written them) and why the pseudo-random choices come from a fixed seed.
 *
 * Timestamps are the one thing that moves: they are anchored to the start of
 * the current UTC day, so a screenshot taken today says "yesterday" rather than
 * "eight months ago". Content, ids-per-position and counts do not move.
 *
 * Run:
 *   DB_PATH=/tmp/seed.db UPLOAD_DIR=/tmp/seed-uploads pnpm --filter @backspace/server seed
 *
 * It refuses to touch a database that already has users.
 */
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
// NOT from '@backspace/shared': that package's root export is types.ts only.
// The permission helpers live behind an explicit subpath, which is how
// packages/server/src/utils/permissions.ts imports them too.
import {
  DEFAULT_EVERYONE_PERMISSIONS,
  PermissionBits,
  permissionsToString,
} from '@backspace/shared/src/permissions.js';
import * as schema from '../src/db/schema.js';
import { ensureDefaults } from '../src/db/migrate.js';
import { setWorkerId, generateSnowflake } from '../src/utils/snowflake.js';
import { generateThumbnail } from '../src/utils/thumbnail.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_ROOT = path.resolve(HERE, '..');
const MIGRATIONS_FOLDER = path.join(SERVER_ROOT, 'drizzle');
const ASSETS_DIR = path.join(HERE, 'seed-assets');

export interface SeedAccount {
  username: string;
  password: string;
  displayName: string;
  avatarColor: string;
  bio: string;
}

/** Fixed so flows can log in without parsing output. Master plan I7. */
export const SEED_ACCOUNTS: readonly SeedAccount[] = [
  { username: 'seed_admin', password: 'seed-admin-pass-2026', displayName: 'Seed Admin', avatarColor: 'mint', bio: 'Keeps the lights on.' },
  { username: 'seed_alice', password: 'seed-alice-pass-2026', displayName: 'Alice', avatarColor: 'lavender', bio: 'Builds things and writes them down.' },
  { username: 'seed_bob', password: 'seed-bob-pass-2026', displayName: 'Bob', avatarColor: 'sky', bio: 'Here for the voice channels.' },
  { username: 'seed_carol', password: 'seed-carol-pass-2026', displayName: 'Carol', avatarColor: 'amber', bio: 'Runs the guild.' },
] as const;

export interface SeedCounts {
  users: number;
  spaces: number;
  categories: number;
  channels: number;
  roles: number;
  messages: number;
  reactions: number;
  attachments: number;
  thumbnails: number;
  embeds: number;
  dmChannels: number;
  dmMessages: number;
  friends: number;
  friendRequests: number;
  readStates: number;
}

export class DatabaseNotEmptyError extends Error {
  constructor(dbPath: string, userCount: number) {
    super(
      `Refusing to seed ${dbPath}: it already holds ${userCount} user row(s). ` +
      'The seed is only ever run against an empty database. Delete the file and run again.',
    );
    this.name = 'DatabaseNotEmptyError';
  }
}

/**
 * config.ts throws at import time when JWT_SECRET is missing or shorter than 32
 * characters, and utils/auth.ts (which owns the bcrypt helper the register route
 * uses) imports it. The seed does not sign anything, so a placeholder is enough;
 * it is only ever set when the environment has nothing usable.
 */
function ensureJwtSecretForConfig(): void {
  const existing = process.env.JWT_SECRET;
  if (!existing || existing.length < 32) {
    process.env.JWT_SECRET = 'backspace-seed-dev-placeholder-not-a-credential';
  }
}

/**
 * mulberry32. A named, fixed-seed generator rather than Math.random, because
 * "identical content on every run" is a property the test asserts.
 */
function makeRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, items: readonly T[]): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('pick called with an empty list');
  return item;
}

const REACTION_EMOJI = ['👍', '🎉', '🚀', '👀', '❤️', '😄', '🔥', '🙏'] as const;
/** Kept out of REACTION_EMOJI so a guaranteed reaction can never duplicate a sampled one. */
const GUARANTEED_EMOJI = '🙌';

const SENTENCES = [
  'Pushed the fix, the build is green again.',
  'That matches what I saw on the emulator this morning.',
  'Anyone else getting a cold start on the first connect?',
  'Screenshot attached, the header overlaps at 360 pixels.',
  'Rebased on main, nothing conflicted.',
  'The thumbnail pipeline is doing the right thing now.',
  'I moved the voice test to the evening so the runner is free.',
  'Reading the spec again, section three answers this.',
  'Good catch, that was a stale cache on my side.',
  'Two rounds of review and it still reads clean.',
  'Let us keep the composer pinned above the keyboard.',
  'I will take the settings drill-down if nobody has it.',
  'The lock reclaimed a dead holder, exactly as intended.',
  'Down to one failing suite, and it is environmental.',
  'Calling it here, back tomorrow.',
  'Added a test for the retry path.',
  'The pastel accents read much better on the dark surface.',
  'Merged. Thanks for the quick turnaround.',
  'Voice held up for the full five minutes in the background.',
  'Renamed the channel so it matches the category.',
] as const;

const GREETINGS = [
  'Welcome aboard. Start in #general and say hello.',
  'House rules: be kind, keep it on topic, use threads for long detours.',
  'Voice channels are open to everyone. Lounge is the casual one.',
  'If something is broken, post in #build-log with what you ran.',
] as const;

interface UserRow { id: string; username: string; displayName: string }

interface ChannelPlan {
  key: string;
  name: string;
  type: 'text' | 'voice';
  category: string;
  topic: string | null;
  messages: number;
  /** Restricts authorship to these usernames. Defaults to every space member. */
  authors?: string[];
}

interface SpacePlan {
  key: string;
  name: string;
  description: string;
  visibility: 'public' | 'request' | 'private';
  inviteCode: string;
  members: string[];
  categories: { key: string; name: string }[];
  channels: ChannelPlan[];
}

const SPACE_PLANS: readonly SpacePlan[] = [
  {
    key: 'orbit',
    name: 'Orbit Station',
    description: 'The main crew space. Builds, voice and everything in between.',
    visibility: 'public',
    inviteCode: 'orbitstn',
    members: ['seed_admin', 'seed_alice', 'seed_bob'],
    categories: [
      { key: 'general', name: 'general' },
      { key: 'projects', name: 'projects' },
      { key: 'voice', name: 'voice' },
    ],
    channels: [
      { key: 'welcome', name: 'welcome', type: 'text', category: 'general', topic: 'Start here', messages: 12 },
      { key: 'general', name: 'general', type: 'text', category: 'general', topic: 'Anything and everything', messages: 90 },
      { key: 'random', name: 'random', type: 'text', category: 'general', topic: 'Off topic', messages: 48 },
      // seed_bob holds the Guest role and a channel override hides this
      // channel from Guests, so he cannot be one of its authors.
      { key: 'build-log', name: 'build-log', type: 'text', category: 'projects', topic: 'What landed today', messages: 26, authors: ['seed_admin', 'seed_alice'] },
      { key: 'lounge', name: 'Lounge', type: 'voice', category: 'voice', topic: null, messages: 0 },
      { key: 'focus', name: 'Focus Room', type: 'voice', category: 'voice', topic: null, messages: 0 },
    ],
  },
  {
    key: 'kobold',
    name: 'Kobold Guild',
    description: 'Small guild space. Quests on Fridays.',
    visibility: 'request',
    inviteCode: 'koboldgd',
    members: ['seed_admin', 'seed_alice', 'seed_carol'],
    categories: [{ key: 'guild', name: 'guild' }],
    channels: [
      { key: 'tavern', name: 'tavern', type: 'text', category: 'guild', topic: 'The common room', messages: 18 },
      { key: 'quests', name: 'quests', type: 'text', category: 'guild', topic: 'Open and closed quests', messages: 10 },
      { key: 'campfire', name: 'Campfire', type: 'voice', category: 'guild', topic: null, messages: 0 },
    ],
  },
] as const;

interface AttachmentPlan { channelKey: string; messageIndex: number; file: string; caption: string }

const ATTACHMENT_PLANS: readonly AttachmentPlan[] = [
  { channelKey: 'general', messageIndex: 14, file: 'orbit-station.png', caption: 'Station layout as it stands.' },
  { channelKey: 'general', messageIndex: 61, file: 'lounge-snapshot.png', caption: 'Lounge at peak hours.' },
  { channelKey: 'build-log', messageIndex: 9, file: 'build-log-chart.png', caption: 'Build times for the week.' },
  { channelKey: 'tavern', messageIndex: 5, file: 'kobold-map.png', caption: 'The map, finally readable.' },
] as const;

interface EmbedPlan {
  channelKey: string;
  messageIndex: number;
  url: string;
  embedType: 'generic' | 'video' | 'image' | 'audio' | 'rich';
  provider: 'youtube' | 'vimeo' | 'spotify' | null;
  embedUrl: string | null;
  title: string;
  description: string;
  image: string | null;
  width: number | null;
  height: number | null;
}

/**
 * Fixed rows rather than a live fetch. The shapes match what
 * utils/embedClassifier.ts produces for these three hosts, so the client
 * renders them through exactly the same branches as a scraped embed.
 */
const EMBED_PLANS: readonly EmbedPlan[] = [
  {
    channelKey: 'general',
    messageIndex: 33,
    url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
    embedType: 'video',
    provider: 'youtube',
    embedUrl: 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ',
    title: 'Big Buck Bunny',
    description: 'The open movie the project uses for video fixtures.',
    image: 'https://i.ytimg.com/vi/aqz-KE-bpKQ/hqdefault.jpg',
    width: 1280,
    height: 720,
  },
  {
    channelKey: 'random',
    messageIndex: 20,
    url: 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    embedType: 'rich',
    provider: 'spotify',
    embedUrl: 'https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT',
    title: 'Never Gonna Give You Up',
    description: 'Rick Astley',
    image: null,
    width: null,
    height: null,
  },
  {
    channelKey: 'build-log',
    messageIndex: 17,
    url: 'https://backspacechat.com/',
    embedType: 'generic',
    provider: null,
    embedUrl: null,
    title: 'Backspace',
    description: 'Open, self-hosted communication platform.',
    image: null,
    width: null,
    height: null,
  },
] as const;

/** Start of the current UTC day, in milliseconds. */
function startOfUtcDay(): number {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
}

export async function seedDatabase(options: { dbPath: string; uploadDir: string }): Promise<SeedCounts> {
  ensureJwtSecretForConfig();
  // Dynamic, because utils/auth.ts imports config.ts, which reads the
  // environment at module-evaluation time; a static import would be hoisted
  // above the call above.
  const { hashPassword } = await import('../src/utils/auth.js');

  const { dbPath, uploadDir } = options;
  mkdirSync(path.dirname(dbPath), { recursive: true });
  mkdirSync(uploadDir, { recursive: true });

  const sqlite = new Database(dbPath);
  try {
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');

    const db = drizzle(sqlite, { schema });
    migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
    ensureDefaults(sqlite);

    const existing = sqlite.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
    if (existing.n > 0) throw new DatabaseNotEmptyError(dbPath, existing.n);

    const workerRow = sqlite.prepare('SELECT worker_id AS workerId FROM instance_settings WHERE id = 1')
      .get() as { workerId: number | null } | undefined;
    if (!workerRow || workerRow.workerId === null) {
      throw new Error('instance_settings.worker_id is missing after ensureDefaults');
    }
    setWorkerId(workerRow.workerId);

    sqlite.prepare('UPDATE instance_settings SET instance_name = ?, updated_at = ? WHERE id = 1')
      .run('Backspace Seed', Date.now());

    const random = makeRandom(0x5eed2026);
    const dayStart = startOfUtcDay();
    const counts: SeedCounts = {
      users: 0, spaces: 0, categories: 0, channels: 0, roles: 0,
      messages: 0, reactions: 0, attachments: 0, thumbnails: 0, embeds: 0,
      dmChannels: 0, dmMessages: 0, friends: 0, friendRequests: 0, readStates: 0,
    };

    // ── Users ────────────────────────────────────────────────────────────
    // Hashed outside the transaction: bcrypt is async and better-sqlite3
    // transactions are synchronous.
    const hashes = new Map<string, string>();
    for (const account of SEED_ACCOUNTS) {
      hashes.set(account.username, await hashPassword(account.password));
    }

    const users = new Map<string, UserRow>();
    const userCreatedAt = dayStart - 40 * 86_400_000;
    db.transaction((tx) => {
      SEED_ACCOUNTS.forEach((account, index) => {
        const id = generateSnowflake();
        tx.insert(schema.users).values({
          id,
          username: account.username,
          displayName: account.displayName,
          passwordHash: hashes.get(account.username)!,
          avatarColor: account.avatarColor,
          bio: account.bio,
          status: 'offline',
          isAdmin: account.username === 'seed_admin' ? 1 : 0,
          discoverable: 1,
          createdAt: userCreatedAt + index * 60_000,
        }).run();
        users.set(account.username, { id, username: account.username, displayName: account.displayName });
        counts.users += 1;
      });
    })();

    // ── Spaces, categories, channels, roles, membership ──────────────────
    const spaceIds = new Map<string, string>();
    const categoryIds = new Map<string, string>();
    const channelIds = new Map<string, string>();
    const channelSpace = new Map<string, string>();
    const roleIds = new Map<string, string>();
    const spaceCreatedAt = dayStart - 30 * 86_400_000;

    db.transaction((tx) => {
      for (const plan of SPACE_PLANS) {
        const spaceId = generateSnowflake();
        spaceIds.set(plan.key, spaceId);
        tx.insert(schema.spaces).values({
          id: spaceId,
          name: plan.name,
          ownerId: users.get('seed_admin')!.id,
          inviteCode: plan.inviteCode,
          visibility: plan.visibility,
          description: plan.description,
          avatarColor: plan.key === 'orbit' ? 'mint' : 'amber',
          createdAt: spaceCreatedAt,
        }).run();
        counts.spaces += 1;

        // @everyone is keyed by the space id, matching routes/spaces.ts.
        //
        // Resolution starts from @everyone and ORs the assigned roles; it never
        // subtracts (packages/server/src/utils/permissions.ts). So a space that
        // wants a read-only tier has to put the floor in @everyone and the
        // extra rights in a role, not the other way round. Orbit Station does
        // exactly that: @everyone can view and read history and nothing else,
        // Crew adds the writing rights, and Guest adds nothing. Kobold Guild
        // keeps the product default so a flow can send there without a role.
        tx.insert(schema.roles).values({
          id: spaceId,
          spaceId,
          name: '@everyone',
          color: '#b9bbbe',
          position: 0,
          permissions: permissionsToString(
            plan.key === 'orbit'
              ? PermissionBits.VIEW_CHANNEL | PermissionBits.READ_MESSAGE_HISTORY
              : DEFAULT_EVERYONE_PERMISSIONS,
          ),
          createdAt: spaceCreatedAt,
        }).run();
        counts.roles += 1;

        plan.categories.forEach((category, index) => {
          const categoryId = generateSnowflake();
          categoryIds.set(`${plan.key}/${category.key}`, categoryId);
          tx.insert(schema.channelCategories).values({
            id: categoryId,
            spaceId,
            name: category.name,
            position: index,
            createdAt: spaceCreatedAt,
          }).run();
          counts.categories += 1;
        });

        let textPosition = 0;
        let voicePosition = 0;
        for (const channel of plan.channels) {
          const channelId = generateSnowflake();
          channelIds.set(channel.key, channelId);
          channelSpace.set(channel.key, spaceId);
          tx.insert(schema.channels).values({
            id: channelId,
            spaceId,
            name: channel.name,
            type: channel.type,
            topic: channel.topic,
            position: channel.type === 'text' ? textPosition++ : voicePosition++,
            categoryId: categoryIds.get(`${plan.key}/${channel.category}`)!,
            createdAt: spaceCreatedAt,
          }).run();
          counts.channels += 1;
        }

        for (const username of plan.members) {
          tx.insert(schema.spaceMembers).values({
            spaceId,
            userId: users.get(username)!.id,
            joinedAt: spaceCreatedAt + 3_600_000,
          }).run();
        }
      }

      // Orbit Station's two extra roles.
      const orbitId = spaceIds.get('orbit')!;
      const crewId = generateSnowflake();
      tx.insert(schema.roles).values({
        id: crewId,
        spaceId: orbitId,
        name: 'Crew',
        color: '#8fd9c0',
        position: 2,
        // Only what Crew ADDS on top of @everyone. View and history already
        // come from there, and repeating them would hide the fact that this
        // role is what makes the difference between reading and writing.
        permissions: permissionsToString(
          PermissionBits.SEND_MESSAGES | PermissionBits.ADD_REACTIONS |
          PermissionBits.ATTACH_FILES | PermissionBits.CONNECT | PermissionBits.SPEAK,
        ),
        createdAt: spaceCreatedAt,
      }).run();
      roleIds.set('crew', crewId);
      counts.roles += 1;

      const guestId = generateSnowflake();
      tx.insert(schema.roles).values({
        id: guestId,
        spaceId: orbitId,
        name: 'Guest',
        color: '#c3b0e8',
        position: 1,
        // Adds nothing. Its whole effect is the channel override below: a Guest
        // reads what @everyone reads, writes nothing, and cannot see #build-log.
        // A role that granted a subset of @everyone would have no effect at all,
        // because resolution only ever ORs.
        permissions: permissionsToString(0n),
        createdAt: spaceCreatedAt,
      }).run();
      roleIds.set('guest', guestId);
      counts.roles += 1;

      tx.insert(schema.memberRoles).values({
        spaceId: orbitId,
        userId: users.get('seed_alice')!.id,
        roleId: crewId,
      }).run();
      // seed_bob is a Guest. His messages in #welcome, #general and #random are
      // history from before the demotion, which is what a real instance looks
      // like; he authors nothing in #build-log, which he cannot see.
      tx.insert(schema.memberRoles).values({
        spaceId: orbitId,
        userId: users.get('seed_bob')!.id,
        roleId: guestId,
      }).run();

      // Guest cannot see #build-log. allow and deny are decimal strings of a
      // bigint, which is how permissions.ts stores every bitfield.
      tx.insert(schema.channelOverrides).values({
        channelId: channelIds.get('build-log')!,
        targetType: 'role',
        targetId: guestId,
        allow: '0',
        deny: permissionsToString(PermissionBits.VIEW_CHANNEL),
      }).run();
    })();

    // ── Messages ─────────────────────────────────────────────────────────
    interface PlacedMessage { id: string; channelKey: string; index: number; authorId: string; createdAt: number }
    const placed: PlacedMessage[] = [];
    const attachmentByChannel = new Map<string, AttachmentPlan[]>();
    for (const plan of ATTACHMENT_PLANS) {
      const list = attachmentByChannel.get(plan.channelKey) ?? [];
      list.push(plan);
      attachmentByChannel.set(plan.channelKey, list);
    }
    const embedByChannel = new Map<string, EmbedPlan[]>();
    for (const plan of EMBED_PLANS) {
      const list = embedByChannel.get(plan.channelKey) ?? [];
      list.push(plan);
      embedByChannel.set(plan.channelKey, list);
    }

    // One clock for the whole seed so ids and created_at rise together; the
    // client sorts by each in different places and they must agree.
    let clock = dayStart - 21 * 86_400_000;

    db.transaction((tx) => {
      for (const spacePlan of SPACE_PLANS) {
        const authors = spacePlan.members.map(username => users.get(username)!);
        for (const channel of spacePlan.channels) {
          if (channel.type !== 'text' || channel.messages === 0) continue;
          const channelId = channelIds.get(channel.key)!;
          const channelAuthors = channel.authors
            ? channel.authors.map(username => users.get(username)!)
            : authors;
          const inChannel: PlacedMessage[] = [];
          const attachments = attachmentByChannel.get(channel.key) ?? [];
          const embeds = embedByChannel.get(channel.key) ?? [];

          for (let index = 0; index < channel.messages; index++) {
            const author = pick(random, channelAuthors);
            clock += 60_000 + Math.floor(random() * 3_600_000);

            let content: string;
            const attachment = attachments.find(a => a.messageIndex === index);
            const embed = embeds.find(e => e.messageIndex === index);
            if (channel.key === 'welcome' && index < GREETINGS.length) {
              content = GREETINGS[index]!;
            } else if (attachment) {
              content = attachment.caption;
            } else if (embed) {
              content = `Worth a look: ${embed.url}`;
            } else {
              content = pick(random, SENTENCES);
            }

            // Every seventh message answers an earlier one in the same channel.
            const replyTo = index >= 7 && index % 7 === 0 && inChannel.length > 0
              ? inChannel[Math.floor(random() * inChannel.length)]!
              : null;

            const id = generateSnowflake();
            tx.insert(schema.messages).values({
              id,
              channelId,
              userId: author.id,
              replyToId: replyTo?.id ?? null,
              content,
              createdAt: clock,
            }).run();
            counts.messages += 1;

            const record: PlacedMessage = { id, channelKey: channel.key, index, authorId: author.id, createdAt: clock };
            inChannel.push(record);
            placed.push(record);

            // Reactions on roughly one message in four, from a member of the
            // space so the reaction is one the permission model allows.
            if (random() < 0.25) {
              const reactors = channelAuthors.filter(u => u.id !== author.id);
              const reactor = pick(random, reactors.length > 0 ? reactors : channelAuthors);
              tx.insert(schema.reactions).values({
                id: generateSnowflake(),
                messageId: id,
                userId: reactor.id,
                emoji: pick(random, REACTION_EMOJI),
                createdAt: clock + 30_000,
              }).run();
              counts.reactions += 1;
            }
          }
        }
      }

      // Carol is only in Kobold Guild, so guarantee her a reaction there rather
      // than relying on the sampling above: the test asserts four distinct
      // reactors and a flaky fixture is worse than an explicit one.
      const tavernFirst = placed.find(m => m.channelKey === 'tavern');
      if (!tavernFirst) throw new Error('no message was placed in #tavern');
      for (const username of ['seed_admin', 'seed_alice', 'seed_bob', 'seed_carol']) {
        const user = users.get(username)!;
        // Carol is not in Orbit Station, so hers has to land in #tavern.
        const target = username === 'seed_carol'
          ? tavernFirst
          : placed.find(m => m.channelKey === 'general' && m.authorId !== user.id)!;
        tx.insert(schema.reactions).values({
          id: generateSnowflake(),
          messageId: target.id,
          userId: user.id,
          emoji: GUARANTEED_EMOJI,
          createdAt: target.createdAt + 45_000,
        }).run();
        counts.reactions += 1;
      }

      // Embeds, written exactly as embedResolver.ts writes them.
      for (const plan of EMBED_PLANS) {
        const target = placed.find(m => m.channelKey === plan.channelKey && m.index === plan.messageIndex);
        if (!target) throw new Error(`embed target ${plan.channelKey}#${plan.messageIndex} was not placed`);
        tx.insert(schema.embeds).values({
          id: generateSnowflake(),
          messageId: target.id,
          dmMessageId: null,
          url: plan.url,
          embedType: plan.embedType,
          provider: plan.provider,
          title: plan.title,
          description: plan.description,
          image: plan.image,
          embedUrl: plan.embedUrl,
          width: plan.width,
          height: plan.height,
          color: null,
          createdAt: target.createdAt,
        }).run();
        counts.embeds += 1;
      }
    })();

    // ── Attachments ──────────────────────────────────────────────────────
    // Outside the transaction: generateThumbnail is async, and the files have to
    // land before the rows point at them.
    for (const plan of ATTACHMENT_PLANS) {
      const target = placed.find(m => m.channelKey === plan.channelKey && m.index === plan.messageIndex);
      if (!target) throw new Error(`attachment target ${plan.channelKey}#${plan.messageIndex} was not placed`);

      const attachmentId = generateSnowflake();
      const filename = `${attachmentId}.png`;
      const source = path.join(ASSETS_DIR, plan.file);
      const destination = path.join(uploadDir, filename);
      copyFileSync(source, destination);

      const thumbnail = await generateThumbnail(destination, 'image/png', uploadDir);
      if (!thumbnail) {
        throw new Error(
          `generateThumbnail returned null for ${plan.file}. The fixtures must be wider than 800 pixels; ` +
          'regenerate them with node packages/server/scripts/seed-assets/generate.mjs',
        );
      }
      counts.thumbnails += 1;

      db.insert(schema.attachments).values({
        id: attachmentId,
        messageId: target.id,
        dmMessageId: null,
        uploaderId: target.authorId,
        filename,
        originalName: plan.file,
        mimetype: 'image/png',
        size: readFileSync(source).byteLength,
        thumbnailFilename: thumbnail,
        width: 1200,
        height: 800,
        duration: null,
        playable: null,
        sourceUrl: null,
        federationStatus: null,
        federationMeta: null,
        createdAt: target.createdAt,
      }).run();
      counts.attachments += 1;
    }

    // ── DMs, friendship and read states ──────────────────────────────────
    const alice = users.get('seed_alice')!;
    const bob = users.get('seed_bob')!;
    const admin = users.get('seed_admin')!;
    const carol = users.get('seed_carol')!;

    const DM_PLANS: { name: string | null; owner: UserRow | null; members: UserRow[]; messages: number }[] = [
      { name: null, owner: null, members: [alice, bob], messages: 14 },
      { name: null, owner: null, members: [alice, admin], messages: 8 },
      { name: 'Weekend Plans', owner: alice, members: [alice, bob, admin], messages: 10 },
    ];

    db.transaction((tx) => {
      for (const plan of DM_PLANS) {
        const dmChannelId = generateSnowflake();
        // federatedId stays null: every seeded account is local, which is the
        // same condition routes/dm.ts checks before computing one.
        tx.insert(schema.dmChannels).values({
          id: dmChannelId,
          ownerId: plan.owner?.id ?? null,
          federatedId: null,
          name: plan.name,
          createdAt: dayStart - 14 * 86_400_000,
          metadataUpdatedAt: plan.name ? dayStart - 14 * 86_400_000 : 0,
        }).run();
        counts.dmChannels += 1;

        for (const member of plan.members) {
          tx.insert(schema.dmMembers).values({
            dmChannelId,
            userId: member.id,
            closed: 0,
          }).run();
        }

        for (let index = 0; index < plan.messages; index++) {
          clock += 120_000 + Math.floor(random() * 1_800_000);
          const author = plan.members[index % plan.members.length]!;
          tx.insert(schema.dmMessages).values({
            id: generateSnowflake(),
            dmChannelId,
            userId: author.id,
            content: pick(random, SENTENCES),
            type: 'user',
            createdAt: clock,
          }).run();
          counts.dmMessages += 1;
        }
      }

      // One friendship row, in one direction, exactly as routes/social.ts writes
      // it on accept; queries read both directions.
      tx.insert(schema.friends).values({
        userId: alice.id,
        friendId: bob.id,
        createdAt: dayStart - 20 * 86_400_000,
      }).run();
      counts.friends += 1;

      tx.insert(schema.friendRequests).values({
        id: generateSnowflake(),
        fromId: alice.id,
        toId: bob.id,
        status: 'accepted',
        createdAt: dayStart - 21 * 86_400_000,
      }).run();
      counts.friendRequests += 1;

      tx.insert(schema.friendRequests).values({
        id: generateSnowflake(),
        fromId: bob.id,
        toId: carol.id,
        status: 'pending',
        createdAt: dayStart - 2 * 86_400_000,
      }).run();
      counts.friendRequests += 1;

      // Alice has read #welcome and #general and not the rest, so the unread
      // dots the rubric looks for are actually visible on a fresh login.
      for (const channelKey of ['welcome', 'general']) {
        const last = [...placed].reverse().find(m => m.channelKey === channelKey);
        if (!last) continue;
        tx.insert(schema.readStates).values({
          userId: alice.id,
          channelId: channelIds.get(channelKey)!,
          lastReadMessageId: last.id,
          updatedAt: last.createdAt,
        }).run();
        counts.readStates += 1;
      }
    })();

    // A WAL checkpoint so the file a fixture copies or a test reads is complete.
    sqlite.pragma('wal_checkpoint(TRUNCATE)');
    return counts;
  } finally {
    sqlite.close();
  }
}

/** True when this module was started directly rather than imported. */
function runAsScript(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && path.resolve(entry) === fileURLToPath(import.meta.url);
}

if (runAsScript()) {
  const dbPath = process.env.DB_PATH ?? path.resolve(SERVER_ROOT, '../../data/backspace.db');
  const uploadDir = process.env.UPLOAD_DIR ?? path.resolve(SERVER_ROOT, '../../data/uploads');
  seedDatabase({ dbPath, uploadDir })
    .then((counts) => {
      console.log(`Seeded ${dbPath}`);
      console.log(`Uploads in ${uploadDir}`);
      console.log('');
      console.log('Accounts:');
      for (const account of SEED_ACCOUNTS) {
        console.log(`  ${account.username.padEnd(12)} ${account.password}`);
      }
      console.log('');
      for (const [key, value] of Object.entries(counts)) {
        console.log(`  ${key.padEnd(16)} ${value}`);
      }
    })
    .catch((err: unknown) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
EOF
```

- [ ] **Step 5: Add the `seed` script and the scripts typecheck**

`packages/server/tsconfig.json` includes only `src/**/*` with `rootDir: ./src`, so nothing under `scripts/` is typechecked today. Add a second project the way `tsconfig.e2e.json` already does for `test/`, and chain it into the package's `typecheck` so the root `pnpm typecheck` covers it.

```bash
cat > packages/server/tsconfig.scripts.json <<'EOF'
{
  // Type-checks packages/server/scripts/, which the main tsconfig cannot: it
  // sets rootDir to ./src because that is what `pnpm build` emits, and a file
  // outside rootDir is a hard error. Same pattern as tsconfig.e2e.json.
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "noEmit": true,
    "rootDir": "."
  },
  "include": ["src/**/*", "scripts/**/*"]
}
EOF
```

Then edit `packages/server/package.json`:

```json
    "build": "tsc",
    "typecheck": "tsc --noEmit && tsc -p tsconfig.scripts.json --noEmit",
    "typecheck:e2e": "tsc -p tsconfig.e2e.json --noEmit",
    "seed": "tsx scripts/seed-dev.ts",
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `pnpm --filter @backspace/server exec vitest run scripts/seed-dev.test.ts`
Expected: PASS, 9 tests passed.

- [ ] **Step 7: Run the seed once by hand and read the output**

```bash
rm -rf /tmp/backspace-seed-check
DB_PATH=/tmp/backspace-seed-check/seed.db UPLOAD_DIR=/tmp/backspace-seed-check/uploads \
  pnpm --filter @backspace/server seed
```

Expected: the four accounts with their passwords, then the counts, with `messages 204`, `attachments 4`, `thumbnails 4`, `embeds 3`, `dmChannels 3`, `dmMessages 32`.

Then prove the refusal:

```bash
DB_PATH=/tmp/backspace-seed-check/seed.db UPLOAD_DIR=/tmp/backspace-seed-check/uploads \
  pnpm --filter @backspace/server seed
echo "exit $?"
```

Expected: `Refusing to seed /tmp/backspace-seed-check/seed.db: it already holds 4 user row(s).` and `exit 1`.

- [ ] **Step 8: Run the root typecheck and the full server suite**

Run: `pnpm typecheck`
Expected: PASS, ending with `i18n check: no findings.`

Run: `pnpm --filter @backspace/server test`
Expected: PASS, every suite green, including the eight new ones.

- [ ] **Step 9: Document the seed in `docs/systems/database.md`**

Append a section after the table inventory:

```markdown
## Development seed

`packages/server/scripts/seed-dev.ts`, run as `pnpm --filter @backspace/server seed`
with `DB_PATH` and `UPLOAD_DIR` pointing at the target instance, fills an empty
database with a fixed fixture: four accounts (`seed_admin`, `seed_alice`,
`seed_bob`, `seed_carol`), two spaces with categories, text and voice channels,
three roles plus `@everyone` and one channel override, 204 messages with replies
and reactions, four image attachments with generated thumbnails, three link
embeds written as rows rather than scraped, two one-on-one DMs, one group DM and
one pending friend request. It refuses to run against a database that already
holds a user row.

It writes through Drizzle directly, but every row matches what the routes would
have written: `@everyone` is keyed by the space id, permission bitfields are
decimal strings, one-on-one DM channels carry a null `owner_id`, friendship is a
single row in one direction, and embed rows carry the classifier's `embed_type`,
`provider` and `embed_url`. Message content is byte-identical on every run;
timestamps are anchored to the start of the current UTC day so relative labels
in screenshots stay stable.

The role tiers are shaped the way resolution can actually produce them. Because
`computePermissions` starts from `@everyone` and ORs the assigned roles, never
subtracting, Orbit Station's `@everyone` carries only `VIEW_CHANNEL` and
`READ_MESSAGE_HISTORY`, `Crew` adds the writing rights, and `Guest` adds
nothing, so a Guest reads and does not write. A role-scoped channel override on
`#build-log` denies `VIEW_CHANNEL` to `Guest`, which is what hides the channel.
`seed_alice` holds `Crew` and `seed_bob` holds `Guest`; bob's older messages in
the other channels are history from before the demotion. Kobold Guild keeps the
product default in its `@everyone` so a flow can post there without a role.
```

- [ ] **Step 10: Commit**

```bash
git add packages/server/scripts packages/server/tsconfig.scripts.json \
        packages/server/package.json docs/systems/database.md
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "feat(server): add a deterministic development seed" -m \
"Every screenshot the mobile run judges, the Playwright fixture and the phone
handoffs all sign into the same fixture, so it has to be the same everywhere.
The seed writes through Drizzle but produces rows the running server accepts:
the same bcrypt helper as the register route, the @everyone role keyed by the
space id, permission bitfields as decimal strings, owner-less one-on-one DM
channels, and embed rows shaped the way the classifier shapes them.

The image fixtures are generated by a script rather than hand-written, and they
are wider than the thumbnail threshold so seeding exercises the real sharp path.
scripts/ was outside every tsconfig, so it gets one, chained into the package
typecheck."
```

---

### Task 4: Playwright on two mobile projects, against a seeded instance

**After:** task 3.

**Files:**
- Create: `packages/web/playwright.config.ts`
- Create: `packages/web/tsconfig.e2e.json`
- Create: `packages/web/e2e/fixtures/instance.ts`
- Create: `packages/web/e2e/smoke.spec.ts`
- Modify: `packages/web/package.json` (add `@playwright/test` and `@types/node`, replace `e2e:identity-deletion` with `e2e`, extend `typecheck`)
- Modify: `packages/web/tsconfig.json` (pin `types` so the new `@types/node` does not leak into `src`)
- Modify: `packages/web/vite.config.ts` (exclude `e2e/**` from vitest's default include)
- Modify: `pnpm-lock.yaml` (from the dependency add)
- Modify: `.gitignore` (ignore the Playwright artifacts directory)

**Do not touch `flatpak/node-sources.json`.** See "Corrections to the master plan", point 1: the committed file belongs to the pinned release, `.github/workflows/flatpak.yml` regenerates `flatpak/node-sources.ci.json` from the working-tree lockfile on every run, and the generator only exists inside a Linux Flatpak SDK that this machine cannot run.

**Interfaces:**
- Consumes: `pnpm --filter @backspace/server seed`, `DB_PATH` and `UPLOAD_DIR` from task 3.
- Produces:

```ts
// packages/web/e2e/fixtures/instance.ts
export interface SeededInstance {
  origin: string;      // 'http://127.0.0.1:<port>'
  port: number;
  dbPath: string;
  uploadDir: string;
  logPath: string;
}
// `instance` is a WORKER fixture, so it belongs in the second type parameter,
// which is where the implementation puts it too:
//   base.extend<Record<string, never>, { instance: SeededInstance }>(...)
export const test: import('@playwright/test').TestType<
  import('@playwright/test').PlaywrightTestArgs
    & import('@playwright/test').PlaywrightTestOptions,
  import('@playwright/test').PlaywrightWorkerArgs
    & import('@playwright/test').PlaywrightWorkerOptions
    & { instance: SeededInstance }
>;
export { expect } from '@playwright/test';
```

  - `instance` is worker scoped: one seeded server per Playwright worker, torn down with its run directory when the worker ends.
  - Projects `mobile-android` (`devices['Pixel 7']`, Chromium) and `mobile-ios` (`devices['iPhone 15']`, WebKit).
  - Command: `pnpm --filter @backspace/web e2e`.

- [ ] **Step 1: Add the dependencies and warm the store**

Justification for the task result: `@playwright/test` (Apache-2.0) is the browser harness the whole run's screen gate depends on; `@types/node` (MIT) is needed because the fixture boots a child process and the web package carries no node types today.

```bash
pnpm --filter @backspace/web add -D @playwright/test@^1.63.0 @types/node@^20.19.43
pnpm --filter @backspace/web exec playwright install chromium webkit
pnpm --filter @backspace/web exec node -e "const {devices}=require('@playwright/test'); const want=['Pixel 7','iPhone 15']; for (const d of want) { if (!devices[d]) { console.error('missing device descriptor: '+d); process.exit(1); } } console.log('device descriptors present:', want.join(', '));"
```

Expected: the last command prints `device descriptors present: Pixel 7, iPhone 15`. If a descriptor is missing, list the available ones with `Object.keys(devices)` and pin the nearest Pixel and iPhone instead, recording the substitution in `RUN.md`.

- [ ] **Step 2: Write the failing smoke spec**

```bash
mkdir -p packages/web/e2e/fixtures
cat > packages/web/e2e/smoke.spec.ts <<'EOF'
import { test, expect } from './fixtures/instance';

/**
 * The phase-0 proof that the harness is real: a seeded server, the production
 * bundle it serves itself, and a login that gets all the way into the app on
 * both mobile projects.
 */
test('the instance serves the built bundle and answers /api/health', async ({ request, instance }) => {
  const health = await request.get(`${instance.origin}/api/health`);
  expect(health.status()).toBe(200);
  expect((await health.json()).status).toBe('ok');

  const index = await request.get(`${instance.origin}/`);
  expect(index.status()).toBe(200);
  expect((await index.text()).toLowerCase()).toContain('<!doctype html');
});

test('the seed is present and the instance reports itself', async ({ request, instance }) => {
  const info = await request.get(`${instance.origin}/api/instance/info`);
  expect(info.status()).toBe(200);
  expect((await info.json()).name).toBe('Backspace Seed');
});

test('seed_alice can log in and reach the app', async ({ page, instance }) => {
  await page.goto(`${instance.origin}/login`);

  // The login inputs carry no id, name or associated label, so autocomplete is
  // the only stable handle. Task P2.7 adds accessible names to the mobile
  // layout; the auth screens are outside that sweep.
  const username = page.locator('input[autocomplete="username"]');
  const password = page.locator('input[autocomplete="current-password"]');
  await expect(username).toBeVisible();

  await username.fill('seed_alice');
  await password.fill('seed-alice-pass-2026');
  await page.locator('button[type="submit"]').click();

  await expect(page).toHaveURL(/\/channels\//, { timeout: 30_000 });
  await expect(password).toHaveCount(0);
});
EOF
```

- [ ] **Step 3: Run it to verify it fails**

Run: `pnpm --filter @backspace/web exec playwright test`
Expected: FAIL. Playwright reports that it found no configuration file; after the config exists it would instead fail resolving `./fixtures/instance`. Either way, nothing passes.

- [ ] **Step 4: Write the Playwright config**

```bash
cat > packages/web/playwright.config.ts <<'EOF'
import { defineConfig, devices } from '@playwright/test';

/**
 * Two mobile projects, per spec section 3 T0.
 *
 * The WebKit project is a LAYOUT PROXY ONLY. It does not reproduce WKWebView's
 * keyboard behaviour, safe-area insets, Push API absence or autoplay gating, so
 * the rubric is split: the layout subset is scored from here, the device subset
 * only from emulator and simulator screenshots (spec section 4.6).
 *
 * There is no `webServer` block. Each worker boots its own seeded instance on
 * its own port through the `instance` fixture, because a shared server would
 * make the seed shared state between tests.
 */
export default defineConfig({
  testDir: './e2e',
  // Outside testDir on purpose: Playwright writes traces and failure
  // screenshots here, and a directory of artifacts inside testDir is one
  // careless glob away from being collected as tests.
  outputDir: './e2e-artifacts',
  // One worker: every worker boots a server plus a browser, and five task
  // agents share this machine. The suite is small enough that serial is fine.
  workers: 1,
  fullyParallel: false,
  // Only a CI run should refuse a stray test.only; locally it is a normal way
  // to iterate, and failing the whole suite for it wastes a gate round.
  forbidOnly: !!process.env.CI,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    { name: 'mobile-android', use: { ...devices['Pixel 7'] } },
    { name: 'mobile-ios', use: { ...devices['iPhone 15'] } },
  ],
});
EOF
```

- [ ] **Step 5: Write the instance fixture**

```bash
cat > packages/web/e2e/fixtures/instance.ts <<'EOF'
import { test as base, expect } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer } from 'node:net';
import { createWriteStream, existsSync, mkdirSync } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(HERE, '../..');
const REPO_ROOT = path.resolve(WEB_ROOT, '../..');
const SERVER_ROOT = path.resolve(REPO_ROOT, 'packages/server');
const WEB_DIST = path.join(WEB_ROOT, 'dist');

const READY_TIMEOUT_MS = 90_000;
const SEED_TIMEOUT_MS = 120_000;

/**
 * How many extra ports a boot may try before giving up. Same reason as
 * packages/server/test/helpers/twoInstanceHarness.ts: the port is handed to a
 * child through the environment, so the listening socket cannot be passed along
 * and the check-to-use window cannot be closed. Sized to absorb an unlucky
 * burst, not to paper over a permanently occupied port.
 */
const PORT_COLLISION_RETRIES = 4;

export interface SeededInstance {
  origin: string;
  port: number;
  dbPath: string;
  uploadDir: string;
  logPath: string;
}

interface RunningInstance extends SeededInstance {
  proc: ChildProcess;
  runDir: string;
}

/**
 * Ask the kernel for a free port by binding one and letting go of it. This is
 * the same time-of-check-to-time-of-use dance as
 * packages/server/test/helpers/twoInstanceHarness.ts, and it is retried for the
 * same reason: the socket is closed before the child binds.
 */
async function allocateEphemeralPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (addr && typeof addr === 'object') {
        const port = addr.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error('Could not allocate an ephemeral port')));
      }
    });
    srv.on('error', reject);
  });
}

function run(command: string, args: string[], options: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number; label: string }): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: options.cwd, env: options.env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    child.stderr.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${options.label} timed out after ${options.timeoutMs}ms. Output:\n${output}`));
    }, options.timeoutMs);
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('exit', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`${options.label} exited ${String(code)}. Output:\n${output}`));
    });
  });
}

async function waitForReady(origin: string, proc: ChildProcess, logPath: string): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  const exit: { happened: boolean; code: number | null } = { happened: false, code: null };
  const onExit = (code: number | null) => { exit.happened = true; exit.code = code; };
  proc.once('exit', onExit);
  try {
    while (Date.now() < deadline) {
      if (exit.happened) {
        throw new Error(`Instance ${origin} exited during boot (code=${String(exit.code)}). See ${logPath}`);
      }
      try {
        const res = await fetch(`${origin}/api/instance/info`);
        if (res.ok) return;
      } catch {
        // not ready yet
      }
      await new Promise(r => setTimeout(r, 200));
    }
    throw new Error(`Instance ${origin} was not ready within ${READY_TIMEOUT_MS}ms. See ${logPath}`);
  } finally {
    proc.off('exit', onExit);
  }
}

/**
 * True when a spawned instance died because something else owned its port.
 * Read from the log rather than the exit code: the child exits 1 for every fatal
 * boot error, so the code alone cannot tell a lost race from a real failure, and
 * retrying a real failure turns one clear error into five.
 */
async function exitedOnPortCollision(logPath: string): Promise<boolean> {
  try {
    return /EADDRINUSE/.test(await readFile(logPath, 'utf8'));
  } catch {
    return false;
  }
}

async function startSeededInstance(): Promise<RunningInstance> {
  if (!existsSync(path.join(WEB_DIST, 'index.html'))) {
    throw new Error(
      `${WEB_DIST}/index.html is missing. The fixture serves the real production bundle through the ` +
      'server, so the web package has to be built first. Run: pnpm --filter @backspace/web e2e',
    );
  }

  const runId = crypto.randomBytes(4).toString('hex');
  const runDir = path.resolve(REPO_ROOT, `tests/.tmp/e2e-${runId}`);
  const dbPath = path.join(runDir, 'instance.db');
  const uploadDir = path.join(runDir, 'uploads');
  const logPath = path.join(runDir, 'instance.log');
  mkdirSync(uploadDir, { recursive: true });

  // config.ts reads UPLOAD_DIR, not STORAGE_PATH. twoInstanceHarness.ts sets
  // STORAGE_PATH, which nothing reads, so its instances write uploads into the
  // repository's data/uploads. This fixture keeps its uploads in the run dir.
  const seedEnv: NodeJS.ProcessEnv = {
    ...process.env,
    DB_PATH: dbPath,
    UPLOAD_DIR: uploadDir,
    JWT_SECRET: 'backspace-e2e-fixture-jwt-secret-not-a-credential',
    BACKUP_DISABLED: 'true',
  };
  await run('pnpm', ['--filter', '@backspace/server', 'seed'], {
    cwd: REPO_ROOT, env: seedEnv, timeoutMs: SEED_TIMEOUT_MS, label: 'seed',
  });

  let lastError: unknown;
  for (let attempt = 0; attempt <= PORT_COLLISION_RETRIES; attempt++) {
    const port = await allocateEphemeralPort();
    const origin = `http://127.0.0.1:${port}`;
    const env: NodeJS.ProcessEnv = {
      ...seedEnv,
      NODE_ENV: 'test',
      PORT: String(port),
      HOST: '127.0.0.1',
      DOMAIN: 'e2e.test.local',
      // Spec section 3 T0 pins the LiveKit dev values for every instance the
      // run boots; 127.0.0.1 is the Playwright form.
      LIVEKIT_URL: 'ws://127.0.0.1:7880',
      LIVEKIT_API_KEY: 'devkey',
      LIVEKIT_API_SECRET: 'secret',
      // No outbox loop, no health prober, no telemetry timer: this instance has
      // no peers and the workers only add noise to the log.
      DISABLE_FEDERATION_WORKERS: '1',
      DISABLE_RATE_LIMITS: '1',
    };

    const proc = spawn('pnpm', ['exec', 'tsx', 'src/index.ts'], {
      cwd: SERVER_ROOT,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const logStream = createWriteStream(logPath);
    proc.stdout?.pipe(logStream);
    proc.stderr?.pipe(logStream);

    try {
      await waitForReady(origin, proc, logPath);
      return { origin, port, dbPath, uploadDir, logPath, proc, runDir };
    } catch (err) {
      // Never leave a half-booted child behind: a survivor holds its port and
      // makes the next allocation likelier to collide.
      if (proc.exitCode === null && proc.signalCode === null) proc.kill('SIGKILL');
      if (!(await exitedOnPortCollision(logPath))) {
        await rm(runDir, { recursive: true, force: true });
        throw err;
      }
      lastError = err;
    }
  }

  await rm(runDir, { recursive: true, force: true });
  throw new Error(
    `The fixture instance lost the port race ${PORT_COLLISION_RETRIES + 1} times in a row. ` +
    `Last failure: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}

async function stopInstance(instance: RunningInstance): Promise<void> {
  if (!instance.proc.killed) {
    instance.proc.kill('SIGTERM');
    await new Promise(r => setTimeout(r, 500));
    if (!instance.proc.killed) instance.proc.kill('SIGKILL');
  }
  await rm(instance.runDir, { recursive: true, force: true });
}

/**
 * One seeded instance per Playwright worker. Worker scope rather than test
 * scope because seeding costs four bcrypt hashes and a server boot, and no test
 * in this suite writes state another test reads.
 */
export const test = base.extend<Record<string, never>, { instance: SeededInstance }>({
  instance: [async ({}, use) => {
    const running = await startSeededInstance();
    await use(running);
    await stopInstance(running);
  }, { scope: 'worker' }],
});

export { expect };
EOF
```

- [ ] **Step 6: Keep vitest out of the Playwright directory**

Vitest's default `include` is `**/*.{test,spec}.?(c|m)[jt]s?(x)`, so
`e2e/smoke.spec.ts` is collected by `pnpm --filter @backspace/web test` and fails
there: it imports `@playwright/test`, which refuses to run outside the Playwright
runner. Exclude the directory in `packages/web/vite.config.ts`.

Add the import at the top of the file, next to the existing ones:

```ts
import { configDefaults } from 'vitest/config';
```

and extend the existing `test` block:

```ts
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Playwright specs live in e2e/ and are run by `pnpm e2e`. Vitest's default
    // include would collect them, and importing @playwright/test outside the
    // Playwright runner throws. Spreading configDefaults.exclude keeps
    // node_modules and .git excluded, which a bare array would drop.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
```

- [ ] **Step 7: Prove the Playwright spec is no longer collected by vitest**

Run: `pnpm --filter @backspace/web test`
Expected: PASS, and no file named `e2e/smoke.spec.ts` in the reporter's list. Confirm with `pnpm --filter @backspace/web test 2>&1 | grep -c 'e2e/smoke.spec.ts'`, which must print `0`.

- [ ] **Step 8: Wire the scripts and the typecheck**

Edit `packages/web/package.json`: delete `"e2e:identity-deletion"` (its spec file does not exist, so the script has never run) and add:

```json
    "typecheck": "tsc --noEmit && tsc -p tsconfig.e2e.json --noEmit",
    "e2e": "pnpm build && playwright test",
    "e2e:headed": "pnpm build && playwright test --headed",
```

Pin the ambient types in `packages/web/tsconfig.json` so the new `@types/node` does not become globally visible inside `src` and quietly change, for example, what `setTimeout` returns. Only `@types/react` and `@types/react-dom` are resolvable from this package today, so listing exactly those two changes nothing:

```json
    "baseUrl": ".",
    "types": ["react", "react-dom"],
    "paths": {
      "@/*": ["./src/*"]
    }
```

Then create the e2e project:

```bash
cat > packages/web/tsconfig.e2e.json <<'EOF'
{
  // Type-checks packages/web/e2e/, which the main tsconfig cannot: it includes
  // only src/** and pins `types` to the React packages so node globals never
  // leak into application code. The fixture boots a child process, so here node
  // types are exactly what is wanted.
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "noEmit": true,
    "types": ["node"],
    "lib": ["ES2022", "DOM", "DOM.Iterable"]
  },
  "include": ["e2e/**/*", "playwright.config.ts"]
}
EOF
```

Add the artifacts directories to `.gitignore`, next to the other build output entries:

```
packages/web/e2e-artifacts/
packages/web/playwright-report/
packages/web/test-results/
```

- [ ] **Step 9: Run the smoke on both projects to verify it passes**

Run: `pnpm --filter @backspace/web e2e`
Expected: PASS, `6 passed` (three tests on each of `mobile-android` and `mobile-ios`).

- [ ] **Step 10: Run the root typecheck**

Run: `pnpm typecheck`
Expected: PASS. If `tsc -p tsconfig.e2e.json` reports that `@playwright/test` types conflict with the DOM lib, it means the `lib` line above was dropped; restore it rather than widening `types`.

- [ ] **Step 11: Commit**

```bash
git add packages/web/playwright.config.ts packages/web/tsconfig.e2e.json \
        packages/web/tsconfig.json packages/web/package.json packages/web/e2e \
        packages/web/vite.config.ts pnpm-lock.yaml .gitignore
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "test(web): add the mobile Playwright projects and a seeded instance fixture" -m \
"The screen gate of every later phase scores screenshots taken here, so the
fixture runs the production shape rather than the dev server: it seeds a
throwaway database, boots the real server as a child process the way the
federation harness does, and lets that server serve the built bundle.

Two projects, a Pixel 7 on Chromium and an iPhone 15 on WebKit. The WebKit one
is a layout proxy only; it does not reproduce WKWebView keyboard behaviour,
safe-area insets or the missing Push API, which is why the rubric is split.

The dead e2e:identity-deletion script, whose spec file never existed, is
replaced by a real e2e script. e2e/ had no tsconfig covering it, so it gets one,
and the main web tsconfig now pins its ambient types so the added node types
cannot leak into application code.

flatpak/node-sources.json is deliberately untouched: it belongs to the pinned
release and the Flatpak workflow regenerates its own list from the working-tree
lockfile on every run."
```

---

### Task 5: The `pnpm dev` smoke

**After:** task 1 (it sources `env.sh`).

**Files:**
- Create: `scripts/mobile/dev-smoke.sh`
- Create: `scripts/mobile/dev-smoke.test.sh`
- Modify: `docs/systems/deployment.md`

**Interfaces:**
- Consumes: `scripts/mobile/env.sh` from task 1 (for `BACKSPACE_DEV_JWT_SECRET`).
- Produces: `scripts/mobile/dev-smoke.sh`, exit 0 when `pnpm dev` brought up both halves, exit 1 when it did not, exit 2 when a required port was already in use. This is gate 4 of spec section 5 and the merge agent runs it on every merge.

- [ ] **Step 1: Write the failing test**

```bash
cat > scripts/mobile/dev-smoke.test.sh <<'EOF'
#!/usr/bin/env bash
# Tests the preflight of dev-smoke.sh. The happy path is not simulated here:
# running it IS the happy path, and step 4 of the task runs it for real.
# Run: scripts/mobile/dev-smoke.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
sut="$here/dev-smoke.sh"
failures=0
fail() { printf 'FAIL %s\n' "$*" >&2; failures=$((failures + 1)); }
ok()   { printf 'ok   %s\n' "$*"; }

[ -x "$sut" ] && ok "dev-smoke.sh is executable" || fail "dev-smoke.sh is executable"

# A listener on the server port must be reported as a busy port, not as a
# failing server: the two have very different fixes and the merge agent reads
# the exit code.
python3 -c '
import socket, sys, time
s = socket.socket()
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
s.bind(("127.0.0.1", 3005))
s.listen(1)
sys.stdout.write("ready\n"); sys.stdout.flush()
time.sleep(30)
' > /tmp/backspace-dev-smoke-test.port &
squatter=$!
for _ in $(seq 1 50); do
  grep -q ready /tmp/backspace-dev-smoke-test.port 2>/dev/null && break
  sleep 0.2
done

"$sut" >/dev/null 2>&1
busy_status=$?
kill "$squatter" 2>/dev/null; wait "$squatter" 2>/dev/null
rm -f /tmp/backspace-dev-smoke-test.port

[ "$busy_status" -eq 2 ] && ok "an occupied port 3005 exits 2" \
  || fail "an occupied port 3005 exits 2 (got $busy_status)"

if [ "$failures" -eq 0 ]; then
  printf '\ndev-smoke.test.sh: all checks passed\n'
  exit 0
fi
printf '\ndev-smoke.test.sh: %d check(s) failed\n' "$failures" >&2
exit 1
EOF
chmod +x scripts/mobile/dev-smoke.test.sh
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `scripts/mobile/dev-smoke.test.sh`
Expected: FAIL, `FAIL dev-smoke.sh is executable` and `FAIL an occupied port 3005 exits 2 (got 127)`, exit status 1.

- [ ] **Step 3: Write `scripts/mobile/dev-smoke.sh`**

```bash
cat > scripts/mobile/dev-smoke.sh <<'EOF'
#!/usr/bin/env bash
# Proves that `pnpm dev` still brings up both halves of the app. This is gate 4
# of the run: the merge agent calls it after every squash, so a merge that
# breaks the dev server is caught at the merge and not the next morning.
#
# It starts `pnpm dev`, waits for the server's /api/health on 3005 and for the
# Vite dev server's index.html on 5173, then shuts everything down.
#
# It BINDS 3005 and 5173, because that is what `pnpm dev` is configured to use
# and the point of the check is that the real command works. Two of these cannot
# run at once, and a leftover dev server blocks it. That case exits 2, not 1: it
# is an operator condition, not a regression, and the merge agent logs the line
# to RUN.md and retries rather than failing the merge.
#
# Exit codes:
#   0  both halves came up
#   1  one of them did not, or the process died
#   2  a required port was already in use before the run started
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
# Guarded: this script has to keep working in a task worktree where env.sh has
# not been merged yet, and `set -u` would otherwise abort on the first unbound
# variable it would have set.
# shellcheck source=/dev/null
[ -f "$here/env.sh" ] && . "$here/env.sh"

server_port="${BACKSPACE_DEV_SERVER_PORT:-3005}"
web_port="${BACKSPACE_DEV_WEB_PORT:-5173}"
timeout_secs="${BACKSPACE_DEV_SMOKE_TIMEOUT:-180}"
log_file="${BACKSPACE_DEV_SMOKE_LOG:-/tmp/backspace-dev-smoke.log}"

log() { printf '[dev-smoke] %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*" >&2; }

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

cd "$root"

# Job control in a non-interactive shell puts the background job in its own
# process group, which is the only way to take down pnpm and both of the
# children it spawns in parallel. macOS has no setsid.
set -m

# `pnpm dev` runs the server with tsx, which needs a JWT secret and a database.
# There is no .env in this worktree by design, so the values come from here and
# the smoke never writes into the real data directory.
export JWT_SECRET="${BACKSPACE_DEV_JWT_SECRET:-backspace-dev-smoke-fallback-jwt-signing-key-0000}"
export DOMAIN="${DOMAIN:-dev.test.local}"
export DB_PATH="${BACKSPACE_DEV_SMOKE_DB:-/tmp/backspace-dev-smoke/dev.db}"
export UPLOAD_DIR="${BACKSPACE_DEV_SMOKE_UPLOADS:-/tmp/backspace-dev-smoke/uploads}"
export BACKUP_DISABLED=true
export DISABLE_FEDERATION_WORKERS=1
mkdir -p "$(dirname "$DB_PATH")" "$UPLOAD_DIR"

log "starting pnpm dev, log $log_file"
pnpm dev > "$log_file" 2>&1 &
dev_pid=$!
dev_pgid=$dev_pid

cleanup() {
  # Negative pid: the whole process group, so tsx and vite go too.
  kill -TERM -"$dev_pgid" 2>/dev/null || kill -TERM "$dev_pid" 2>/dev/null || true
  sleep 1
  kill -KILL -"$dev_pgid" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

server_ok=0
web_ok=0
deadline=$(( $(date -u +%s) + timeout_secs ))

while [ "$(date -u +%s)" -lt "$deadline" ]; do
  if ! kill -0 "$dev_pid" 2>/dev/null; then
    log "pnpm dev exited before both halves were up; see $log_file"
    tail -40 "$log_file" >&2
    exit 1
  fi

  if [ "$server_ok" -eq 0 ]; then
    if curl -fsS "http://127.0.0.1:${server_port}/api/health" 2>/dev/null | grep -q '"status":"ok"'; then
      server_ok=1
      log "server answered /api/health on ${server_port}"
    fi
  fi

  if [ "$web_ok" -eq 0 ]; then
    if curl -fsS "http://127.0.0.1:${web_port}/" 2>/dev/null | tr 'A-Z' 'a-z' | grep -q '<!doctype html'; then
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
EOF
chmod +x scripts/mobile/dev-smoke.sh
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `scripts/mobile/dev-smoke.test.sh`
Expected: PASS, two `ok` lines, exit status 0.

- [ ] **Step 5: Run the smoke for real**

Run: `scripts/mobile/dev-smoke.sh; echo "exit $?"`
Expected: `[dev-smoke] ... server answered /api/health on 3005`, `[dev-smoke] ... vite served index.html on 5173`, `[dev-smoke] ... both halves are up`, `exit 0`. It should finish well inside a minute.

Then confirm nothing was left running:

```bash
lsof -nP -iTCP:3005 -sTCP:LISTEN; lsof -nP -iTCP:5173 -sTCP:LISTEN; echo "clean"
```

Expected: no output before `clean`.

- [ ] **Step 6: Document it in `docs/systems/deployment.md`**

Append to section 7, "Quick Operator Reference":

```markdown
### Development smoke

`scripts/mobile/dev-smoke.sh` starts `pnpm dev`, waits for `/api/health` on
3005 and for the Vite dev server's `index.html` on 5173, then shuts the whole
process group down. Exit 0 means both halves came up, 1 means one did not, and
2 means a required port was already in use before it started, which is a
different problem from a broken server.

It binds 3005 and 5173 itself, because those are the ports `pnpm dev` is
configured for and the point is that the real command works; two runs cannot
overlap, and a leftover dev server is what exit 2 reports.

It needs no `.env` and no `scripts/mobile/env.sh`: it sources `env.sh` only when
that file is present, and otherwise falls back to its own development
`JWT_SECRET`, `DOMAIN`, `DB_PATH` and `UPLOAD_DIR` under `/tmp`, so it never
writes into `data/`.
Override any of them with `BACKSPACE_DEV_SMOKE_DB`, `BACKSPACE_DEV_SMOKE_UPLOADS`,
`BACKSPACE_DEV_SERVER_PORT`, `BACKSPACE_DEV_WEB_PORT` or
`BACKSPACE_DEV_SMOKE_TIMEOUT`.
```

- [ ] **Step 7: Commit**

```bash
git add scripts/mobile/dev-smoke.sh scripts/mobile/dev-smoke.test.sh docs/systems/deployment.md
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "chore(mobile): add the pnpm dev smoke script" -m \
"The merge gate has to prove that the dev server still starts after every
squash, and reading a log by hand does not scale to a three-day run. The script
starts pnpm dev under job control so the whole process group can be taken down,
waits for the health endpoint and for Vite's index.html, and exits.

A port that is already in use exits 2 rather than 1, because that is an
operator problem and not a regression: the merge agent logs it and retries
instead of failing the merge. The script sources scripts/mobile/env.sh only if
that file is present and otherwise supplies its own JWT secret, domain, database
and upload directory, so it works in a worktree that does not have env.sh yet
and never writes into data/."
```

---

### Task 6: The LiveKit dev check

**After:** task 1.

**Files:**
- Create: `scripts/mobile/livekit-check.mjs`
- Create: `scripts/mobile/livekit-check.test.mjs`
- Modify: `docs/systems/voice.md`

**Interfaces:**
- Consumes: `scripts/mobile/env.sh` and `scripts/mobile/livekit-dev.sh` from task 1.
- Produces: `node scripts/mobile/livekit-check.mjs`, exit 0 when a token minted with the dev credentials is accepted by a reachable LiveKit server, exit 1 with a named reason otherwise. Reads `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.

- [ ] **Step 1: Write the failing test**

```bash
cat > scripts/mobile/livekit-check.test.mjs <<'EOF'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sut = path.join(here, 'livekit-check.mjs');

function runCheck(env) {
  return new Promise((resolve) => {
    execFile(process.execPath, [sut], { env: { ...process.env, ...env }, timeout: 30_000 },
      (err, stdout, stderr) => {
        resolve({ code: err?.code ?? 0, stdout, stderr: stderr + (err?.message ?? '') });
      });
  });
}

test('it fails with a named reason when the credentials are missing', async () => {
  const result = await runCheck({ LIVEKIT_URL: '', LIVEKIT_API_KEY: '', LIVEKIT_API_SECRET: '' });
  assert.equal(result.code, 1);
  assert.match(result.stderr + result.stdout, /LIVEKIT_URL/);
  assert.match(result.stderr + result.stdout, /LIVEKIT_API_KEY/);
  assert.match(result.stderr + result.stdout, /LIVEKIT_API_SECRET/);
});

test('it fails with a reachability message when nothing is listening', async () => {
  // Port 1 is privileged and nothing in this run binds it.
  const result = await runCheck({
    LIVEKIT_URL: 'ws://127.0.0.1:1',
    LIVEKIT_API_KEY: 'devkey',
    LIVEKIT_API_SECRET: 'secret',
  });
  assert.equal(result.code, 1);
  assert.match(result.stderr + result.stdout, /could not reach/i);
});

test('it succeeds against the dev server', async () => {
  // Requires scripts/mobile/livekit-dev.sh start. The phase runs it first.
  const result = await runCheck({
    LIVEKIT_URL: 'ws://127.0.0.1:7880',
    LIVEKIT_API_KEY: 'devkey',
    LIVEKIT_API_SECRET: 'secret',
  });
  assert.equal(result.code, 0, `expected exit 0, got ${result.code}:\n${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /LIVEKIT CHECK OK/);
});
EOF
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `scripts/mobile/livekit-dev.sh start && node --test scripts/mobile/livekit-check.test.mjs`
Expected: FAIL, three failing tests, each `Cannot find module .../scripts/mobile/livekit-check.mjs`.

- [ ] **Step 3: Write `scripts/mobile/livekit-check.mjs`**

```bash
cat > scripts/mobile/livekit-check.mjs <<'EOF'
#!/usr/bin/env node
/**
 * Proves the LiveKit dev server is usable by this repository's own SDK version.
 *
 * Voice is the one part of the run with a moving dependency outside the
 * repository, so this is checked once per phase rather than discovered inside a
 * failing emulator flow. It mints a token exactly the way
 * utils/livekit.ts does, then makes the server accept it.
 *
 * Run:
 *   scripts/mobile/livekit-dev.sh start
 *   node scripts/mobile/livekit-check.mjs
 *
 * Reads LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET; env.sh exports all
 * three. Exits 0 on success and 1 with a named reason otherwise.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// The SDK is a dependency of packages/server, not of the repository root, so
// plain resolution from scripts/ would not find it. Resolving through the
// server's manifest picks up the exact version the server itself uses, which is
// the version this check is meant to be about.
const serverRequire = createRequire(path.join(here, '..', '..', 'packages', 'server', 'package.json'));
const { AccessToken, RoomServiceClient } = serverRequire('livekit-server-sdk');

const ROOM = 'backspace-mobile-run-check';

function fail(message) {
  console.error(`LIVEKIT CHECK FAILED: ${message}`);
  process.exit(1);
}

const url = process.env.LIVEKIT_URL;
const apiKey = process.env.LIVEKIT_API_KEY;
const apiSecret = process.env.LIVEKIT_API_SECRET;

const missing = [];
if (!url) missing.push('LIVEKIT_URL');
if (!apiKey) missing.push('LIVEKIT_API_KEY');
if (!apiSecret) missing.push('LIVEKIT_API_SECRET');
if (missing.length > 0) {
  fail(`missing ${missing.join(', ')}. Source scripts/mobile/env.sh first.`);
}

// The REST client speaks http(s); the client SDKs speak ws(s). Same host.
const httpUrl = url.replace(/^wss:\/\//, 'https://').replace(/^ws:\/\//, 'http://');

const token = new AccessToken(apiKey, apiSecret, { identity: 'mobile-run-check', ttl: '5m' });
token.addGrant({ room: ROOM, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
const jwt = await token.toJwt();

const parts = jwt.split('.');
if (parts.length !== 3) fail(`the minted token is not a JWT (${parts.length} parts)`);
const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
if (payload.video?.room !== ROOM) fail(`the token's room grant is ${String(payload.video?.room)}, expected ${ROOM}`);
if (payload.video?.roomJoin !== true) fail('the token has no roomJoin grant');
console.log(`token minted for ${payload.sub} (${jwt.length} chars)`);

const service = new RoomServiceClient(httpUrl, apiKey, apiSecret);
let rooms;
try {
  rooms = await service.listRooms();
} catch (err) {
  fail(`could not reach the LiveKit server at ${httpUrl}: ${err instanceof Error ? err.message : String(err)}`);
}
console.log(`server reachable at ${httpUrl}, ${rooms.length} active room(s)`);

// listRooms proves reachability and that the API credentials sign correctly.
// Creating and deleting a room proves the server accepts a grant from them,
// which is the part a wrong secret would break.
try {
  await service.createRoom({ name: ROOM, emptyTimeout: 10 });
  await service.deleteRoom(ROOM);
} catch (err) {
  fail(`the server rejected a room round trip: ${err instanceof Error ? err.message : String(err)}`);
}

console.log('LIVEKIT CHECK OK');
EOF
chmod +x scripts/mobile/livekit-check.mjs
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `scripts/mobile/livekit-dev.sh start && node --test scripts/mobile/livekit-check.test.mjs`
Expected: PASS, `# pass 3`, `# fail 0`.

If `livekit-dev.sh start` exits 75, port 7880 is held by a server it did not
start (another run, a docker LiveKit) whose keys it cannot know. That is the
spec section 9 operator condition, not a failure of this task: wait and rerun,
never kill that process.

Then the check on its own, the way the phase process runs it:

```bash
. scripts/mobile/env.sh && node scripts/mobile/livekit-check.mjs; echo "exit $?"
```

Expected: `token minted for mobile-run-check (...)`, `server reachable at http://127.0.0.1:7880, 0 active room(s)`, `LIVEKIT CHECK OK`, `exit 0`.

- [ ] **Step 5: Document the environment block in `docs/systems/voice.md`**

Append a section at the end of the file:

````markdown
## Local LiveKit for development and testing

Every instance the mobile run boots for voice, including the Playwright fixture
and the handoff instance, uses a local `livekit-server --dev` rather than
Docker. Dev mode fixes the credential pair, so the three variables are always:

```
LIVEKIT_URL=ws://<host>:7880
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret
```

`<host>` differs per consumer because each reaches the machine by a different
name: `127.0.0.1` for Playwright, `10.0.2.2` for the Android emulator,
`localhost` for the iOS simulator, and the Mac's LAN address for a physical
phone. `scripts/mobile/env.sh` exports the credentials and provides
`livekit_url_for playwright|android|ios|lan` for the host part.

Lifecycle and verification:

- `scripts/mobile/livekit-dev.sh start|stop|status` runs the server in the
  background, bound to `0.0.0.0` so the emulator and the phones reach it.
- `node scripts/mobile/livekit-check.mjs` mints a token with the server
  package's own `livekit-server-sdk`, checks the grants in the payload, and
  makes the server accept the credentials through a room round trip. Exit 0
  means voice has a working media server; exit 1 names what failed.

`packages/server/verify-livekit.ts` is the older, deployment-facing variant of
the same idea: it reads `.env` and probes a public or LAN LiveKit through the
WSS proxy. Use it when diagnosing a deployed instance, and the script above when
verifying the local run.
````

- [ ] **Step 6: Commit**

```bash
git add scripts/mobile/livekit-check.mjs scripts/mobile/livekit-check.test.mjs docs/systems/voice.md
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "chore(mobile): add a LiveKit dev check" -m \
"Voice is the only moving dependency outside the repository, so it gets a check
that runs once per phase instead of being discovered inside a failing emulator
flow. The script mints a token with the server package's own SDK version,
verifies the grants in the payload, and makes the server accept the credentials
through a room round trip.

The SDK is a dependency of packages/server rather than of the root, so it is
resolved through the server's manifest, which also means the check is about the
exact version the server ships. voice.md now documents the dev credentials and
the four hosts the run reaches this server by."
```

---

### Task 7: The emulator and simulator smoke

**After:** tasks 1 and 2.

**Files:**
- Create: `scripts/mobile/check-png.mjs`
- Create: `scripts/mobile/check-png.test.mjs`
- Create, not committed: `/tmp/backspace-p0-smoke/hello/` (a throwaway Capacitor app)
- Write, not committed: `reports/P0-smoke/android.png`, `reports/P0-smoke/ios.png`, `reports/P0-smoke/notes.md`
- Append: `RUN.md`

**Interfaces:**
- Consumes: `scripts/mobile/env.sh`, `devices.env`, `boot-android.sh`, `boot-ios.sh` (task 1) and `scripts/mobile/with-device.sh` (task 2).
- Produces: `node scripts/mobile/check-png.mjs <file> [--min-width N] [--min-height N]`, exit 0 with `<file>: PNG <w>x<h>, <bytes> bytes` on a readable PNG, exit 1 with a named reason otherwise. Every later phase's screen gate uses it to reject a truncated or empty screenshot before a judge ever sees it.

- [ ] **Step 1: Write the failing test**

```bash
cat > scripts/mobile/check-png.test.mjs <<'EOF'
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const sut = path.join(here, 'check-png.mjs');
const require = createRequire(path.join(here, '..', '..', 'packages', 'server', 'package.json'));
const sharp = require('sharp');

let work;
let goodPng;

before(async () => {
  work = mkdtempSync(path.join(tmpdir(), 'backspace-png-'));
  goodPng = path.join(work, 'good.png');
  const buffer = await sharp({
    create: { width: 400, height: 900, channels: 3, background: { r: 19, g: 19, b: 26 } },
  }).png().toBuffer();
  writeFileSync(goodPng, buffer);
});

after(() => {
  rmSync(work, { recursive: true, force: true });
});

function check(args) {
  return new Promise((resolve) => {
    execFile(process.execPath, [sut, ...args], { timeout: 15_000 }, (err, stdout, stderr) => {
      resolve({ code: err?.code ?? 0, stdout, stderr: stderr + (err?.message ?? '') });
    });
  });
}

test('it accepts a real PNG and reports its dimensions', async () => {
  const result = await check([goodPng]);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /PNG 400x900/);
});

test('it rejects a missing file', async () => {
  const result = await check([path.join(work, 'nope.png')]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /does not exist/i);
});

test('it rejects a file that is not a PNG', async () => {
  const notPng = path.join(work, 'not.png');
  writeFileSync(notPng, 'this is text, not a png');
  const result = await check([notPng]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /signature/i);
});

test('it rejects a truncated PNG', async () => {
  const truncated = path.join(work, 'short.png');
  writeFileSync(truncated, readFileSync(goodPng).subarray(0, 20));
  const result = await check([truncated]);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /truncated|too small/i);
});

test('it enforces a minimum size when asked', async () => {
  const result = await check([goodPng, '--min-width', '1000']);
  assert.equal(result.code, 1);
  assert.match(result.stderr, /width/i);
});
EOF
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `node --test scripts/mobile/check-png.test.mjs`
Expected: FAIL, five failing tests, each `Cannot find module .../scripts/mobile/check-png.mjs`.

- [ ] **Step 3: Write `scripts/mobile/check-png.mjs`**

```bash
cat > scripts/mobile/check-png.mjs <<'EOF'
#!/usr/bin/env node
/**
 * Asserts that a file is a readable PNG and prints its dimensions.
 *
 * Screenshot evidence is only evidence if somebody checked it is an image. A
 * screenshot tool that failed silently leaves a zero-byte or truncated file,
 * and a judge asked to score it would either hallucinate a description or
 * report a tooling failure as a design failure. This rejects it first.
 *
 * Usage: node scripts/mobile/check-png.mjs <file> [--min-width N] [--min-height N]
 * Exit 0 with a one-line report, or 1 with a named reason.
 */
import { readFileSync, statSync } from 'node:fs';

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function fail(message) {
  console.error(`check-png: ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const file = args[0];
if (!file || file.startsWith('--')) {
  fail('usage: check-png.mjs <file> [--min-width N] [--min-height N]');
}

function numericFlag(name) {
  const index = args.indexOf(name);
  if (index === -1) return 0;
  const raw = args[index + 1];
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) fail(`${name} needs a non-negative integer, got ${String(raw)}`);
  return value;
}

const minWidth = numericFlag('--min-width');
const minHeight = numericFlag('--min-height');

let stat;
try {
  stat = statSync(file);
} catch {
  fail(`${file} does not exist`);
}
if (!stat.isFile()) fail(`${file} is not a regular file`);

const buffer = readFileSync(file);
// 8 signature bytes + 4 length + 4 "IHDR" + 8 dimensions = 24 bytes minimum
// before the header is even readable.
if (buffer.length < 24) fail(`${file} is ${buffer.length} bytes, too small to be a PNG`);
if (!buffer.subarray(0, 8).equals(SIGNATURE)) fail(`${file} does not start with the PNG signature`);
if (buffer.subarray(12, 16).toString('ascii') !== 'IHDR') fail(`${file} has no IHDR chunk; it is truncated or corrupt`);

const width = buffer.readUInt32BE(16);
const height = buffer.readUInt32BE(20);
if (width === 0 || height === 0) fail(`${file} reports ${width}x${height}`);

// A PNG that ends without IEND was written by a tool that died mid-write.
if (buffer.subarray(buffer.length - 8).toString('ascii').indexOf('IEND') === -1) {
  fail(`${file} has no IEND chunk; it is truncated`);
}

if (minWidth > 0 && width < minWidth) fail(`${file} width ${width} is below the required ${minWidth}`);
if (minHeight > 0 && height < minHeight) fail(`${file} height ${height} is below the required ${minHeight}`);

console.log(`${file}: PNG ${width}x${height}, ${buffer.length} bytes`);
EOF
chmod +x scripts/mobile/check-png.mjs
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `node --test scripts/mobile/check-png.test.mjs`
Expected: PASS, `# pass 5`, `# fail 0`.

- [ ] **Step 5: Build the throwaway Capacitor app**

Not committed. It exists only to prove that a Capacitor shell builds, installs and is drivable on both devices before phase 2 depends on it.

`npx cap add android` runs `./gradlew` immediately when `~/Library/Android/sdk`
exists, and Gradle 8.14.3 does not run on the Java 25 that is first on `PATH`.
So `env.sh` has to be sourced before the block, not after it: it is what sets
`JAVA_HOME` to the JDK 21 and `ANDROID_HOME` to the SDK root.

```bash
cd /Users/jbraun/backspace-mobile
. scripts/mobile/env.sh
. scripts/mobile/devices.env

rm -rf /tmp/backspace-p0-smoke
mkdir -p /tmp/backspace-p0-smoke/hello/www
cd /tmp/backspace-p0-smoke/hello

cat > www/index.html <<'HTML'
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>Backspace smoke</title>
    <style>
      body { margin: 0; background: #13131a; color: #f2f2f7;
             font: 20px/1.4 -apple-system, system-ui, sans-serif;
             display: flex; align-items: center; justify-content: center; height: 100vh; }
      main { text-align: center; }
      h1 { color: #8fd9c0; font-size: 28px; margin: 0 0 8px; }
    </style>
  </head>
  <body>
    <main>
      <h1>Backspace smoke</h1>
      <p id="status">shell is alive</p>
    </main>
  </body>
</html>
HTML

npm init -y >/dev/null
npm install --no-audit --no-fund \
  @capacitor/core@8.5.2 @capacitor/cli@8.5.2 @capacitor/android@8.5.2 @capacitor/ios@8.5.2
npx cap init "Backspace Smoke" com.backspace.smoke --web-dir www
npx cap add android
# SPM rather than CocoaPods, which is not installed on this machine and is not
# wanted: P4 uses SPM too.
npx cap add ios --packagemanager SPM
npx cap sync
```

Expected: `cap add android` and `cap add ios` both report success and `ls android ios` shows both projects.

- [ ] **Step 6: Build, install and screenshot on the Android emulator, through the lock**

Maestro rejects an absolute path in `takeScreenshot`; the name is relative and
the artifacts land under the run's output directory. So the flow uses a bare
name, the run names an output directory, and the PNG is located and copied
afterwards.

```bash
cd /Users/jbraun/backspace-mobile
mkdir -p reports/P0-smoke
. scripts/mobile/env.sh
. scripts/mobile/devices.env

mkdir -p /tmp/backspace-p0-smoke/flows
cat > /tmp/backspace-p0-smoke/flows/smoke-android.yaml <<'YAML'
appId: com.backspace.smoke
---
- launchApp
- extendedWaitUntil:
    visible: "Backspace smoke"
    timeout: 20000
- takeScreenshot: android
YAML

cd /tmp/backspace-p0-smoke/hello/android
./gradlew --no-daemon assembleDebug
cd /Users/jbraun/backspace-mobile

rm -rf /tmp/backspace-p0-smoke/out-android
scripts/mobile/with-device.sh android bash -c '
  set -euo pipefail
  cd /Users/jbraun/backspace-mobile
  . scripts/mobile/env.sh
  . scripts/mobile/devices.env
  scripts/mobile/boot-android.sh start
  adb install -r /tmp/backspace-p0-smoke/hello/android/app/build/outputs/apk/debug/app-debug.apk
  maestro --device "$ANDROID_SERIAL" test --test-output-dir /tmp/backspace-p0-smoke/out-android \
    /tmp/backspace-p0-smoke/flows/smoke-android.yaml
'
echo "android smoke exit $?"
```

Expected: Gradle prints `BUILD SUCCESSFUL`, `adb install` prints `Success`, and Maestro prints a passing flow.

`--device "$ANDROID_SERIAL"` is required, not decoration. Maestro reads no
`ANDROID_SERIAL`; without the flag it lists every connected device, and with
more than one (a handoff phone, a second emulator, the booted iOS simulator) it
stops on an interactive picker that never times out, inside the device lock.

`with-device.sh` runs the command with `exec`-style argument passing, not through
a login shell, so the environment is not inherited from the caller. Sourcing
`env.sh` and `devices.env` inside the `bash -c` block is what gives the boot
script its `ANDROID_HOME` and the Gradle-free `adb` its `PATH`.

- [ ] **Step 6b: Find the screenshot and copy it into the evidence directory**

Maestro's artifact layout has changed between releases, so locate the file
rather than assuming a path.

```bash
maestro --version
find /tmp/backspace-p0-smoke/out-android -name '*.png' -print
cp "$(find /tmp/backspace-p0-smoke/out-android -name 'android*.png' -print -quit)" \
  reports/P0-smoke/android.png
ls -l reports/P0-smoke/android.png
```

Expected: `find` prints at least one path ending in `android.png` (older Maestro
versions place it directly in the output directory, newer ones under a
per-flow subdirectory), and the copy lands a non-empty file. If `find` prints
nothing, the version in use writes screenshots to the working directory instead:
re-run the flow with `cd /tmp/backspace-p0-smoke/out-android` inside the locked
block, then copy from there and record which layout applied in
`reports/P0-smoke/notes.md`.

If `extendedWaitUntil` cannot find the text, take spec section 9's fallback: the WebView accessibility tree did not expose it. Drop the `extendedWaitUntil` step, replace it with `- waitForAnimationToEnd: { timeout: 5000 }`, rerun, and write one line in `reports/P0-smoke/notes.md` saying the text assertion was dropped and why. The gate is a readable PNG, not the assertion.

If the emulator does not boot at all, take the other section 9 fallback: reinstall with `system-images;android-35;google_apis;arm64-v8a`, recreate the AVD, update `devices.env`, and record it in `RUN.md`.

- [ ] **Step 7: Build, install and screenshot on the iOS simulator, through the lock**

```bash
cd /Users/jbraun/backspace-mobile
cat > /tmp/backspace-p0-smoke/flows/smoke-ios.yaml <<'YAML'
appId: com.backspace.smoke
---
- launchApp
- extendedWaitUntil:
    visible: "Backspace smoke"
    timeout: 20000
- takeScreenshot: ios
YAML

cd /tmp/backspace-p0-smoke/hello
xcodebuild \
  -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Debug \
  -sdk iphonesimulator \
  -derivedDataPath /tmp/backspace-p0-smoke/ios-build \
  CODE_SIGNING_ALLOWED=NO \
  build
cd /Users/jbraun/backspace-mobile

. scripts/mobile/env.sh
. scripts/mobile/devices.env
rm -rf /tmp/backspace-p0-smoke/out-ios
scripts/mobile/with-device.sh ios bash -c '
  set -euo pipefail
  cd /Users/jbraun/backspace-mobile
  . scripts/mobile/env.sh
  . scripts/mobile/devices.env
  scripts/mobile/boot-ios.sh start
  xcrun simctl install "$IOS_UDID" /tmp/backspace-p0-smoke/ios-build/Build/Products/Debug-iphonesimulator/App.app
  maestro --device "$IOS_UDID" test --test-output-dir /tmp/backspace-p0-smoke/out-ios \
    /tmp/backspace-p0-smoke/flows/smoke-ios.yaml
'
echo "ios smoke exit $?"

cp "$(find /tmp/backspace-p0-smoke/out-ios -name 'ios*.png' -print -quit)" \
  reports/P0-smoke/ios.png
ls -l reports/P0-smoke/ios.png
```

Expected: `** BUILD SUCCEEDED **`, a passing Maestro flow, and a non-empty `reports/P0-smoke/ios.png`. The same artifact-layout fallback as step 6b applies here.

If `xcodebuild` cannot resolve the Swift packages, run `xcodebuild -resolvePackageDependencies -project ios/App/App.xcodeproj -scheme App` once and repeat. If the app installs but Maestro cannot drive it, apply the same fallback as step 6 and note it.

- [ ] **Step 8: Verify both PNGs**

```bash
node scripts/mobile/check-png.mjs reports/P0-smoke/android.png --min-width 300 --min-height 600
node scripts/mobile/check-png.mjs reports/P0-smoke/ios.png --min-width 300 --min-height 600
```

Expected: two lines of the form `reports/P0-smoke/android.png: PNG 1080x2400, 148233 bytes`, both exit 0.

- [ ] **Step 9: Write the evidence note and the journal line**

```bash
cat > reports/P0-smoke/notes.md <<EOF
# P0 smoke evidence

Date: $(date -u +%Y-%m-%dT%H:%M:%SZ)
App: throwaway Capacitor 8.5.2 hello app at /tmp/backspace-p0-smoke/hello, not committed.

- android.png: $(node scripts/mobile/check-png.mjs reports/P0-smoke/android.png)
- ios.png: $(node scripts/mobile/check-png.mjs reports/P0-smoke/ios.png)

Both were taken by Maestro through scripts/mobile/with-device.sh, so the lock
was exercised on both devices as well.
EOF

printf '%s P0.7 emulator and simulator smoke passed, evidence in reports/P0-smoke/\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> RUN.md
```

- [ ] **Step 10: Clean up the throwaway app**

```bash
rm -rf /tmp/backspace-p0-smoke
git status --short --untracked-files=all
```

Expected: `git status` lists only `scripts/mobile/check-png.mjs` and `scripts/mobile/check-png.test.mjs`. `reports/` stays out because the shared exclude file carries it.

- [ ] **Step 11: Commit**

```bash
git add scripts/mobile/check-png.mjs scripts/mobile/check-png.test.mjs
git -c user.name="Jannis Braun" -c user.email="151788261+TheZwiss@users.noreply.github.com" \
  commit -m "chore(mobile): add the screenshot evidence check" -m \
"A screenshot is only evidence once something has confirmed it is an image. A
capture tool that dies mid-write leaves a truncated file, and a judge asked to
score that reports a tooling failure as a design failure. This rejects it first:
signature, IHDR, IEND and an optional minimum size.

It was written for the phase-0 smoke, where a throwaway Capacitor app was built,
installed and driven on both the emulator and the simulator through the device
lock, and it is what every later screen gate runs before a judge sees a PNG."
```

---

### Task 8: Native feasibility spike (P0.8)

**This task is a spike.** Its deliverable is an answer, not shipped code.
Nothing it builds is committed except the findings document. It exists because
the two hardest native unknowns otherwise surface first in phase 3, after two
phases of work, and each one can move the run's finish line.

**After:** task 6 (LiveKit dev server), task 7 (throwaway app, booted emulator,
Maestro flows, device lock).

**Files:**
- Create: `docs/superpowers/specs/2026-09-24-native-feasibility-spike.md` (the only commit)
- Scratchpad only, never committed: the throwaway app from task 7, extended
- Write: `reports/P0-spike/` for logs, screenshots and `logcat` extracts

**Interfaces:** consumes nothing from the run's interface blocks. Produces no
code interface. Produces the findings document that the phase 3 plan-writing
stage reads before it writes its briefs.

**Question 1: does a push arrive with the app not running, without Google services?**
The AVD uses a `google_apis` image, which has no Play Store and no Firebase
messaging, and that is deliberate: the ADR's decision D6 is a Web Push wire
format delivered by UnifiedPush, so the run must not depend on Google's
transport. Install a UnifiedPush distributor on the emulator from an APK
(`ntfy` publishes one; the F-Droid build is fine), register the throwaway app
against it, force-stop the app, publish a message to the topic, and record
whether the notification arrives, how long it took, and the payload size limit
the distributor enforces. Run the distributor against a **locally run ntfy
server**, reached from the emulator at `10.0.2.2`. Do not publish anything to
the public `ntfy.sh` instance and put no real data in a test payload; if no
local server can be installed, record that the question is unanswered rather
than sending test traffic to a third party.

**Question 2: does native LiveKit audio survive a foreground service?**
With `livekit-server --dev` running on the host, have the throwaway app connect
as a participant, publish a synthetic audio track, start a foreground service,
then background the app and turn the screen off for five minutes. Record
whether the track is still published at the end, whether the server still sees
the participant, what the audio-focus and routing calls return on API 36, and
any `logcat` line where the system kills or throttles the service.

**What this spike cannot answer, and must say so:** real acoustic quality,
battery cost, doze behaviour on your actual phone's OEM Android, and iOS push
at all (no paid account, and the simulator has no push transport). Those stay
with handoffs H1 to H3.

**Acceptance:**
- The findings document exists and opens with one verdict line per question:
  `works`, `works with a caveat`, or `blocked`, each with the evidence path
  under `reports/P0-spike/`.
- Every verdict names the exact commands and versions that produced it, so
  phase 3 can reproduce the result rather than trust it.
- A `blocked` or caveated verdict ends with a proposed fallback written in the
  shape of the spec's section 9 entries, and the task's result flags that spec
  section 9 needs the entry added.
- The throwaway app is not committed and the repository is clean apart from the
  findings document.
- No handoff is required: everything runs on the emulator, under the device lock.

**Gate:** the findings document has both verdict lines with evidence paths that
exist on disk.

**Commit subject:** `docs: native feasibility spike for push and background voice`

---

## Verification of P0 as a whole

The phase process runs exactly this block after the last task merges. Every line must produce the stated result; anything else stops the phase and goes into `reports/P0.md` as a parked item with its output.

```bash
cd /Users/jbraun/backspace-mobile
. scripts/mobile/env.sh
. scripts/mobile/devices.env

# 0. The integration worktree follows the lockfile the merged tasks brought.
pnpm install --offline || pnpm install

# 1. The AVD exists and is listed.
emulator -list-avds | grep -qx backspace-pixel && echo "1 OK avd listed"

# 2. The AVD boots, through the lock.
scripts/mobile/with-device.sh android scripts/mobile/boot-android.sh start \
  && scripts/mobile/with-device.sh android scripts/mobile/boot-android.sh status \
  && echo "2 OK avd bootable"

# 3. The pinned simulator boots, through the lock.
scripts/mobile/with-device.sh ios scripts/mobile/boot-ios.sh start \
  && scripts/mobile/with-device.sh ios scripts/mobile/boot-ios.sh status \
  && echo "3 OK simulator booted"

# 4. The environment is complete.
scripts/mobile/env.test.sh && echo "4 OK environment"

# 5. The lock behaves: serialisation, dead-pid reclaim, busy exit 75.
scripts/mobile/with-device.sh --help >/dev/null 2>&1; [ $? -eq 2 ] && echo "5a OK usage exit 2"
scripts/mobile/with-device.test.sh && echo "5 OK lock test green"

# 6. The seed test is green.
pnpm --filter @backspace/server exec vitest run scripts/seed-dev.test.ts \
  && echo "6 OK seed test green"

# 7. The Playwright smoke is green on BOTH projects.
pnpm --filter @backspace/web e2e && echo "7 OK playwright green on both projects"

# 8. The dev smoke is green.
scripts/mobile/dev-smoke.sh && echo "8 OK dev smoke green"

# 9. LiveKit answers.
scripts/mobile/livekit-dev.sh start >/dev/null
node scripts/mobile/livekit-check.mjs && echo "9 OK livekit exit 0"

# 10. Two readable PNGs of evidence exist.
node scripts/mobile/check-png.mjs reports/P0-smoke/android.png --min-width 300 --min-height 600 \
  && node scripts/mobile/check-png.mjs reports/P0-smoke/ios.png --min-width 300 --min-height 600 \
  && echo "10 OK two readable screenshots"

# 11. The repository itself is still whole. This is the level gate's full form.
pnpm typecheck && echo "11 OK typecheck"
pnpm -r test && echo "11b OK all package tests"
pnpm --filter @backspace/web build && echo "11c OK web build"

# 12. Nothing stray is staged or left behind.
git status --short --untracked-files=all
```

Expected output markers, in order: `1 OK avd listed`, `2 OK avd bootable`, `3 OK simulator booted`, `4 OK environment`, `5a OK usage exit 2`, `5 OK lock test green`, `6 OK seed test green`, `7 OK playwright green on both projects` (preceded by `6 passed` from Playwright: three tests on `mobile-android` and three on `mobile-ios`), `8 OK dev smoke green`, `9 OK livekit exit 0`, `10 OK two readable screenshots`, `11 OK typecheck`, `11b OK all package tests`, `11c OK web build`, and an empty `git status`. An exit 2 from step 8 is a busy port, not a failure: free 3005 and 5173 and rerun that line.

Teardown after the block, so the phase does not leave two devices running for hours:

```bash
scripts/mobile/with-device.sh android scripts/mobile/boot-android.sh stop
scripts/mobile/with-device.sh ios scripts/mobile/boot-ios.sh stop
scripts/mobile/livekit-dev.sh stop
```

`reports/P0.md` records, per master plan I9: merged tasks with commit ids, parked tasks with reasons, gate statistics, the four master-plan corrections at the top of this document as interface changes, the completeness critic's findings, handoff status (still "no handoff possible yet"), and the phase process's `total_cost_usd` and token counts from `reports/P0.json`.

---

## Self-review against the spec and the master plan

**Spec coverage, section 3 T0, bullet by bullet.**

- Temurin 21, command-line tools, platform tools, the SDK components named by the Capacitor template, one `backspace-pixel` AVD on a Pixel 7 profile, `JAVA_HOME` at Temurin 21 with Java 25 left alone: task 1, steps 1 to 3. The template values are read rather than assumed and are quoted in step 2.
- Maestro and `livekit-server --dev`, and the four `LIVEKIT_URL` hosts: task 1, steps 1 and 7 (`livekit_url_for`), task 6's documentation step.
- One iOS simulator booted and pinned by UDID in `devices.env`: pinned in task 1, step 4; booted in task 7, step 7, which is the first place a device is touched and the first place the lock is held.
- The device lock with a pid, a refreshed heartbeat, a thirty-minute wait and a distinct busy exit code: task 2 in full.
- Playwright with both mobile projects, browsers installed, the WebKit caveat, the dead script replaced: task 4.
- The fixture instance on an ephemeral port with an isolated SQLite file, using the `twoInstanceHarness.ts` child-process pattern and the real production shape: task 4, step 5.
- The seed with an admin and three users, two spaces, categories, text and voice channels, roles with overrides, about two hundred messages with replies, reactions, attachments with thumbnails through the existing pipeline, embeds inserted as rows, two one-on-one DMs, one group DM, pending friend requests, passwords printed once: task 3 in full.
- Dependency warming in a dedicated first task of the phase with the lockfile committed: task 4, step 1. The `node-sources.json` half of that rule is contradicted by the repository and is resolved in "Corrections to the master plan", point 1.
- The verification smoke that boots both devices, installs a stock Capacitor app, screenshots each and confirms the file is a readable PNG: task 7.

**Spec section 5 gates.** Gate 1's `pnpm typecheck` runs in tasks 3, 4 and the final block; the new `tsconfig.scripts.json` and `tsconfig.e2e.json` are what make it cover the new code at all. Gate 3's screenshot pipeline gets its PNG validator in task 7. Gate 4's `pnpm dev` smoke is task 5.

**Spec section 6.** Concurrency: nothing in P0 assumes more than one device, and both device-using tasks (1, step 12, and 7) go through the lock. Section 6.4's `RUN.md`, `HANDOFF.md`, `reports/` and the exclude entries are task 1, step 13, adjusted for the worktree's shared common directory.

**Spec section 9 fallbacks.** The emulator boot fallback to an API 35 `google_apis` image appears in task 1, step 2 and again in task 7, step 6. The Maestro selection fallback appears in task 7, steps 6 and 7. The "Capacitor wants a newer JDK or SDK component than T0 installed" risk is answered by reading the template in task 1, step 2. The dead-lock-holder fallback is the reclaim in task 2.

**Master plan I7.** Usernames, passwords and roles match the table exactly, including the underscore form the register route's `[a-z0-9_]` rule requires. The role semantics follow I7's resolution rule: Orbit Station's `@everyone` carries only `VIEW_CHANNEL | READ_MESSAGE_HISTORY`, `Crew` adds the writing rights, `Guest` adds nothing, and the role-scoped `VIEW_CHANNEL` deny on `#build-log` is what hides the channel. `seed_alice` holds `Crew`, `seed_bob` holds `Guest`, and the seed test asserts the resolved bits for both in `#general` and `#build-log` through `computePermissions` from `packages/server/src/utils/permissions.ts`. The permission helpers are imported from `@backspace/shared/src/permissions.js`, the only subpath that exports them. Spaces, categories, channels, roles, the `#build-log` override, the message volume, the four attachments, the three embed rows, the two DMs, the group DM `Weekend Plans` and the pending `seed_bob` to `seed_carol` request all appear in `SPACE_PLANS`, `ATTACHMENT_PLANS`, `EMBED_PLANS` and `DM_PLANS`. The command is `pnpm --filter @backspace/server seed` with `DB_PATH`, and the refusal on a populated database is `DatabaseNotEmptyError`. Two additions beyond I7, both deliberate and both documented in `database.md`: read states for `seed_alice` so the unread affordances the rubric scores are visible on a fresh login, and an accepted `friend_requests` row alongside the friendship, because that is what the accept path leaves behind.

**Master plan I8.** Every file name, the lock directory layout (`pid` plus `heartbeat`), the sixty-second refresher killed by the exit trap, the ten-minute staleness, the thirty-minute wait and exit 75 are implemented verbatim in tasks 1 and 2. I8's rule that nothing inside the lock may block without a deadline is why `boot-android.sh` polls `adb devices` inside its own deadline instead of calling `adb wait-for-device`.

**Master plan I9.** `RUN.md`, `HANDOFF.md`, `reports/P<n>.md` and `run-phase.sh` are all present; `run-phase.sh` was already committed as `8bc845bb`, so this phase adds nothing there.

**Type consistency check.** `SeedCounts` field names are identical in the interface block, the implementation and all eight assertions in `seed-dev.test.ts`. `SeededInstance` fields (`origin`, `port`, `dbPath`, `uploadDir`, `logPath`) are identical in the interface block, the fixture and the smoke spec. `livekit_url_for` takes the same four targets in `env.sh`, `env.test.sh` and `voice.md`. The lock's five environment variables (`BACKSPACE_DEVICE_LOCK_ROOT`, `_WAIT_SECS`, `_STALE_SECS`, `_POLL_SECS`, `_HEARTBEAT_SECS`) are spelled the same in `with-device.sh` and `with-device.test.sh`, and the worker-scoped `instance` fixture sits in the worker type parameter in both the `Produces` block and the implementation.

**Known risks carried forward, not defects in this plan.**

- The seeded usernames use underscores (`seed_admin` and so on) precisely so they satisfy `POST /api/auth/register`'s `/^[a-z0-9_]+$/`. The passwords keep their hyphens, which nothing validates. A later phase may therefore register a fifth account by hand without hitting a name rule, but it must not reuse one of these four names: the seed writes them directly and a second registration would collide on the unique index.
- The login page's inputs carry no `id`, `name` or associated `<label>`, so the smoke selects them by `autocomplete`. Task P2.7's accessibility-name sweep covers the mobile layout, not the auth screens; if it is widened, the smoke's selectors become the second-best handle rather than the only one.
