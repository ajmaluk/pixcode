# 3.16.2 Business Server failure in start-up phase: worksheets and repair records

Status: in-progress

This rehabilitation (diagnostic information) has been implemented. The following issues, "to be decided and evidence to be completed", remain unrecovered pending product decisions or user supplements.

## Scope

- Worksheet: 3.16.2 In user feedback, connect logs go to `[source-server:daemon] Starting Source Server` After 26 failed.
- Accident version: `v3.16.2`(`2469e25346`). The remote link was converted from 3.16 to R3 Source Server as a whole and the upgrade of 3.15.x was the first time that a source Server was deployed at a remote end.
- Target for rehabilitation: `hotfix/3.16.3` Line (where this record is located). The code line number is based on that branch.
- Evidence: the latest 30 connection logs in the description of the worksheet; 6 worksheets ZIP Logs; Docker reproduces the real module of the official package in 3.16.2. Source material is not available.

## Lose it.

```text
Desktop ensureDaemon ── exec: pixcode serve --daemon --json
  ▼
CLI runServe
  ├─ There is already a Supervisor in starting → Return port=null directly when successful ─────────▶ [F] Ingress port is invalid
  ├─ SSH service mode: write unit → daemon-reload → enable --now ────────▶ [C] Registration failed (no fallback)
  ├─ WSL/Docker fallback: fork Supervisor ─ Lock collision exit 1 ───────────────▶ [B] exited before ready
  └─ Waiting for ready (3.16.2 hardcoded 10s) cannot wait ─────────────────────────────────────────▶ [A] Timed out waiting for Server ready
Supervisor: Get the lock ─ launchCore ─ Wait for Core ready (15s)
              │ ├─ Core startup crash (if there is no passwd user)
              │ └─ runtime/package.json is damaged ──────────────────────▶ [D] run_main:92
              └─ The lock judgment only looks at the PID, and the lock will be hit after PID is reused.
Desktop
  ├─ readFile run/ingress-token ───────────────────────────────────────▶ [G] cat failed
  └─ GET /api/server-info → token is inconsistent with the running Core ─────────────▶ [E] Server info invalid
```

## Conclusion by category

| Category | Worksheets                                                                                                                                                                                  | Gene.                                                                                              | Status                                                                                                                                               |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| A        | ZCT-2112481920585723904, ZCT-2112460980290879488(Docker, same user)                                                                                                                         | Confirmed: Numbers UID No passwd entries, Core `userInfo()` Crash                                  | Recovered:`54a7e21c49`                                                                                                                               |
| A        | ZCT-2112914768197320704(WSL), ZCT-2112775586956857344(SSH)                                                                                                                                  | High probability: long end slow, 10s of 3.16.2 not enough to wait                                  | Recovered:`46b6a998f2`(waiting to change to 25s)                                                                                                     |
| A        | ZCT-2112917698278555648, ZCT-2112435343789551616(Same user)ZCT-2112851845933568000, ZCT-2112848580579258368, ZCT-2112590910155751424, ZCT-2112431540050116608, ZCT-2112389768754774016(SSH) | Insufficient evidence, see [05](05-unexplained-ssh-timeouts-and-token-read.md)                     | Two candidates for the slow machine and the expired lock have been covered; This restoration brought the next worker out of Core's list for failure. |
| B        | ZCT-2112829415748423680, ZCT-2112594176134447104(WSL)                                                                                                                                       | High probability: remote reboot lock PID Reused, new Supervisor lock                               | Recovered:`e9c1bc2e8b`; The remnants of the old format lock. [06](06-legacy-lock-pid-reuse-after-upgrade.md)                                         |
| C        | ZCT-2112890300914847744, ZCT-2112493484545282048, ZCT-2112467993947463680(The latter two are the same equipment)                                                                            | Confirmed mechanism: user manager cannot read just written unit files                              | Repaired (2026-10-23): failed loading phase retreated detached fallback, see [02](02-service-registration-failure-fallback.md)                       |
| C        | ZCT-2112838145302466560, ZCT-2112472098199756800(root, stderr is empty)                                                                                                                     | Insufficient evidence                                                                              | Ibid.                                                                                                                                                |
| D        | ZCT-2112751986554916864 Article 4 (Same incident)                                                                                                                                           | Confirmed mechanism: released `runtime/package.json` Damage; The source of the damage is unknown   | Repaired (2026-10-24): copy of same version of reloading damage + "Reinstallation of remote service" portal [03](03-corrupted-release-recovery.md)   |
| E        | ZCT-2112747431410888704, ZCT-2112410572815409152                                                                                                                                            | High probability of multiple hosts sharing home, insufficient evidence of the latter               | To be decided, see [04](04-shared-home-across-hosts.md)                                                                                              |
| F        | ZCT-2112819424161320960                                                                                                                                                                     | Confirmed: reused `starting` returns with exit 0 while you are working with Supervisor `port:null` | Recovered:`6e6dc621cd`                                                                                                                               |
| G        | ZCT-2112503947329736704                                                                                                                                                                     | Insufficient evidence                                                                              | See [05](05-unexplained-ssh-timeouts-and-token-read.md)                                                                                              |

## This restoration: Core failed to start because it was abandoned

### Gene.

