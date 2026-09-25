# Native feasibility spike: push without Google services, and background voice

Task P0.8 of the mobile app run. The phase 3 plan-writing stage reads this document before it writes its briefs.

**Question 1, push:** `works with a caveat`. A UnifiedPush message reached the throwaway app through a locally run ntfy server. It arrived when the app was in the background, after its process was killed, after it was force-stopped, and after it was force-stopped in forced deep Doze. Google Play services were disabled, and an egress guard rejected every connection to a public address; the only traffic that left the emulator for the outside was DNS lookups through its resolver (see "The egress guard"). The caveat is size: ntfy forwards at most 4096 bytes of a push body and cuts anything longer without an error. Evidence: `reports/P0-spike/run-notes.txt`, `reports/P0-spike/spike-lines-A3.txt`, `reports/P0-spike/spike-lines-A4-doze.txt`, `reports/P0-spike/push-notifications.png`.

**Question 2, background voice:** `works`. A LiveKit participant published a synthetic tone from a `microphone` foreground service. It stayed published and kept sending about 50 RTP packets a second for five minutes with the app in the background and the screen off. A second five-minute run in forced deep Doze gave the same result. The server saw the participant and the unmuted track at every sample. No log line shows the system killing, freezing or throttling the app. Evidence: `reports/P0-spike/run2-spike-lines-voice.txt`, `reports/P0-spike/run2-voice-server-samples.ndjson`, `reports/P0-spike/run3-spike-lines-voice.txt`, `reports/P0-spike/run3-voice-server-samples.ndjson`.

Evidence paths are relative to the integration worktree `/Users/jbraun/backspace-mobile`. `reports/` is git-excluded, so the evidence exists on that machine only. `reports/P0-spike/scratch/` holds the throwaway app's sources and the host scripts exactly as they ran. They hard-code two paths from the run, so they are rerun from rewritten copies; "Reproducing" at the end gives the commands.

## Setup, with versions

Everything ran on 2026-09-25 on the run's Mac (Apple silicon, macOS 26.1), under `scripts/mobile/with-device.sh android`.

