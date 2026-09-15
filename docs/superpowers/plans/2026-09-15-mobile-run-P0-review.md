# P0 plan: review findings still to apply

The P0 plan was cold-reviewed on 2026-09-15 and the author agent reported all
items applied just before the session closed. Before P0 launches, spot-check
the items below against the plan; the commit that carries the applied
changes is the one titled "docs: P0 plan with review findings applied".
The master plan (I7, I8, workflow shape) already reflects items 2, 7, 8, 10.

1. Seed imports permission helpers from `@backspace/shared/src/permissions.js` (root export is types only).
2. Seed roles: @everyone of Orbit Station carries only VIEW_CHANNEL and READ_MESSAGE_HISTORY, Crew adds send and reaction rights, Guest adds nothing, role-scoped VIEW_CHANNEL deny on #build-log; the test asserts resolved bits through the server resolver.
3. `packages/web/vite.config.ts` test block gets `exclude: [...configDefaults.exclude, 'e2e/**']` or vitest collects the Playwright spec.
4. No `temurin@21` cask (needs sudo); JDK 21 is already present, `/usr/libexec/java_home -v 21` resolves it.
5. Source `scripts/mobile/env.sh` before `npx cap add android` in the smoke task; Capacitor runs gradlew at once and Gradle 8.14.3 does not run on Java 25.
6. Maestro rejects absolute screenshot paths: bare names plus `--test-output-dir`, then copy the PNG.
7. Merge agent runs `pnpm install --offline || pnpm install` after the rebase, before typecheck and tests.
8. Dev smoke task moves to L1 (needs env.sh); guarded source and a default JWT secret in dev-smoke.sh.
9. boot-android.sh: no bare `adb wait-for-device`; poll inside the deadline loop.
10. Device lock: `heartbeat` refreshed every 60 s by the holder; reclaim when pid dead or heartbeat older than 10 min.
11. Playwright fixture gets the port-collision retry loop from twoInstanceHarness.ts.
12. Drop the task 1 step that boots both devices outside the lock; the smoke task boots through the lock.
13. Android smoke block sources env.sh and devices.env inside its subshell.
14. avdmanager needs ANDROID_HOME exported; say so, also in the API 35 fallback.
15. run-phase.sh is already tracked; remove the "committed by task 1" claim.
16. with-device.sh header: three task pipelines, eight-agent cap.
17. playwright.config.ts: `forbidOnly: !!process.env.CI`; outputDir outside testDir and gitignored.
18. Fixture "Produces" block and implementation agree on worker scope.
19. dev-smoke.sh binds 3005/5173, exits 2 when taken; the merge agent logs that, does not fail the merge.