- The event: Core when it failed to start. `serve --daemon` Just report. `Timed out waiting for Server ready`(service mode) or `PixCode Server daemon exited before ready (code=1 …); check status.json for details`(fallback). Far `status.json` Just... `core exited code=1 signal=none`, there is no log file at the remote end. Category A 7 above SSH It is therefore impossible to determine the cause of work.
- \_Other Organiser `supervisor.ts` It's... `handleTerminal` Covered with exit codes when Core exited. Core sent it earlier. `fatal`. `cli.ts` The waiting branch does not read what's written on this launch. `state` and `lastExitReason`.
- Recurring (repeated, real module boundary): HM Docker, `debian:bookworm-slim` Arm64, 3.16.2 Official linux-arm64 Package, fallback mode.
  - uid 10001 No passwd entries: CLI 10.4s Post-timeout only; `status.json` Eventually... `state: stopped`, `lastExitReason: core exited code=1 signal=none`, Core report `uv_os_get_passwd returned ENOENT` Not anywhere.
  - General users, `~/.pixcode/v2` Not written: The same shape.
  - The Supervisor and the waiting code did not change the branch from 3.16.2 to the pre-repair branch, and the recapitulation conclusion applies to the pre-repair branch.

### Rehabilitation

- `supervisor.ts`: Record the current Core `fatal`, Core when exiting `core exited code=1 signal=none: <fatal>`(Interrupted to 500 characters, matching status schema). Core does not follow the previous Core cause after restarting, following the clearing of the Core field.
- `cli.ts`: When waiting for failure, add after the original sentence if this start is written `(state=…, last exit: …)`. Old snapshots before startup are not added. Wrong first sentence, waiting for budget, exit code and recycling.
- No change in the category of errors: possible reasons for the addition `permission denied`,`ECONNREFUSED` When text is printed, Desktop is classified by text and is reported to other categories (local) E2E The first round of measurements is reported as "no remote write permission". CLI Open with original sentence (timeout) `remote-connection-timeout` Get out of here. `remote-connection-unknown`),`transportAdapter.ts` It's... `ensureDaemon` Prioritize the code, UI title is the same as before repair.
- Specifications:[r2 Server CLI With daemon](../../architecture/r2-server-cli-and-daemon.md) It's... `serve --daemon` Failed details.

### Authentication

- Single measure:`supervisor.test.ts`,`daemonRegistration.test.ts`,`sourceServerTransportAdapter.test.ts` Add 4 new examples, all failed before repair, repaired and passed; 1,452 documents and 16418 examples of cases were adopted.
- E2E:`conversation-session-ssh-remote-core-start-failure`(pending) For pre-fixing and pre-reconciling, see below for "Hometop Docker Validation".

### Residues

- Core's. `fatal` Supervisor when summary exceeds 500 characters IPC Schema will throw the whole article away. This time, no change to the sender ' s end was made, as there was no evidence of work orders.

## Docker Authentication

2026-10-22, macOS arm64 Desktop(E2E Builds a connection to the Docker arm64 container. SSH Target uses `pixcode-remote-ssh:test` (ubuntu 22.04 + sshd, no system, SSH Go detached fallback; Source Server built for this branch. linux-arm64 Bag. Environment variable by `harness/remote/run-wdio-server.mjs` The way it's injected, the example of keeping pending, uncorrected.

| Authentication                                                         | Corresponding repairs                           | Result                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversation-session-ssh-remote-core-start-failure`                   | This time, we're going to fix it.               | After repair PASS: Error is `PixCode Server daemon exited before ready (code=1 signal=none) (state=stopped, last exit: core exited code=1 signal=none: EACCES: permission denied, mkdir [redacted-path])` category `remote-connection-unknown`. Pre-recovery contrast FAIL: Only `…; check [redacted-path]`# There's only one thing # `core exited code=1 signal=none` |
| `conversation-session-ssh-remote-daemon-starting-reuse`                | F:`6e6dc621cd`; Header: `6800bdb696`            | PASS: Connection to the same Supervisor in startup, after ready                                                                                                                                                                                                                                                                                                        |
| `conversation-session-ssh-remote-install-killed`                       | Install shell killed: `02f8241f0c`              | PASS                                                                                                                                                                                                                                                                                                                                                                   |
| `conversation-session-remote-restart-stale-daemon-ssh`                 | B and fast-repeated: `e9c1bc2e8b`               | PASS: take over the remaining locks, take over the old PID The process is not affected.                                                                                                                                                                                                                                                                                |
| `conversation-session-remote-restart-stale-lock-docker`                | B(Docker transport):`e9c1bc2e8b`                | PASS                                                                                                                                                                                                                                                                                                                                                                   |
| `conversation-session-remote-workspace-folder-unresponsive-ssh`        | Remote directory does not respond: `a91d52e62d` | PASS                                                                                                                                                                                                                                                                                                                                                                   |
| `conversation-session-r3-docker-transport`♪ Just run ♪ R3A-TRN-01-UID) | No passwd user: `54a7e21c49`                    | PASS                                                                                                                                                                                                                                                                                                                                                                   |
| 0.25 CPU Containers are cold-started (CLI Level, fallback)             | Pending budget: `46b6a998f2`                    | 3.16.2 Official package: one time 13.2s for overtime, one time for daemon 15.1s for ready, one time 12.6s for success. The branch succeeded twice (16.2s, 14.7s)                                                                                                                                                                                                       |

Could not close temporary folder:%s SSHReal. WSL, macOS Remote, x-64 remote end (mock is not available on this machine amd64).

## Decision to be taken and evidence to be completed

- [02 service register failed](02-service-registration-failure-fallback.md)(2026-10-23 decided and repaired)
- [03 restoration after damage](03-corrupted-release-recovery.md)(Rehabilitated; The source of the damage still requires on-site material)
- [04 Multiple hosts shared home](04-shared-home-across-hosts.md)(Product decision required, insufficient evidence)
- [05 SSH Timeout with ingress-token Read unknown reason for failure](05-unexplained-ssh-timeouts-and-token-read.md)(requirement for additional material)
- [06 3.16.2 Old format locked after upgrade PID Reuse Residues](06-legacy-lock-pid-reuse-after-upgrade.md)(Need to confirm whether the trade-offs have changed)