| Piece | Version and origin |
|---|---|
| Emulator | Android emulator 37.1.11.0, AVD `backspace-pixel` from `devices.env`, booted by `scripts/mobile/boot-android.sh` (`-no-window -no-audio -no-snapshot -gpu swiftshader_indirect`) on `emulator-5580` |
| System image | `system-images;android-36;google_apis;arm64-v8a`, API 36, Android 16, fingerprint `google/sdk_gphone64_arm64/emu64a:16/BE2A.250530.026.F3/13894323:userdebug/dev-keys` (`reports/P0-spike/device.txt`) |
| Throwaway app | The P0.7 recipe (Capacitor 8.5.2, `npx cap add android`) at `/tmp/backspace-p0-smoke/spike`, app id `com.backspace.spike`, removed afterwards. The template gave AGP 8.13.0, Gradle 8.14.3, compileSdk and targetSdk 36, minSdk 24, Java 21 (Microsoft OpenJDK 21.0.9 via `env.sh`). |
| Native additions | Kotlin Gradle plugin 2.2.10, `io.livekit:livekit-android:2.29.0`, `org.unifiedpush.android:connector:3.3.5` with `com.google.crypto.tink:tink-android:1.23.0` in place of its `tink`, `kotlinx-coroutines-android:1.10.2`, JitPack repository for LiveKit's `audioswitch` |
| Distributor | ntfy Android 1.25.2 (versionCode 63), the F-Droid build `https://f-droid.org/repo/io.heckel.ntfy_63.apk`, sha256 `b4baa6f668bd57ad5df3b4e0e769165dcf25c5ee19fdb04f78077ee819616f2a`, signed by the F-Droid key (certificate sha256 `76e94d8e04706c5b99064c23210d8ca9910608abae8f3e972b41e388391646e0`) |
| Push server | ntfy server 2.28.0, built from the release tarball `https://github.com/binwiederhier/ntfy/archive/refs/tags/v2.28.0.tar.gz` (sha256 `edfa7efdfd7e76a250bdec021c464ac3dfcaf928a4710433946e2a86c6d66c9e`, the same pin as Homebrew's 2.28.0 formula) with `make cli-darwin-server` and Go 1.27.1. Installed at `~/.local/opt/ntfy-2.28.0/ntfy` (binary sha256 `c3b5a2744b68641d1bdcbda68495ddebed4a30b67f6f70a769d90388afb4da96`). Run as `NTFY_LOG_LEVEL=debug ntfy serve --listen-http 127.0.0.1:2586 --base-url http://10.0.2.2:2586 --cache-file /tmp/p08/ntfy/cache.db`. |
| Media server | `livekit-server` 1.13.7 via `scripts/mobile/livekit-dev.sh start` (`--dev --bind 0.0.0.0`, node IP 192.168.0.158, UDP 7882) |
| Host helpers | Node 25.9.0; `livekit-server-sdk` 2.19.0 resolved through `packages/server` for tokens and `listParticipants`; `webpush.mjs`, which encrypts with Node's own crypto |

Two host installs came out of this task and stay on the machine at user level: Homebrew `go` 1.27.1 and the ntfy server binary above. Homebrew's `ntfy` formula builds with `-tags noserver` on macOS, so it cannot serve.

### The egress guard

The guard kept every connection to a public address from leaving the emulator. It was not full isolation, because DNS lookups went out through the emulator's resolver.

Before either app was installed, block A1 rooted adbd (`adb root`; the `google_apis` image is userdebug). It then put two chains ahead of `OUTPUT` (`install_firewall` in `scratch/host/common.sh`). The IPv4 chain `SPIKEGUARD` allows loopback, 127/8, 10/8, 172.16/12 and 192.168/16 and rejects every other destination. The IPv6 chain `SPIKEGUARD6` allows loopback only and rejects the rest. `ping 1.1.1.1` failed afterwards, as intended. The final counters in `reports/P0-spike/firewall-final.txt` show 1759 IPv4 packets and 1763 IPv6 packets rejected. Both chains match on the destination only, with no owner match, so the counters cannot say which app sent a rejected packet.

Two allowed ranges carried traffic:

- **10/8, 1148 packets.** This is ntfy through `10.0.2.2`, and DNS. The emulator's only DNS server is its forwarder `10.0.2.3` (`ConnectivityService: Setting DNS servers for network 101 to [/10.0.2.3]` in `reports/P0-spike/logcat-push.txt`), which resolves through the Mac's own resolver. So lookups for public names went out and were answered through the push and voice blocks: after the guard went in, `logcat-push.txt` has 448 `doQuery: rcode=0` lines. The names that appear in logcat are all the system image's, for example `www.google.com`, `connectivitycheck.gstatic.com`, `time.google.com` and `play.googleapis.com`. A connection to any address those lookups returned was rejected by the guard.
- **192.168/16, 39266 packets.** This is the LiveKit media to the Mac at 192.168.0.158. The rule allows the whole LAN, and the counter does not break the traffic down by host.

The DNS log does record which uid made each lookup, which is the closest the evidence comes to attribution. During the push blocks (03:32:43Z to 03:36:15Z), `resolv` logged `GetAddrInfoHandler` requests from uids 1073, 10095, 10144, 10147 and 10204. None came from ntfy (uid 10214) or the spike app (uid 10215). The spike app's lookups all fall in the voice runs, from `voice_connected` at 03:37:04Z on; `resolv` does not log the names.

`ntfy.sh` was never contacted and nothing was published to it. ntfy made no DNS lookup in any logcat capture of the run, and no evidence file mentions `ntfy.sh`. ntfy's default server was written into its `MainPreferences.xml` as `http://10.0.2.2:2586` before ntfy first ran (`reports/P0-spike/ntfy-prefs-after-first-run.xml`). The endpoint it handed out was `http://10.0.2.2:2586/upWOXiiOSxzTPk?up=1` (`reports/P0-spike/endpoint.txt`).

A rerun that wants tighter isolation can narrow 10/8 to `10.0.2.2/32` and 192.168/16 to the Mac's address, and has to decide explicitly whether DNS through `10.0.2.3` is allowed. The spike did not test either narrowing.

### Google services

The plan says the `google_apis` image has no Play Store and no Firebase messaging. On this API 36 image that is not true. `com.google.android.gms`, `com.google.android.gsf` and `com.android.vending` are installed. The spike made the claim hold anyway in two ways. The throwaway app has no Firebase dependency. Block A2 disabled all three packages with `pm disable` (`reports/P0-spike/google-services-disabled.txt`), and block A3 confirmed with `pm list packages -d` that they were still disabled (`reports/P0-spike/google-services-disabled-A3.txt`). The egress guard left Google's servers unreachable in any case.

Block A4 neither disabled nor checked the packages, so there is no direct record of their state during its C4 case. The indirect evidence says they were still disabled:

- Nothing enabled them between A3 and A4. The voice blocks that ran in between do not touch them, and `pm disable` state persists.
- The emulator was not rebooted. The C4 line's `uptime_ms=1474119` puts the boot at 03:32:19Z, before A2's disable at 03:34:00Z.
- A4's logcat capture (`reports/P0-spike/logcat-push-4-doze.txt`, from 03:55:49Z) has no `com.google.android.gms` line until 03:57:20Z. That is when block Z enabled the packages again, and gms then starts at once (`Start proc 6281:com.google.android.gms.persistent`).

A rerun that wants the record can add A3's `pm list packages -d` check to `blockA4.sh`. Block Z enabled the packages again at the end.

## Question 1: does a push arrive with the app not running, without Google services?

### Procedure

1. Block A1 (`scratch/host/blockA1.sh`) booted the AVD, installed the egress guard, and installed both APKs with `adb install -r -g`. It set ntfy's default server, opened ntfy once as a user would, and started the spike app with `--es spike push-register`. That calls `UnifiedPush.saveDistributor(ctx, "io.heckel.ntfy")` and then `UnifiedPush.register(ctx, "default", "backspace spike", null)`.
2. Every publish is an HTTP POST from the Mac to `http://127.0.0.1:2586/<topic>?up=1`. The payload is `spike <id> <send ms>`, with filler for the size cases, so it carries no real data. The host polls logcat every 100 ms, and the delivery time is measured on the host clock from the POST to the first `SPIKE push_message` line. The app also reports `latency_ms` from the payload timestamp; the emulator clock runs about 300 ms ahead of the Mac, so the host figure is the one to use.
3. Block A2 (`blockA2.sh`) ran the baseline, the process-killed case, the Web Push case and the size cases. Its killed and force-stopped cases turned out to be confounded, as described below.
4. Block A3 (`blockA3.sh`) reran the cold-start cases without the confound. Each case waits ten seconds so ntfy's binding lapses, stops the app, and confirms for another ten seconds that no process and no service or connection record exists. Only then does it write a `SPIKEHOST` marker into logcat and publish, so the publish and the process start share one clock.
5. Block A4 (`blockA4.sh`) repeated the force-stopped case with the screen off, the virtual battery unplugged (`dumpsys battery unplug`) and deep Doze forced (`dumpsys deviceidle force-idle`). It waited 60 s in `IDLE` before publishing. Neither ntfy nor the app was on the battery allowlist (`reports/P0-spike/deviceidle-allowlist.txt` is empty).

### Results

All results are from `reports/P0-spike/run-notes.txt`:

| Case | App state at publish | HTTP | Delivered | Process |
|---|---|---|---|---|
| A, A2 | background, process alive | 200 | 174 ms, 156 ms | same pid |
| B3 | process killed with `kill -9`, not stopped, no binding for 10 s | 200 | 516 ms | cold start, `Start proc 4166 ... for service {.../RaiseToForegroundService}` 27 ms after the marker |
| D3 | as B3, Web Push `aes128gcm` body (126 bytes) | 200 | 598 ms, `decrypted=true` | cold start |
| C3 | `am force-stop`, `stopped=true`, no binding for 10 s | 200 | 511 ms | cold start; the package's stopped state is cleared by ntfy's bind (`isStopped false`, then `Start proc 4304`) |
| C4 | force-stopped, screen off, deep Doze `IDLE` for 60 s | 200 | 510 ms | cold start, pid 6134 |
| C (A2) | force-stopped, then reopened 15 s later | 200 | 516 ms | delivered once, with no duplicate after reopening |

The notification is posted in every case. `push-notifications.png` (1080x2400, passes `check-png.mjs`) shows `Spike push C4` in the shade. It also shows ntfy's own persistent notice, "Listening for incoming notifications, Subscribed to one topic".

**How the cold start works.** ntfy 1.25.2 implements UnifiedPush AND_3. Before it broadcasts a message, it binds to the app's exported `org.unifiedpush.android.connector.RAISE_TO_FOREGROUND` service with `BIND_AUTO_CREATE`. It does this from its own foreground service (`io.heckel.ntfy/.service.SubscriberService`, `isForeground=true`, `reports/P0-spike/ntfy-foreground-service.txt`) and keeps the binding for five seconds. The explicit bind starts the app's process and clears Android's stopped state, which a plain broadcast could not do. The connector 3.3.5 declares that service in its own manifest, so an app gets the behaviour just by depending on the connector.

**The confound in block A2, kept on record.** When the app process is killed less than five seconds after a delivery, ntfy's binding is still alive. ActivityManager then logs `Scheduling restart of crashed service ... RaiseToForegroundService` and restarts the process by itself (`reports/P0-spike/system-lines-push.txt`). Block A2's B, D and C timings therefore did not prove a cold start by the push. Block A3 is the clean measurement.

**Payload size limit.** The text and Web Push rows are block A2's E cases. The binary rows are block A3's E3 cases:

| Body | Block | HTTP | Delivered to the app |
|---|---|---|---|
| text, 4096 bytes | A2 | 200 | 4096 bytes |
| text, 4097 bytes | A2 | 200 | 4096 bytes, silently truncated |
| binary (not UTF-8), 4096 bytes | A3 | 200 | 4096 bytes; ntfy base64-encodes it on the wire |
| binary, 4097 bytes | A3 | 200 | 4096 bytes, silently truncated |
| Web Push `aes128gcm`, body 4096 bytes (3993 bytes of plaintext, one record, rs 4096) | A2 | 200 | 3993 bytes, `decrypted=true` |
| Web Push `aes128gcm`, body 4097 bytes (3994 bytes of plaintext) | A2 | 200 | 4096 raw bytes, `decrypted=false` |

Block A2 also had a binary case, and `run-notes.txt` labels it `E binary 4096 bytes`. That label is wrong. `blockA2.sh` took only 4000 random bytes after a 27-byte prefix, so the file was 4027 bytes (`E payload sizes: 4096 4097 4027`), and it arrived as 4027 bytes. It says nothing about the limit. Block A3 reran the binary cases with files of exactly 4096 and 4097 bytes (`binary payload sizes: 4096 4097`).

The cause is in ntfy server 2.28.0's `handleBodyAsMessageAutoDetect` in `server/server.go`. For `up=1` it uses the peeked body (at most `message-size-limit`, default 4K) and does not check `LimitReached`. So the limit is 4096 bytes of body. Anything longer is cut, the publisher still gets 200, and a cut Web Push body no longer decrypts.

**The Web Push wire format works end to end.** `webpush.mjs` implements RFC 8291 over RFC 8188 with Node's `crypto`: an ECDH P-256 ephemeral key, HKDF with the auth secret, then an AES-128-GCM record with the `0x02` delimiter. It encrypts to the `p256dh` and `auth` keys the connector returned in `onNewEndpoint`, and the connector decrypts the message itself (`decrypted=true`). The app needs no code of its own for decryption. The connector was registered without a VAPID key, and ntfy does not check `Authorization`.

### Caveats that phase 3 and T4 must plan for

1. **The 4096-byte ceiling, with silent truncation.** The server's Web Push sender (spec T1d, `packages/server/src/push/encrypt.ts` and `sender.ts`) must keep each encrypted body at 4096 bytes or less, which is 3993 bytes of plaintext in one `aes128gcm` record with a 65-byte key id. It must not rely on the distributor to reject an oversized body.
2. **The distributor must point at the right server before registration.** ntfy uses its default server (Settings > Default server) when a new UnifiedPush registration arrives, and falls back to `ntfy.sh`. A user who never sets it gets an endpoint on the public instance. The app cannot set it. That is onboarding copy, or a check that the endpoint host is the one expected.
3. **The distributor must be opened once after it is installed.** Until then it is in the stopped state and cannot receive the `REGISTER` broadcast.
4. **Dependency conflict.** The connector's runtime `com.google.crypto.tink:tink` brings in `protobuf-java` 4.33.6, and `livekit-android` brings `protobuf-javalite` 3.25.9. Together they fail `checkDebugDuplicateClasses`. The fix used here excludes `tink` from the connector and adds `com.google.crypto.tink:tink-android:1.23.0`. T4 and T5 share one app, so they need this line.
5. **ntfy keeps a persistent foreground-service notification.** That notification is visible to the user and belongs to ntfy, not to Backspace.

### Proposed fallback for spec section 9

- The UnifiedPush distributor cuts a push body longer than 4096 bytes without an error (ntfy 2.28.0 returns 200 and forwards the first 4096 bytes, and a cut Web Push body no longer decrypts): the server's Web Push sender (T1d, `push/encrypt.ts` and `push/sender.ts`) caps every encrypted body at 4096 bytes, which is 3993 bytes of plaintext in one `aes128gcm` record. When a payload would not fit, it sends a fetch hint instead: the message id and its channel or DM id, no content. The shell registers one UnifiedPush instance per home or connected Backspace instance, so the client takes the origin instance from the registration that received the hint, fetches the content from that instance's authenticated API, and only then shows the notification. `docs/systems/push.md` records the cap.

## Question 2: does native LiveKit audio survive a foreground service?

### Procedure

The throwaway app's `VoiceService` (`scratch/app/VoiceService.kt`) is a `foregroundServiceType="microphone"` service. It is started with `ContextCompat.startForegroundService` from the activity while the activity is on top, and it owns the LiveKit `Room`. LiveKit's audio handler is replaced by `NoAudioHandler`, so the focus and routing calls below are the only ones made and their return values are what the log shows. A `MixerAudioBufferCallback` mixes a 440 Hz sine at one fifth of full scale into every captured buffer. It also records the peak of the raw microphone buffer before mixing, so a silenced microphone would show as `mic_peak=0`. Every 15 s the service logs one `SPIKE voice_tick` line. The line carries the room state, the publication, the publisher's `outbound-rtp` audio `bytesSent` and `packetsSent` from `getPublisherRTCStats`, the capture buffer count, the mic peak, `PowerManager.isInteractive`, `isDeviceIdleMode`, the audio mode and the communication device. The service holds no wake lock of its own.

The block is `scratch/host/blockB.sh`, run as `RUN=run2 with-device.sh android bash blockB.sh` and as `RUN=run3 DOZE=1 ...`, each with an internal deadline of 570 s. It mints a one-hour token for room `backspace-spike-voice`, identity `spike-android` (`lk.mjs token`). It starts the service with `--es url ws://10.0.2.2:7880 --es token ...` (`livekit_url_for android` from `env.sh`) and waits for the publish. It then sends `KEYCODE_HOME` and `KEYCODE_SLEEP`, which leaves the app in the background with `mWakefulness=Asleep`. For five minutes it samples once a minute: the server's view (`lk.mjs participants`, which uses `RoomServiceClient.listParticipants`), the `livekit-server` process's cumulative `bytes_in` from `nettop`, and the power state. At the end, with the screen still off, it dumps `dumpsys activity services`, `dumpsys audio`, the process record and the power wake locks.

### Results

**Audio focus and routing on API 36.** These are identical in all three runs (`run2-spike-lines-voice.txt`):

| Call | Returned |
|---|---|
| `requestAudioFocus(AudioFocusRequest(AUDIOFOCUS_GAIN, USAGE_VOICE_COMMUNICATION, CONTENT_TYPE_SPEECH))` | `AUDIOFOCUS_REQUEST_GRANTED` |
| `setMode(MODE_IN_COMMUNICATION)`, then `getMode()` | `MODE_IN_COMMUNICATION` |
| `getAvailableCommunicationDevices()` | `[BUILTIN_SPEAKER#2]`; the emulator has no earpiece |
| `setCommunicationDevice(BUILTIN_SPEAKER#2)` | `true`, `getCommunicationDevice()` = `BUILTIN_SPEAKER#2` |
| focus changes during the run | none; after five minutes the focus stack still shows the app on top with `loss: none` (`run2-voice-dumpsys-audio.txt`) |

**Run 2: background, screen off, 5 minutes, voice processing and DTX off.** The run ended in 338 s:

- The server saw `spike-android` in state 2 (ACTIVE) with track `spike-tone` unmuted at every sample from t0 to +5 min (`run2-voice-server-samples.ndjson`). It was gone after `voice-stop`.
- The publisher sent 750 packets every 15 s, before and after the screen went off. That is 50 packets a second, one Opus frame every 20 ms, about 3.7 kB/s. The count rose from 748 to 15759 packets and 1.15 MB over the run. The capture callback ran 100 times a second throughout (`tone_buffers`). `mic_peak` stayed at 8, the emulator's noise floor, never 0.
- On the host, `livekit-server`'s `bytes_in` rose by about 335 kB a minute during every minute with the screen off (`run2-voice-livekit-bytes.txt`), so the media did reach the server.
- After five minutes: `isForeground=true types=0x00000080` (microphone), `createdFromFg=true`, process state 4 (`FOREGROUND_SERVICE`), oom adj 200, `isFrozen=false`. The audio recording configuration reads `src:VOICE_COMMUNICATION ... silenced:false`.

**Run 3: the same, plus a forced deep Doze.** The run ended in 337 s. `dumpsys deviceidle get deep` read `IDLE` at every minute (`run3-deviceidle-samples.txt`), and `isDeviceIdleMode=true` from the first tick after screen off. The results matched run 2: 50 packets a second, 1.17 MB sent, the server seeing the unmuted track at every sample, `silenced:false`, `isFrozen=false`. The CPU stays awake because audioserver holds `PARTIAL_WAKE_LOCK 'AudioIn'` and `'AudioMix'`, attributed to the app's uid through a WorkSource (`run3-voice-dumpsys-power.txt`). A voice service therefore needs no wake lock of its own while it captures.

**Run 1: the same background and screen-off window, with LiveKit's defaults.** The defaults are noise suppression, echo cancellation, AGC, high-pass and DTX, and the run is kept as supplementary evidence (`run1-*`). It also held for five minutes, but the stream was only about 4.8 packets a second in both the foreground and the background. Noise suppression removes a steady sine, and DTX then sends comfort-noise frames only. The packet rate therefore could not tell capture from silence, which is why runs 2 and 3 turn processing and DTX off. This matters for later verification too: a flow that checks voice with a synthetic tone must turn off noise suppression or DTX, or it measures nothing.

**Logcat lines where the system kills or throttles the service.** There are none. In all three runs the only lines naming the app's process or uid are these:

- `ActivityManager: Background started FGS: Allowed [callingPackage: com.backspace.spike; ... uidState: TOP ...]`, the while-in-use check passing because the activity was on top.
- `AppOps: attributionTag not declared in manifest`, which is harmless.
- The two kills the harness ordered: `due to installPackageLI` at the APK reinstall, and `due to from pid ...` at `am force-stop`.

The emulator's audio HAL logs `TinyalsaSource::read ... inserting 16000 us of silence` about every two seconds (187 lines in run 2, 176 in run 3). That is the virtual microphone running late, not a restriction on the app, and it does not change the packet rate. The `*-voice-system-lines.txt` files hold the filtered lines, and `*-logcat-voice.txt` the full logcat.

### Constraints this confirms for T5

- On Android 14 and later, a `microphone` foreground service has to be started while the app is visible, as it was here. Starting one from the background, for example to answer an incoming DM call from a push, is subject to the while-in-use restriction. The spike did not test that path.
- The service needs `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MICROPHONE`, `RECORD_AUDIO` and, for its notification, `POST_NOTIFICATIONS`. Cleartext `ws://` to a dev server needs `usesCleartextTraffic` or a network security config.
- `livekit-android` 2.29.0 needs the JitPack repository for `com.github.davidliu:audioswitch`.

## What this spike cannot answer

The following stay with handoffs H1 to H3:

- **Real acoustic quality.** The emulator's microphone is a virtual 8 kHz mono source at its noise floor, and the tone was synthetic.
- **Battery cost** of ntfy's persistent connection and of a long voice session.
- **Doze and app-standby behaviour on the real phone's OEM Android.** OEM battery managers can kill ntfy's foreground service or the voice service in ways stock Android on an emulator does not. `force-idle` on the emulator only approximates Doze.
- **iOS push.** There is no paid developer account, and the simulator has no push transport.
- **Delivery after a network change** or after ntfy has been idle on a real network for hours.

## Reproducing

The scratch scripts are kept exactly as they ran, and they hard-code two paths from the run:

- The task worktree `/Users/jbraun/backspace-public/.claude/worktrees/wf_18836391-055-132`, which no longer exists. It is `W` in `common.sh`, `create-app.sh`, `build-apk.sh` and `survey.sh`, and `worktree` in `lk.mjs`.
- The evidence directory `/Users/jbraun/backspace-mobile/reports/P0-spike`, which is `OUT` in `common.sh`.

The block scripts expect themselves under `/tmp/p08` and source `/tmp/p08/common.sh`. So the recipe copies them there and rewrites both paths in the copies:

- `REPO` is any checkout of `feat/mobile-app` after `pnpm install`. The scripts source its `scripts/mobile/env.sh` and `devices.env` and call its `boot-android.sh` and `check-png.mjs`. `lk.mjs` loads `livekit-server-sdk` from its `packages/server`.
- `RERUN_OUT` must be a new directory. `note()` appends to `$OUT/run-notes.txt`, and the blocks overwrite their evidence files by name, so pointing it at `reports/P0-spike` would damage the evidence this document cites.
- `create-app.sh` deletes and recreates `/tmp/backspace-p0-smoke`.
- The commands run from `REPO` on the Mac. `sed -i ''` is the BSD form.

```bash
REPO=/Users/jbraun/backspace-mobile
SCRATCH=/Users/jbraun/backspace-mobile/reports/P0-spike/scratch
RERUN_OUT=/tmp/p08/evidence
APP=/tmp/backspace-p0-smoke/spike/android
cd "$REPO"
mkdir -p /tmp/p08/dl /tmp/p08/ntfy "$RERUN_OUT"
cp "$SCRATCH"/host/* /tmp/p08/
sed -i '' \
  -e "s#/Users/jbraun/backspace-public/.claude/worktrees/wf_18836391-055-132#$REPO#g" \
  -e "s#/Users/jbraun/backspace-mobile/reports/P0-spike#$RERUN_OUT#g" \
  /tmp/p08/*.sh /tmp/p08/*.mjs

bash /tmp/p08/create-app.sh
cp "$SCRATCH"/app/root-build.gradle "$APP"/build.gradle
cp "$SCRATCH"/app/build.gradle "$APP"/app/build.gradle
cp "$SCRATCH"/app/AndroidManifest.xml "$APP"/app/src/main/
cp "$SCRATCH"/app/*.kt "$APP"/app/src/main/java/com/backspace/spike/
rm "$APP"/app/src/main/java/com/backspace/spike/MainActivity.java
bash /tmp/p08/build-apk.sh

curl -fL -o /tmp/p08/dl/io.heckel.ntfy_63.apk https://f-droid.org/repo/io.heckel.ntfy_63.apk
echo "b4baa6f668bd57ad5df3b4e0e769165dcf25c5ee19fdb04f78077ee819616f2a  /tmp/p08/dl/io.heckel.ntfy_63.apk" | shasum -a 256 -c
echo "c3b5a2744b68641d1bdcbda68495ddebed4a30b67f6f70a769d90388afb4da96  $HOME/.local/opt/ntfy-2.28.0/ntfy" | shasum -a 256 -c
NTFY_LOG_LEVEL=debug "$HOME"/.local/opt/ntfy-2.28.0/ntfy serve --listen-http 127.0.0.1:2586 \
  --base-url http://10.0.2.2:2586 --cache-file /tmp/p08/ntfy/cache.db > /tmp/p08/ntfy/server.log 2>&1 &
ntfy_pid=$!
scripts/mobile/livekit-dev.sh start
scripts/mobile/with-device.sh android bash /tmp/p08/blockA1.sh
scripts/mobile/with-device.sh android bash /tmp/p08/blockA2.sh
scripts/mobile/with-device.sh android bash /tmp/p08/blockA3.sh
scripts/mobile/with-device.sh android bash /tmp/p08/blockA4.sh
RUN=run2 scripts/mobile/with-device.sh android bash /tmp/p08/blockB.sh
RUN=run3 DOZE=1 scripts/mobile/with-device.sh android bash /tmp/p08/blockB.sh
scripts/mobile/with-device.sh android bash /tmp/p08/blockZ.sh
scripts/mobile/livekit-dev.sh stop
kill "$ntfy_pid"
```

Up to and including `build-apk.sh`, this block was run again on 2026-09-25 after the task worktree had been removed. The rewritten copies parse, `common.sh` sources `env.sh` and `devices.env` from the integration worktree, `lk.mjs token` mints a token, and the APK builds. A rerun of `blockA2.sh` repeats its mislabelled 4027-byte binary case, described under "Payload size limit".

`blockZ.sh` takes the notification screenshot, uninstalls both apps, enables the Google packages again, removes the egress guard, unroots adbd and stops the emulator. Run 1 used `blockB.sh` before it was parameterised with `RUN` and `DOZE`; its evidence files were renamed with the `run1-` prefix afterwards.
