# Deployment & Operations

Operator- and contributor-facing reference for hosting Backspace: the Docker build pipeline, admin bootstrap, database backup/restore, image pinning, and the relevant environment variables.

Source files:
- `Dockerfile` -- multi-stage build (builder → runtime)
- `docker-compose.yml` -- base stack: `backspace` + `caddy` (+ optional `livekit`) services, healthcheck
- `docker-compose.proxy.yml` -- proxy/tunnel overlay: publishes the app on `127.0.0.1:APP_PORT` and drops Caddy
- `.github/workflows/docker-publish.yml` -- multi-arch (amd64+arm64) GHCR image publish
- `.github/workflows/ci.yml` (`build-image` job) -- builds the amd64 image on every PR and push to main without pushing it, so a Dockerfile that no longer matches the build scripts fails before a tag does (1.1.0 shipped without an image for that reason)
- `Caddyfile` -- reverse proxy / auto-HTTPS config (All-in-One mode only)
- `install.sh` -- interactive first-time setup, mode-aware (allinone / proxy / tunnel)
- `deploy.sh` -- rsync + rebuild to Heidi's two boxes
- `update.sh` -- operator update: snapshot, fetch, restart, verify, roll back
- `backup.sh` / `restore.sh` -- manual snapshot + restore tooling (host side)
- `packages/server/src/config.ts` -- `config.backup.*` env parsing
- `packages/server/src/utils/backup.ts` -- `createSnapshot` (VACUUM INTO), `listSnapshots`, `pruneSnapshots`, off-box hook
- `packages/server/src/utils/backupWorker.ts` -- scheduled-snapshot interval worker
- `packages/server/src/db/index.ts` -- pre-migration snapshot trigger + WAL-checkpointing shutdown
- `packages/server/src/db/pendingMigrations.ts` -- `hasPendingMigrations` (gating predicate)
- `packages/server/src/db/migrate.ts` -- `ensureDefaults` (admin recovery net)
- `packages/server/src/routes/auth.ts` -- first-user-becomes-admin bootstrap
- `packages/server/src/scripts/snapshot.ts` -- manual snapshot CLI entrypoint
- `packages/server/src/scripts/remediate-seed-admin.ts` -- legacy seed-admin password rotation

**Out of scope:** voice/LiveKit operational tuning (see `docs/systems/voice.md`), upload/storage janitor (see `docs/systems/uploads.md`), and federation peering/replication (see `docs/systems/federation.md`).

---

## 1. Pipeline Overview

Backspace ships as a single application container. In the default **All-in-One** deployment it is fronted by the bundled Caddy (automatic HTTPS); behind an operator's own reverse proxy or a tunnel, Caddy is dropped and the container is published on a host loopback port instead (see [Deployment modes](#deployment-modes) below). The application image is a **prebuilt multi-architecture image published to GHCR** — `docker compose pull` (install.sh's default path) fetches `ghcr.io/thezwiss/backspace` for `linux/amd64` or `linux/arm64`, so weak/ARM hosts skip the heavy local build; a from-source build is the fallback when the image can't be pulled.

### Prebuilt image (GHCR)

`.github/workflows/docker-publish.yml` builds and pushes the application image to `ghcr.io/thezwiss/backspace` on every `v*` tag (and on manual `workflow_dispatch`). It is deliberately **separate from** the desktop-installer workflow (`release.yml`): the two share the `v*` tag trigger but build entirely different artifacts and must not be entangled.

- **Multi-arch.** `docker/setup-qemu-action` + `buildx` build `linux/amd64,linux/arm64` in one push, so a Raspberry Pi pulls a native image instead of cross-building (the Vite build OOMs small ARM boxes).
- **Tags.** `docker/metadata-action` derives `{version}`, `{major}.{minor}`, `latest` (on `v*` tags), and `sha-<short>`. A `workflow_dispatch` with an extra `tag` input publishes that tag too (e.g. `latest` without cutting a release).
- **AGPL § 13 commit stamping is preserved.** The workflow resolves `git rev-parse --short HEAD` and passes it as `--build-arg BACKSPACE_COMMIT=…`, exactly like `install.sh`/`deploy.sh`, plus OCI labels (`source`, `licenses=AGPL-3.0-only`, `revision`). The pulled image therefore advertises its exact source version via `GET /api/instance/info`.
- **Auth.** The push authenticates with the built-in `GITHUB_TOKEN` (`permissions: packages: write`). The GHCR package must be set **public** once for unauthenticated `docker pull` to work.
- **Compose wiring.** `docker-compose.yml` declares **both** `image: ${BACKSPACE_IMAGE:-ghcr.io/thezwiss/backspace}:${BACKSPACE_IMAGE_TAG:-latest}` **and** `build: .`. `pull`/`up` uses the image; `up --build` (deploy.sh, or install.sh's fallback) builds from source and tags the result under the same ref. Operators pin a version or point at a fork's registry via `BACKSPACE_IMAGE` / `BACKSPACE_IMAGE_TAG`.

### Deployment modes

One installer, three modes, recorded as `DEPLOY_MODE` in `.env`. `install.sh` auto-detects (and, when ambiguous, prompts); a non-interactive run honors an explicit `DEPLOY_MODE`.

| Mode | Ports 80/443 | Topology | TLS | Voice |
|------|--------------|----------|-----|-------|
| `allinone` (default) | must be free | base `docker-compose.yml`: `backspace` + `caddy` (+ `livekit`) | bundled Caddy (Let's Encrypt) | ✅ with UDP media ports open |
| `proxy` | already taken | base **+** `docker-compose.proxy.yml`: `backspace` on `127.0.0.1:APP_PORT`, no Caddy | operator's reverse proxy | ✅ if operator proxies `/livekit` and opens media ports |
| `tunnel` | already taken | same overlay as `proxy` | tunnel provider (Cloudflare, Tailscale…) | ❌ WebRTC/UDP can't traverse a tunnel |

**The overlay (`docker-compose.proxy.yml`).** Layered on top of the base file it (1) publishes `backspace` on `127.0.0.1:${APP_PORT:-8080}:${PORT:-3000}` — loopback only, so nothing is exposed on a public interface — and (2) parks `caddy` in an inert profile (`_proxy_mode_no_caddy`) that is never activated, so Caddy does not start. It also removes the bundled Caddy address from the proxy allowlist default.

**`COMPOSE_FILE` wiring.** In proxy/tunnel mode install.sh writes `COMPOSE_FILE=docker-compose.yml:docker-compose.proxy.yml` into `.env`. Docker Compose reads `COMPOSE_FILE` from `.env`, so **every** later `docker compose …` command in the directory transparently uses both files — the operator (and the update commands) never need `-f` flags. All-in-One leaves `COMPOSE_FILE` unset (defaults to `docker-compose.yml`).

**Server proxy-awareness.** Backspace accepts a proxy hop only when its IP matches
`TRUSTED_PROXY_ADDRESSES` (comma-separated IP addresses or CIDRs) and the hop
is inside `TRUSTED_PROXY_HOPS` (0–4, default 1). Missing or malformed addresses
stop startup while forwarding is enabled. See [web-security.md](web-security.md)
section 9 for how Fastify derives the rate-limit key. Federation advertises
`PUBLIC_ORIGIN` when set, otherwise `https://${DOMAIN}`, independently of the
proxy settings.

- **Bundled Caddy.** Compose creates an `app` bridge and configures Caddy with
  the exact address `10.253.243.2`. The app trusts that address automatically.
  If its subnet conflicts with your routes or a Docker network, set
  `APP_NETWORK_SUBNET`, `APP_NETWORK_DYNAMIC_RANGE`, and `CADDY_PROXY_IP`
  together in `.env`. Pick a fixed address in the subnet outside the dynamic
  range and away from the gateway. The dynamic range leaves Caddy's address
  available when Backspace starts first. For an upgrade, run
  `docker compose up -d` for the stack so Backspace and Caddy both attach to the
  new bridge. The database, uploads and Caddy volumes keep their existing
  mounts. When changing the new bridge's IPAM later, recreate the bridge
  with `docker compose down` then `docker compose up -d`, keeping the volumes.
- **External proxy or tunnel.** Set `TRUSTED_PROXY_ADDRESSES` in `.env` before
  upgrading or starting the proxy overlay. The loopback address in the upstream
  URL is the destination on the host side. To identify the immediate peer,
  start the backend with `TRUSTED_PROXY_HOPS=0` while keeping the public edge
  closed. Send a private request through your real proxy to `/api/health` and
  read `req.remoteAddress` from `docker compose logs backspace`. With forwarding
  disabled this is the TCP connection source. The address can be a Docker
  gateway or shim. Trust it only
  if connections with that source can come solely from infrastructure you
  trust to write these headers. If another workload can connect with the same
  address, attach the proxy to the application network with a fixed,
  dedicated source IP instead and allowlist that IP. The same peer check applies
  to a reverse proxy in front of a native Backspace process.
- **CDN before a reverse proxy.** With an appending inner proxy, add the CDN's
  published proxy ranges alongside the immediate peer and set
  `TRUSTED_PROXY_HOPS=2`. For bundled Caddy, include its exact address in the
  explicit list and configure Caddy's `trusted_proxies` for the CDN so it
  preserves the required addresses. Keep the list current with the CDN.
- **Direct server.** Set `TRUSTED_PROXY_HOPS=0`; the app uses the TCP peer
  address and ignores forwarding headers. The direct DAST instance sets this
  explicitly. `pnpm dev` defaults to direct access when no proxy is configured.
  The Docker health check contacts the app
  over loopback without sending any forwarded headers.

**Custom public port.** When the public port is not 443, it goes into `DOMAIN` itself (`DOMAIN=chat.example.com:1443`). `DOMAIN` is the host clients type, and everything the instance advertises (`getOurOrigin()`, invite links, the generated `LIVEKIT_URL`) is built from it, so the port propagates with no second variable. Only `proxy` mode supports it: install.sh rejects a port in `allinone` (Caddy needs 80/443 for issuance; `docker-compose.yml` publishes only those) and in `tunnel` (the provider's edge answers on 443). The installer splits `DOMAIN_HOST` / `DOMAIN_PORT` for the DNS check and the printed snippets (`listen <port> ssl`, `server_name <host>`). The proxy must pass the `Host` header through unchanged: the nginx snippets use `$http_host`, because `$host` strips the port. The server itself never builds a URL from the request host (the tus `Location` is relative for exactly this reason, see uploads.md), so a proxy that mangles `Host` can only break what it terminates. Federation with a port in `DOMAIN` is not supported (see Known Limitations).

**Voice per mode.** LiveKit media is WebRTC over UDP and never flows through the HTTP proxy/tunnel — the media ports (`3478/udp` TURN, `7881/tcp` fallback, `50000-60000/udp` media) must be reachable from clients directly. All-in-One proxies LiveKit *signaling* through Caddy (`/livekit` → `host.docker.internal:7880`); a reverse-proxy operator must replicate that route (`/livekit` → `127.0.0.1:7880`, prefix stripped) **and** open the media ports. Over a tunnel, voice is unavailable and install.sh force-disables it. See `docs/systems/voice.md` for LiveKit tuning.

### Build: multi-stage Dockerfile

`Dockerfile` has three stages:

1. **`deps`** (`node:24-slim`): enables pnpm via corepack and produces the production dependency tree with `pnpm install --prod --frozen-lockfile` (`tsx` is a server runtime dependency). This is the only stage that installs `better-sqlite3`. It carries no C toolchain: the prebuilt binary ships inside the npm package and nothing is compiled.
2. **`builder`** (`node:24-slim`): installs just the frontend's dependency subset with `pnpm install --frozen-lockfile --filter @backspace/web...`, copies `shared`/`web` source, and runs `pnpm --filter @backspace/web build` to produce the static frontend (`packages/web/dist`). The filter keeps the server's dependencies out of this stage, so no toolchain is needed here either.
3. **`runtime`** (`node:24-slim`): installs `ffmpeg` (media) + `gosu` (privilege drop) only, with **no C toolchain**. Copies the production `node_modules` from `deps`, `shared` + `server` source, and the prebuilt `web/dist` from `builder`, creates `/app/data/uploads`, and runs the server **as the non-root `node` user** via `docker-entrypoint.sh` (which chowns `/app/data` as root, then `exec gosu node`) with `node --import tsx/esm src/index.ts` from `/app/packages/server`. It runs no `pnpm install` of its own.

**No package manager ships in the runtime stage.** It installs nothing from a registry, so `pnpm` is not activated there and the `npm`/`npx` that `node:24-slim` bundles are deleted. Both used to ride along unused, and together they accounted for 17 of the image's 20 fixable HIGH/CRITICAL scan findings, in code that never executed (see [security-scanning.md](security-scanning.md)). Anything a future change needs to install at build time belongs in `deps`, copied into `runtime` the way `better-sqlite3` already is.

**Why the `deps` stage exists.** It keeps the dependency install in one place, so the runtime stage copies a finished `node_modules` and runs no install of its own.

**Why the base is Node 24.** Node 20 reached end of life on 2026-04-30, and `docker-compose.yml` defaults self-hosters to the moving `latest` tag, so whatever the image runs is what lands on their machines. Node 24 is the active LTS and is one of the two legs of the CI matrix in `.github/workflows/ci.yml`, so the image runs a version the repo tests. Node 26 has a longer support runway but stays a Current line until 2026-10-28; moving to it belongs after that date, together with a CI leg for it.

**Why the image carries no C toolchain.** `better-sqlite3` 13.x is an N-API addon (`NAPI_VERSION=10`, which is why it declares `engines.node: >=22`) and publishes its prebuilt binaries inside the npm package itself: `prebuilds/linux-x64.node`, `linux-arm64.node`, the musl pair, darwin and win32. The binary is not tied to one Node ABI, so a Node major bump within the supported range needs no new asset, and the install downloads nothing beyond the package. That is why the `deps` stage installs neither `python3`, `make` nor `g++`, and it is also why the root `package.json` lists `better-sqlite3` under `pnpm.ignoredBuiltDependencies` rather than `onlyBuiltDependencies`: the package still carries a `binding.gyp`, and pnpm runs `node-gyp rebuild` on sight of one regardless of the package's `gypfile: false`, which on an image with no Python fails the build. Ignoring the build script is the correct call because there is nothing to build. Before changing the base again, confirm the `better-sqlite3` release still ships `prebuilds/linux-x64.node` and `prebuilds/linux-arm64.node` (`npm pack better-sqlite3@<version>` and list the tarball) and that its `engines.node` still admits the new major. If a future version drops a prebuild, the build fails at import time inside the container rather than falling back to a compile, and the toolchain has to come back together with the `onlyBuiltDependencies` entry.

Node 20 is no longer a supported runtime: `engines.node` is `>=22.12.0`, which is the floor every dependency in the tree declares (`better-sqlite3` 13 needs 22, `wrangler` and `miniflare` need 22, `@electron/rebuild` and `@electron/fuses` need 22.12), and CI tests 22 and 24.

**All three `FROM` lines are pinned by digest.** The digest is the one for the multi-arch index, not for a single platform's manifest, so the same pin resolves on `linux/amd64` and `linux/arm64`. The human-readable tag stays in the reference (`node:24-slim@sha256:...`) and the exact Node version is recorded in the comment above each stage. Renewing the pin means resolving the index digest again, `docker buildx imagetools inspect node:24-slim --format '{{.Manifest.Digest}}'`, and confirming the new image's Node major is still inside `better-sqlite3`'s `engines.node` range.

The server is run through `tsx` (no separate transpile step); TypeScript is executed directly at runtime.

**AGPL § 13 commit injection.** The runtime stage declares `ARG BACKSPACE_COMMIT` + `ENV BACKSPACE_COMMIT=$BACKSPACE_COMMIT` so the running build's git commit is baked into the image and read by `config.commit` (exposed via `GET /api/instance/info`). `docker-compose.yml` also declares it under `build.args: { BACKSPACE_COMMIT: ${BACKSPACE_COMMIT:-} }` (so a bare `docker compose build` picks it up from the environment). Both first-party build paths capture `git rev-parse --short HEAD` and feed it to the build:

- **`install.sh`** (the public first-time path) reads the commit from the checkout the operator cloned and passes it explicitly as `docker compose build --build-arg BACKSPACE_COMMIT=<sha>`. `--build-arg` is used instead of an exported env var because it survives the sudo/non-sudo `$COMPOSE` split (an exported var would be stripped by `sudo`). A tarball install (no `.git`) yields an empty arg → `null`.
- **`deploy.sh`** captures the commit locally (the remote has no `.git` after rsync) and exports it inline before the remote `docker compose up -d --build`.

Empty/unset → `config.commit` is `null` (local dev, tarball install, or git unavailable). The source URL itself is `config.sourceCodeUrl` (env `BACKSPACE_SOURCE_URL`, default upstream) — operators running a modified build MUST set it to their fork.

### Web bundle and the precache limit

The frontend's service worker (vite-plugin-pwa, `generateSW`) precaches the whole build so the app starts offline. Workbox leaves any file larger than `maximumFileSizeToCacheInBytes` out of the precache manifest with only a build warning, so a main chunk that outgrows the limit silently stops being cached. The limit is defined once, as `PRECACHE_MAX_FILE_BYTES` in `packages/web/src/build/precache.ts`, next to `PRECACHE_FILE_EXTENSIONS` (js, wasm, css, html: the file types the worker precaches, workbox's defaults written down), and `vite.config.ts` builds the worker with both (`globPatterns` comes from the extensions).

`scripts/check-precache-size.mjs` runs in CI's build job right after `pnpm build`. It reads the limit and the file types from that module (through Vite's `runnerImport`), lists the precached files from `packages/web/dist/sw.js`, adds any file under `dist/assets/` of a precached type that the manifest is missing (which is where a file over the limit ends up; a font or image was never a candidate, so it is not counted), and fails when any of them is larger than 90% of the limit. Run it locally the same way after a web build.

The settings panels (user settings, instance administration, space settings, and their mobile screens) are loaded on demand from `components/modals/lazySettingsPanels.tsx` and render inside its `SettingsPanelSuspense`. Their chunks are ordinary `.js` build assets, so the precache patterns cover them and they open offline. emoji-mart's data set is split out the same way (`utils/emojiData.ts`), but it is needed for the first render: `src/build/startupChunks.ts` adds a `modulepreload` link for it and for Discord's shortcode table to the built `index.html`, so both download alongside the main chunk, and `main.tsx` waits for them for at most one second before rendering. Past that, text shows shortcodes as written and converts when the names arrive (`useEmojiShortcodeNames` in `utils/emojiShortcodes.ts`). Voice stays in the startup bundle on purpose: joining a call or accepting one must not wait on a chunk fetch. When the check fails, split another surface that the first screen does not need the same way.

### Container hardening (non-root)

The runtime image runs as the unprivileged `node` user (uid 1000), not root. On
container start, `docker-entrypoint.sh` runs as root only long enough to `chown`
the `./data` bind mount to `node` (only entries not already node-owned, so it is
near-instant after the first boot), then drops privileges via `gosu` and execs the
server. The build toolchain (`python3`/`make`/`g++`) is not installed in the
runtime stage. `sharp` and `better-sqlite3` both load prebuilt binaries that
are installed in the separate `deps` stage and copied in, so neither needs a
compiler at any stage.
That keeps the runtime attack surface small. `ffmpeg` remains (a real runtime
dependency).

The published image carries an SBOM and SLSA provenance attestation, and the
amd64 image is scanned by Trivy before publish (report-only). Note: only the
amd64 image is scanned; the arm64 image is published unscanned.

**Minimum Docker version:** the attestation-bearing multi-arch image requires a
reasonably modern Docker to `pull` cleanly (Docker Engine 24+ recommended).
Very old daemons (≤ 20.10) may mishandle the `unknown/unknown` attestation
manifests. New installs via `install.sh` (get.docker.com) are fine.

**Upgrade note for existing self-hosters:** on the first start of the hardened
image, the contents of your host `./data` directory are chowned to uid 1000. This
is expected and idempotent. On an instance with a large `uploads/` tree on slow
storage (e.g. a Pi on SD), the **first** restart after upgrade may take noticeably
longer as this one-time chown runs before the server starts; subsequent boots only
touch not-yet-node-owned entries and are near-instant. If you previously accessed
`./data` on the host as a different user, adjust host-side access accordingly. `./restore.sh` continues to
work — it swaps files inside a throwaway root container, and root can rewrite the
now uid-1000-owned files.

**Release-gate (maintainer):** before the first `v*` tag that ships this image,
do a real `docker compose pull && docker compose up -d` on both an amd64 host and
the arm64 Pi to confirm the attestation-bearing image pulls cleanly on the actual
deployment Docker versions, and that the container boots non-root with a writable
`./data` on real Linux (the macOS Docker Desktop bind-mount ownership display is
not representative of Linux behaviour).

### Run: `docker compose up -d --build`

`docker-compose.yml` defines:

| Service | Image / Build | Role |
|---------|---------------|------|
| `backspace` | `build: .` | The application server. Binds `./data:/app/data` (DB + uploads + backups), reads `.env`, sets `DB_PATH=/app/data/backspace.db` and `UPLOAD_DIR=/app/data/uploads`. `restart: unless-stopped`. |
| `caddy` | `caddy:2.11.1-alpine` | Reverse proxy with automatic HTTPS. Owns ports 80/443. `depends_on: backspace` with `condition: service_healthy`. |
| `livekit` | `livekit/livekit-server:v1.9.11` | Voice/video SFU. `network_mode: host`. Activated only when `COMPOSE_PROFILES=voice`. |

**Health-gated startup.** The `backspace` service declares a healthcheck that polls `/api/health` (a route registered in `packages/server/src/index.ts`) every 30 s with a 30 s `start_period`. Caddy does not start proxying until the app reports healthy, so a deploy never routes traffic to a half-initialized server. The same healthcheck is duplicated in the `Dockerfile` `HEALTHCHECK` directive so the container reports health even when run outside Compose.

### Caddy

`Caddyfile` reads `{$DOMAIN}` from the container environment (injected by Compose from `.env`) and:
- Strips a `/livekit/*` prefix and reverse-proxies LiveKit signaling to `host.docker.internal:7880` (LiveKit runs in host networking).
- Reverse-proxies everything else — API, WebSocket, and the static frontend — to `backspace:3000` over the application bridge.

Caddy provisions and renews TLS certificates automatically for `DOMAIN`; the persisted ACME state lives in the `caddy-data` / `caddy-config` named volumes.

### First-time setup: `install.sh`

`./install.sh` is the interactive installer for a fresh Linux host. It prompts for the domain, whether to enable voice, and an instance name (each skippable via the `DOMAIN` / `ENABLE_VOICE` / `INSTANCE_NAME` env vars for a non-interactive run), generates a `JWT_SECRET`, writes `.env`, optionally configures LiveKit (`livekit.yaml` + `COMPOSE_PROFILES=voice`), and brings the stack up.

**Mode selection.** Before configuring, it determines the deployment mode (precedence: explicit `DEPLOY_MODE` env → existing `.env` → auto-detect + prompt). Auto-detection checks whether ports 80/443 are free — and does so **Docker-aware**: it consults both `ss` *and* `docker ps` published ports, because a host running Docker with the userland proxy disabled DNATs 80/443 via iptables with **no listening socket for `ss` to see** (a box whose Caddy already owns those ports would otherwise be misread as "ports free"). When 80/443 are free it offers All-in-One (default); when taken it never dead-ends — it explains what holds them and steers to `proxy`/`tunnel`. In proxy/tunnel mode it auto-picks a free loopback `APP_PORT` (scanning past commonly-taken 3000/8080), force-lowers `MAX_UPLOAD_SIZE` to 90 MB for `tunnel` (Cloudflare's 100 MB body cap), and force-disables voice for `tunnel`.

**Image acquisition.** By default it pulls the prebuilt image (`docker compose pull backspace`). If the pull fails but a usable image is already present on the host (a prior run, an air-gapped `docker load`, or a previous from-source build tagged under the ref) it uses that copy rather than forcing a needless rebuild; only if neither pull nor a local image is available does it fall back to `docker compose build` (or when `BACKSPACE_BUILD=true` forces a source build, e.g. a fork). The commit is captured from the checkout and passed as `--build-arg BACKSPACE_COMMIT=<sha>` on the build path.

**Reverse-proxy / tunnel output.** In proxy/tunnel mode the post-deploy check verifies the app answers on `127.0.0.1:APP_PORT` (TLS is the operator's edge's job, not ours to test), and the summary prints paste-ready nginx / Caddy / Traefik snippets (proxy) or a `cloudflared` ingress rule (tunnel), each with WebSocket upgrade, `X-Forwarded-*`, and a body-size cap matching `MAX_UPLOAD_SIZE` already correct — plus the `/livekit` route and media ports when voice is on.

**Post-install HTTPS reachability check.** The container healthcheck only proves the app is up *inside* Docker — not that `https://DOMAIN` actually works, which additionally requires Caddy to have obtained a publicly-trusted certificate (DNS pointing here **and** ports 80/443 reachable from the internet). After the stack is healthy, the installer verifies this and reports it honestly instead of always printing success:

- It polls `curl -fsS --resolve DOMAIN:443:127.0.0.1 https://DOMAIN/api/health` for ~30 s. Using `--resolve` connects to the **local** Caddy while presenting the real SNI/Host and performing full certificate verification, so a pass proves a valid public cert is installed *and* the app answers over TLS. This is deliberately **hairpin-safe**: many self-hosted boxes cannot reach their own public address (router NAT hairpin), so a plain external self-request would false-negative even when the site is fine for everyone else.
- **Live** → the summary shows `HTTPS: Live`. **Not live yet** → `HTTPS: Not live yet` plus guidance (point DNS here, open/forward ports 80/443, watch `docker compose logs -f caddy`); Caddy keeps retrying and HTTPS comes up automatically once both are in place.

**Telemetry environment.** Two variables, neither required. Full detail in [telemetry.md](telemetry.md).

| Var | Default | Meaning |
|-----|---------|---------|
| `TELEMETRY` | _(unset)_ | Read by `install.sh` only, for unattended installs. `on` or `off` runs the same transition the admin route runs (`setTelemetryEnabled` in `packages/server/src/telemetry/state.ts`), written into the running container after the health check the same way the instance name is; `on` for an instance that is already on keeps its id and its last reported day. Any other value prints an error and changes nothing. Unset, the installer writes nothing and the admin panel asks after the first login. The running server never reads it. |
| `TELEMETRY_ENDPOINT` | `https://hello.backspacechat.com` | Receiver base URL for the daily ping, read by the server and by the metrics collector. Point it at a local `wrangler dev` to test end to end. |

**Space directory environment.** One variable, not required. Full detail in [directory.md](directory.md).

| Var | Default | Meaning |
|-----|---------|---------|
| `DIRECTORY_ENDPOINT` | `https://explore.backspacechat.com` | Hub base URL for the opt-in space directory, read by the server only. Unset means the project hub. **Set to an empty string to disable the feature**: the pinger does not start and the Explore page's Outer Space section is absent (the proxy answers `404 directory_disabled`), for forks and air-gapped installs. Point it at a local `wrangler dev` to test end to end. Listing itself is a database setting an admin switches on in Instance settings; nothing in the environment lists anything. |

### Redeploy: `deploy.sh [pi|vm|all]`

`./deploy.sh` is Heidi's redeploy helper for the two live instances — `nova.ddns.net` (Raspberry Pi) and `orbit.ddns.net` (VM). It does **not** build locally; it `rsync`s the working tree to the target (excluding `node_modules`, `.env`, `data/`, build output, and a list of local-only paths) and then runs `docker compose up -d --build` on the remote so the image is rebuilt in place. Targets:

| Arg | Target |
|-----|--------|
| `pi` / `--local` / `--remote` | Raspberry Pi (auto-detects LAN vs. public DNS, or forced) |
| `vm` / `beta` / `orbit` | Beta VM |
| `all` / `both` (default) | Both, in parallel |

The `data/` directory is excluded from the rsync, so application data on each box is never overwritten by a deploy.

### Update a running instance: `update.sh`

The operator-facing update path, and what the admin Updates panel points at.

```
./update.sh              Update, with one confirmation prompt
./update.sh --check      Report whether an update exists. Changes nothing
./update.sh --yes        Update without prompting (ssh, cron)
./update.sh --no-backup  Skip the pre-update snapshot. Not recommended
```

Sequence:

1. **Preflight.** Docker reachable (falls back to `sudo` the way `install.sh` does), Compose v2 present, `.env` and `docker-compose.yml` present, and the compose project actually defines a `backspace` service. `COMPOSE_FILE` lives in `.env`, so proxy and tunnel installs resolve both files with no `-f` flags.
2. **Record the rollback point.** `docker inspect` for the running container's image ID. Refuses to proceed if it cannot determine one.
3. **Resolve the target reference.** `docker compose config --images backspace`, which is **not** necessarily the reference the running container was created from. An operator who repins `BACKSPACE_IMAGE_TAG` changes the former without touching the latter, and rolling back against the running container's reference would restore the old image under a name compose no longer looks at, bringing the failed version straight back up.
4. **Refresh the checkout, tolerantly.** No `.git` (an rsync-deployed host) says so and carries on. A dirty tree or a diverged branch refuses to pull, says why, and carries on. Local edits are never clobbered, and the image update still applies.
5. **Back up.** Calls `./backup.sh`. **The one step whose failure is fatal**, because everything after it is only safe to attempt because it happened.
6. **Fetch.** `docker compose pull backspace`, or `docker compose build backspace` on a from-source install, chosen from `BACKSPACE_INSTALL_CHANNEL` and falling back to inferring it from the image reference.
7. **Skip a no-op.** If the fetched image ID equals the recorded one and Caddy needs no bridge migration, report and exit 0 without restarting. Restarting a chat server for nothing disconnects everyone in a voice call.
8. **Restart.** `docker compose up -d backspace`. If bundled Caddy is running on the old bridge, the updater also names `caddy` so the two services move together. **The services are named explicitly and `--remove-orphans` is never passed.** Compose actively suggests that flag on hosts running other containers in the same project, and following it would delete them. Both live instances run co-hosted services behind the same Caddy, so this is a real deletion, not a hypothetical one.
9. **Health gate.** Polls `docker inspect` for `healthy`, up to 180s. The compose healthcheck is `interval: 30s, retries: 5, start_period: 30s`, so anything under roughly 120s would produce false failures. On timeout it prints the container state, the last health-probe output, and the tail of the logs.
10. **Verify the version moved.** Reads `/api/instance/info` through the container and compares against the pre-update value. A container that comes up healthy while still running the old code is a failed update, and this is the only check that catches it.
11. **Roll back on failure.** Re-tags the recorded image ID to the target reference, recreates the selected services, waits for healthy, and reports both the failure and the restored version. It then warns that the local tag now points at the previous image and should be restored with `docker compose pull backspace` once the problem is fixed.

`--check` is read-only. It reports the running version and the install channel, then looks up the latest release tag from the GitHub API with `curl` or `wget` and compares. It touches no Docker state and degrades to a plain statement of the running version when neither tool is available.

**Rehearsed end to end** on a live throwaway instance before shipping: a real update, a no-op re-run, and a deliberately broken update (image repinned at `alpine:3.20`) that failed the health gate and rolled back to a healthy instance on the previous image. Co-hosted containers were untouched throughout.

Two shell traps this script exists on the far side of, worth knowing before editing it:

- **`grep -q` under `set -o pipefail`.** `grep -q` exits at its first match, which SIGPIPEs the upstream command and fails the pipeline. `docker compose config --services | grep -qx backspace` reported "no backspace service" against a compose file whose *first* listed service is backspace. Membership is now tested with a bash `contains_line` helper. The same applies to any `… | head -1` without a trailing `|| true`.
- **`sed -i`** differs between GNU and BSD. `install.sh`'s `record_install_channel` rewrites `.env` through a temp file instead.

---

## 2. Admin Bootstrap

**There is no default/seed admin account.** A fresh instance starts with zero users. Admin is granted by registration order, with a recovery net for the case where every admin is later deleted.

### First registered user becomes admin

In `packages/server/src/routes/auth.ts`, registration computes:

```ts
const userCount = db.select().from(schema.users).all().length;
const isFirstUser = userCount === 0 && !homeInstance;
// ...
isAdmin: isFirstUser ? 1 : 0,
```

The very first **locally-registered** user (`userCount === 0` **and** `!homeInstance`) is created with `isAdmin = 1`. The `!homeInstance` guard is a federation invariant: a replicated user (one whose identity is homed on another instance) is never an admin of *this* instance, even if they happen to be the first row written. This means the operator simply registers the first account after install to obtain admin rights — no credentials are printed, shipped, or stored anywhere.

### Recovery net: `ensureDefaults` re-promotes the earliest user

`ensureDefaults` (`packages/server/src/db/migrate.ts`) runs on **every boot**, after migrations. Among its idempotent invariants:

```ts
const anyAdmin = db.prepare('SELECT id FROM users WHERE is_admin = 1 LIMIT 1').get();
if (!anyAdmin) {
  const firstUser = db.prepare('SELECT id FROM users ORDER BY created_at ASC LIMIT 1').get();
  if (firstUser) db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(firstUser.id);
}
```

If the instance ever ends up with **no admins** (e.g. the sole admin deleted their account), the next restart promotes the earliest-registered remaining user back to admin. This guarantees an instance can never become permanently un-administerable. It does **not** run when an admin already exists, so it never overrides the operator's chosen admin set during normal operation.

### Seed-admin remediation (legacy instances only)

Instances installed **before** the no-seed-admin change still carry a local `admin` account whose password may be the old default `admin123`. That account cannot simply be deleted — the seeded admin **owns the default space**, so removing it would orphan the space. Instead, rotate its password with the remediation script:

```bash
docker exec -w /app/packages/server backspace \
  node --import tsx/esm src/scripts/remediate-seed-admin.ts
```

Behavior (`packages/server/src/scripts/remediate-seed-admin.ts`):

- **Targets only the local seed admin** — `username = 'admin'` with `home_instance IS NULL` and `is_admin = 1`. Replicated/federated users are never touched.
- **Rotates only `admin123`.** It verifies the current hash against `admin123`; if the password has already been changed, it is a **no-op** ("nothing to do"). It is fully idempotent — safe to run repeatedly.
- **Never deletes** the account (the default-space ownership constraint above).
- On rotation it generates a 24-character random password, updates the hash, prints the new password to stdout, **and** writes it to `data/seed-admin-rotated.txt` (mode `0600`, **root-owned** — the script runs via `docker exec`, which bypasses the entrypoint's gosu drop and runs as root, so this file is uid 0 until the next container restart re-chowns it). **Store the password somewhere safe, then delete `data/seed-admin-rotated.txt`** (a non-root host user may need `sudo`).

> **Note — sessions are not invalidated.** Rotation changes the stored password hash only; it does **not** revoke existing JWTs. An already-logged-in admin session survives until the token expires (`JWT_EXPIRES_IN`, default 30 days). Rotation closes off *future* logins with the old password; it does not eject a currently active session. If you must terminate live sessions immediately, rotate `JWT_SECRET` (which invalidates **all** tokens instance-wide) and restart.

Remediation applies only to pre-change instances; newly installed instances never have a seed admin and need none of this.

---

### Upload storage

Backspace stores finalized media in `UPLOAD_DIR` by default. To use Amazon S3 or an S3-compatible service, create a private bucket and dedicate one prefix to each Backspace instance. **Anyone with an upload URL can read that file through Backspace, and cleanup can delete unreferenced files under this prefix.** Keep backups and other applications' data elsewhere.

Set these values in `.env`. Compose already passes this file to the server.

```dotenv
STORAGE_BACKEND=s3
S3_BUCKET=chat-media
S3_REGION=eu-west-1
S3_PREFIX=backspace/uploads/
```

For a compatible provider, set `S3_ENDPOINT` to its service URL, for example `https://objects.example.org`. Set `S3_FORCE_PATH_STYLE=true` when the service expects the bucket in the URL path. Use the signing region specified by the provider. The default region is `AWS_REGION` or `us-east-1`. The default prefix is `backspace/uploads/`. Use letters, digits, dots, underscores and hyphens in each path segment.

The server uses the [AWS SDK credential chain](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html). Give the server an IAM role or set `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` and, for temporary credentials, `AWS_SESSION_TOKEN`. Grant `s3:ListBucket` on the bucket scoped to the prefix, plus `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject` and `s3:AbortMultipartUpload` on objects under it. A lifecycle rule to abort incomplete multipart uploads can reclaim parts left by crashes.

Keep the data volume mounted. SQLite, snapshots, resumable sessions and temporary media processing still need disk space. Back up the object prefix separately and restore it alongside the matching database. With bucket versioning enabled, retention of old versions and delete markers follows the bucket's lifecycle policy.

#### S3 transfer settings

For files of at least 64 MiB, `S3_PART_SIZE_MIB` sets the target part size in MiB (5–128, default 32). Smaller files use 5 MiB parts. `S3_UPLOAD_CONCURRENCY` limits parallel part requests per file (1–8, default 4). Both settings apply to direct uploads and queue workers. They are independent of the browser request size.

Allow memory for the part size multiplied by concurrency per active file, plus streaming and application overhead. At the defaults, two busy queue workers can have 256 MiB of part data in flight between them. Concurrent direct uploads need additional memory.

#### Optional local upload queue

By default (`S3_UPLOAD_QUEUE_BYTES=0`), Backspace waits for S3 to confirm uploads. For a faster response on a slow S3 connection, set `S3_UPLOAD_QUEUE_BYTES=2147483648` for a 2 GiB queue. Backspace starts sending complete parts to S3 while the browser is still uploading. The server buffers any backlog on disk and can serve the complete local file while S3 finishes. The composer shows processing progress and enables sending only after S3 confirms the original and any preview. **Until the copy succeeds, the server disk holds the only copy of an acknowledged upload.** Use a persistent volume, keep the queue in backups and monitor the log for retry warnings.

The budget covers reserved upload sizes and completed files awaiting S3 across the instance. Files that do not fit continue through the direct S3 path. Allow separate space for resumable sessions and media processing. The queue lives in `UPLOAD_DIR/.s3-queue/`, outside the temporary session sweeps. Run one server per upload directory.

To disable the queue, set the budget to zero and restart. Existing files continue draining. Before changing the backend, bucket, prefix or endpoint, leave the original configuration running until the queue contains no files. The server keeps separate directories per destination to avoid copying pending data to a different bucket.

#### Switching an existing installation

Changing the backend selects a single store. Backspace neither copies old files automatically nor falls back to disk when S3 fails. The database keeps the same filenames and clients keep the same URLs.

1. Stop Backspace and back up the database and current media. Keep the local `.tus/` directory in place for resumable sessions.
2. Copy the completed uploads, thumbnails and `stickers/` directory into an empty prefix, preserving relative names. For the default Compose paths, run the following with the AWS CLI configured for your provider.

   ```sh
   aws s3 sync ./data/uploads/ s3://chat-media/backspace/uploads/ --exclude '.tus/*' --exclude '.s3-queue/*' --exclude '*.webp.*.tmp' --no-follow-symlinks
   ```

3. Check the copied files, update `.env` and recreate the server with `docker compose up -d --force-recreate backspace`. Verify an old file, a sticker, a new upload and the admin storage overview before retiring the previous copy.
4. To return to local storage, stop the server, copy the current prefix into a clean upload directory, retain local resumable sessions and set `STORAGE_BACKEND=local` before restarting. Include any files written since the switch.

## 3. Database Backups

Backspace takes **DB-only** SQLite snapshots via `VACUUM INTO`, which produces a consistent, fully-checkpointed copy of the live database without locking it for the duration of a file copy. Snapshots live in `data/backups/` (configurable). Uploads and other files under `data/` are **not** included — see the same-disk limitation below.

### Triggers

| Trigger | Where | Reason tag | When |
|---------|-------|-----------|------|
| **Pre-migration** | `packages/server/src/db/index.ts` (`initDatabase`) | `pre-migration` | On startup, **only when a migration is actually pending** or a boot pass is about to rewrite rows (see gating). |
| **Scheduled** | `packages/server/src/utils/backupWorker.ts` (`startBackupWorker`) | `scheduled` | Every `BACKUP_INTERVAL_HOURS`, via an `unref`'d `setInterval`. |
| **Manual** | `./backup.sh` → `src/scripts/snapshot.ts` | `manual` | On demand by the operator. |

Snapshot filenames encode a millisecond-precision UTC timestamp and the reason tag — `backspace-<ts>-<reason>.db` — so they sort chronologically and never collide (`createSnapshot` disambiguates with a counter on the rare same-millisecond collision, since `VACUUM INTO` refuses to overwrite an existing file).

### Pre-migration snapshot: gated and fail-closed

The pre-migration snapshot is deliberately conservative:

- **Gated on a pending migration.** `initDatabase` snapshots only when **(a)** the DB file already existed before this boot (captured *before* opening the handle, since opening creates the file — a post-open check would snapshot an empty 0-row DB on first boot) **and (b)** `hasPendingMigrations(sqlite, migrationsFolder)` returns true. `hasPendingMigrations` (`db/pendingMigrations.ts`) compares the applied-migration count in `__drizzle_migrations` against the journal's entry count; a missing table (pre-drizzle / empty DB) counts as pending. Because schema history is stable across most restarts, this avoids churning the pre-migration retention with identical copies on every reboot.
- **Boot passes that rewrite rows take it too.** After migrating, `initDatabase` runs passes that repair stored data: the 1-on-1 DM key backfill (dm-system.md) and the stored permission normalisation (permissions.md, "Stored form"). Each calls `snapshotBefore` only when it is about to change a row, before the first write, so a clean database gets no snapshot; one snapshot per boot covers the migration and every pass.
- **Fail-closed: a snapshot failure aborts startup by design.** If the snapshot throws (e.g. **disk full**), `initDatabase` logs and **re-throws — the migration does not run and the server does not start.** The box stays on the *old* code with its data intact until the operator frees space and restarts. **Backspace never migrates the schema without first securing a backup.** This is intentional: a failed-but-applied migration on an unbacked-up DB is the one unrecoverable scenario, so we refuse to enter it.

`BACKUP_DISABLED=true` turns off both the pre-migration snapshot **and** the scheduled worker (the gate at the top of `initDatabase` and the early return in `startBackupWorker`). Use it only when an external backup system owns `data/`.

### WAL checkpoint on shutdown

On `SIGINT`/`SIGTERM` the server calls `closeDatabase()` (`index.ts` shutdown handler), which checkpoints the WAL so the on-disk `backspace.db` is a complete, self-contained file. This keeps host-side copies of `data/backspace.db` consistent even without going through `VACUUM INTO` (e.g. an off-box host backup of the whole `data/` directory taken while the container is stopped).

### Configuration

All vars are parsed in `packages/server/src/config.ts` under `config.backup`. Defaults shown.

| Var | Default | Meaning |
|-----|---------|---------|
| `BACKUP_DIR` | `<dir(DB_PATH)>/backups` (i.e. `data/backups`) | Where snapshots are written. |
| `BACKUP_INTERVAL_HOURS` | `24` | Scheduled-snapshot cadence. |
| `BACKUP_KEEP_SCHEDULED` | `7` | Scheduled snapshots retained (newest-first). |
| `BACKUP_KEEP_PREMIGRATION` | `5` | Pre-migration snapshots retained. |
| `BACKUP_KEEP_MANUAL` | `10` | Manual snapshots retained. |
| `BACKUP_OFFSITE_CMD` | _(unset)_ | Off-box replication hook (see below). |
| `BACKUP_DISABLED` | `false` | Disable all automatic snapshots. |

### Retention / pruning

`pruneSnapshots()` enforces per-reason retention independently: it lists each reason's snapshots newest-first and unlinks everything past the keep count for that reason. Pruning runs after each **scheduled** and **manual** snapshot. (The pre-migration trigger does not prune inline — its own retention is enforced the next time a scheduled/manual snapshot prunes, and migrations are infrequent.) A failed prune is logged but never fatal.

### Off-box replication hook

After writing a snapshot, `createSnapshot` invokes `BACKUP_OFFSITE_CMD` (if set). The command is run as `sh -c '<cmd> "$1"'` with the new snapshot's absolute path passed as `$1`, so your command is **appended** the snapshot path as a trailing argument (and may also reference `"$1"` explicitly for full control over the destination). This is **best-effort**: failures are logged, never fatal, and run asynchronously. Examples:

```bash
# Each resolves to:  <cmd> "<absolute snapshot path>"
BACKUP_OFFSITE_CMD='rclone copy --quiet'        # → rclone copy --quiet "<snapshot>"  (dest must be in cmd, see below)
BACKUP_OFFSITE_CMD='aws s3 cp'                   # → aws s3 cp "<snapshot>"            (append the bucket, see below)

# When you need to control the destination, reference "$1" yourself:
BACKUP_OFFSITE_CMD='rclone copyto -- "$1" remote:backspace/$(basename "$1")'
BACKUP_OFFSITE_CMD='aws s3 cp -- "$1" s3://my-bucket/backspace/'
BACKUP_OFFSITE_CMD='rsync -a -- "$1" backup-host:/srv/backspace-backups/'
```

### Same-disk limitation (important)

Local snapshots live on the **same disk** as the live DB. They protect against:

- A bad migration (you can restore the pre-migration snapshot).
- Logical corruption or accidental data deletion.

They do **not** protect against **hardware loss** (disk failure, the box being destroyed). The snapshot dies with the disk that held the original.

> **To survive hardware loss you must replicate off the box.** Use `BACKUP_OFFSITE_CMD` to copy snapshots or back up `data/` from the host. A host backup includes local uploads. Protect S3 media separately as described in [Upload storage](#upload-storage).

---

## 4. Restore

Restores are driven by `./restore.sh` from the host. Because `data/` (including `backspace.db` and `data/backups/`) is **container-owned (uid 1000)** via the bind-mount, the host user cannot rewrite those files directly — so the actual swap runs inside a throwaway root `alpine` container that mounts `data/`.

### List snapshots

```bash
./restore.sh
```

Lists every `*.db` in `data/backups/` newest-first with its size, and prints the restore command. (No arguments = list-and-exit; it never modifies anything.)

### Restore a snapshot

```bash
./restore.sh <snapshot-filename>
```

The argument is reduced to a basename — restore is always **from** `data/backups/`. After a `y/N` confirmation, the script performs:

1. **`[1/3]` Stop the `backspace` container** (`docker compose stop backspace`) so nothing is writing to the DB.
2. **`[2/3]` Swap inside a root `alpine` container** (`docker run --rm -v ./data:/data alpine sh -c …`):
   - **Pre-restore copy** — if `data/backspace.db` exists, copy it to `data/backups/backspace-<ts>-pre-restore.db` so the pre-restore state is recoverable.
   - **Clear WAL/SHM** — `rm -f data/backspace.db-wal data/backspace.db-shm` so stale sidecar files don't corrupt the restored DB.
   - **Install** — copy the chosen snapshot over `data/backspace.db`.
3. **`[3/3]` Start the container** (`docker compose start backspace`). On boot the server checkpoints/opens the restored DB and the healthcheck reports status (`docker compose logs -f backspace`).

The pre-restore copy means a mistaken restore is itself undoable: the previous DB is preserved as a `*-pre-restore.db` snapshot in `data/backups/`.

> The `pre-restore` reason tag is **not** in the auto-pruned reason set (`pre-migration` / `scheduled` / `manual`), so pre-restore copies are retained until manually cleaned up. Periodically prune old `*-pre-restore.db` files by hand if disk is tight.

### Restoring an older snapshot into a newer build

A snapshot only carries the schema of the build that wrote it. On boot `initDatabase()` re-runs `migrate()`, so a snapshot taken before a migration is brought forward automatically and the restore itself works. What a restore always costs is the **data** written between the snapshot and now.

One case is worth calling out because the loss is silent rather than visible. `user_federation_credentials` (migration `0011`) holds the per-remote secret each user's client presents on other instances (`auth.md` §5b). Restoring a snapshot from before those rows were written leaves the remote accounts holding secrets this instance no longer knows:

- The client self-heals **while a remote token is still valid** — the credential comes back with `provisioned_at` NULL, so `ensureRemoteCredential` rotates that remote account onto a freshly issued secret with no user interaction.
- Where the token has already expired, the user re-authenticates once through the per-instance login form on that connection. Nothing is permanently lost; nobody is locked out.

No action is required after a restore. Watch `docker compose logs -f backspace` for `[federation] Credential migration deferred` lines, which name any connection that could not be reconciled yet.

---

## 5. Image Pinning & Upgrades

The third-party images are **pinned to explicit tags** in `docker-compose.yml`, never `latest`:

| Service | Pinned image |
|---------|--------------|
| `caddy` | `caddy:2.11.1-alpine` |
| `livekit` | `livekit/livekit-server:v1.9.11` |

Pinning makes deploys reproducible — a rebuild pulls the exact same proxy/SFU version every time, so an upstream release can't silently change behavior under you.

The `backspace` image itself defaults to `ghcr.io/thezwiss/backspace:latest` (`BACKSPACE_IMAGE` / `BACKSPACE_IMAGE_TAG`). `latest` is chosen for a frictionless first install, but it is a **moving** tag: operators who want reproducible upgrades should pin `BACKSPACE_IMAGE_TAG` to a released version (e.g. `1.0.0`) in `.env` and bump it deliberately. On the source-build paths (`deploy.sh`, `install.sh`'s fallback) the image is built from the `Dockerfile`, which pins the `node:24-slim` base by digest.

**Upgrade procedure:** bump the tag in `docker-compose.yml` → test the new version (locally or on one box) → redeploy. Concretely:

1. Edit the image tag in `docker-compose.yml` (e.g. `caddy:2.11.1-alpine` → `caddy:2.12.0-alpine`).
2. Deploy to **one** box first (`./deploy.sh vm`) and verify `/api/health` is healthy and (for LiveKit) that voice still connects.
3. Once verified, roll it to the other box (`./deploy.sh pi`, or `./deploy.sh all` going forward).

Never pin to a floating tag like `latest` or a bare major — it defeats reproducibility and turns every rebuild into an uncontrolled upgrade.

---

## 6. Known Limitations (out of scope)

These are accepted constraints of the current deploy model, documented so operators aren't surprised:

- **`deploy.sh` still builds on each target host.** The public `install.sh` path now defaults to the prebuilt GHCR image (multi-arch, so a Pi pulls a native image), but `deploy.sh` — Heidi's rsync-then-`up -d --build` helper for `nova`/`orbit` — deliberately builds from the rsynced working tree on the box (it caps the build cache and prunes old images to compensate). A native-module or toolchain regression can still surface on ARM but not x86, or vice-versa, on that path; the CI multi-arch build catches most such regressions before release.
- **A deploy causes brief downtime + WebSocket reconnect.** `docker compose up -d --build` rebuilds and recreates the `backspace` container; while it restarts, the server is briefly unavailable and every connected client's WebSocket drops and must reconnect. There is no rolling/zero-downtime deploy. Clients reconnect automatically, but in-flight requests during the swap can fail.
- **Open clients switch to a new web build within about a minute of the deploy, by reloading.** A client in a voice channel or DM call (including one still ringing) keeps running the old build until the call ends, then reloads onto the new one. While any tab in a browser has a call, the other tabs of that browser wait with it. The web and desktop clients behave the same way.
- **Federation does not carry a port in `DOMAIN`.** The identity helpers (`extractDomain`, the `homeInstance` validation on registration, the hostname comparisons in the federation routes) work on the bare hostname, so two instances that differ only by port would collide and a ported instance cannot register replicated users on a peer. Single-instance use on a custom port is supported; federating such an instance needs the identity audit that `normalizeOriginForCompare` already notes as tracked.
- **`deploy.sh all` can mask one host failing.** The `all` target runs both deploys in parallel (`deploy … & deploy … & wait`). The visible "Deployment complete." is printed regardless of whether one host's build failed mid-stream; the failure scrolls by in the interleaved output. After an `all` deploy, **confirm `/api/health` on both boxes** rather than trusting the final line. For a high-stakes change, deploy to one box at a time.

---

## 7. Quick Operator Reference

| Task | Command |
|------|---------|
| First-time install | `./install.sh` (or `DOMAIN=chat.example.com DEPLOY_MODE=proxy ./install.sh`) |
| Update (prebuilt image — default) | `git pull && docker compose pull && docker compose up -d` |
| Update (from source / fork) | `git pull && docker compose up -d --build` |
| Redeploy both boxes | `./deploy.sh all` |
| Redeploy one box | `./deploy.sh pi` / `./deploy.sh vm` |
| Bring stack up manually | `docker compose up -d` (proxy/tunnel: `.env`'s `COMPOSE_FILE` auto-adds the overlay) |
| Check health | `curl -fsS https://<domain>/api/health` |
| Take a manual snapshot | `./backup.sh` |
| List snapshots | `./restore.sh` |
| Restore a snapshot | `./restore.sh <snapshot-filename>` |
| Rotate legacy seed admin | `docker exec -w /app/packages/server backspace node --import tsx/esm src/scripts/remediate-seed-admin.ts` |
| Grant first admin (fresh instance) | Register the first account; it becomes admin automatically. |
