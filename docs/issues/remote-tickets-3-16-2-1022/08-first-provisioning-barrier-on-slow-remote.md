# It's the first time on the slow end. Provider Provisioning barrier unopened, remote projects unopened for long periods

Status: ready-for-human

belong to:[01 Dispensary records](01-ticket-triage.md). Worksheets: ZCT-2112962014687047680. Line number by `v3.16.2` Yes.

## phenomena

macOS After the user automatically updates from 3.155.3 to 3.16.2, SSH Remote project "No point". Log shows: first installation report in 13 minutes `Timed out waiting for Server ready`; The first time that Provision was used was 171s, 80s, the connection failed at a time when 95s, and the last time 250s or more was not completed; During the period 32 times the opening was refused immediately by Main ("Loving workspace route is not available for renderer attachment").

## Confirmed: Rejected immediately (bug, 3.16.3 fixed)

```text
First request: route registration → provisioning register → initialSync.then(attachRendererPort)
         (main/desktopRemoteSessions.ts:572-581; coordinator has no deadline and will throw if it fails for the first time)
Subsequent join: waitForJoinedRouteReady → waitForRendererAttachmentReady (:399)
         There is neither pending nor attachment → :406-410 reject immediately ← First error point
```

- Log: 34-59ms attachment ready after synchronisation; The rejection occurred before the first sync was completed.
- Probes: the repair line is singled out as being passed; Replace the Main file only with v3.16.2 Version, 2 examples failed and errors were reported in line with user logs.
- Restoration:`f47988d70e`(Join waits for the same first-line result, with the sponsors.)

## Design issues (product decisions required)

The first sync is the release barrier, no deadline, no progress, and failure will tear down the entire session. Specifications [Provisioning](../../remote/provider-provisioning.md) "No additional retry, time release". At this far end, the restored join still waits for 80 to 250s and the connection is still failing. It will be necessary to decide:

1. Whether to add a deadline and try again for the first time.
2. Whether to show the progress of sync.
3. Whether the break-up failed and opened.

## Insufficient evidence: Why is the remote end extremely slow?

- Remote home under a network mounted path (`/media/<fs>/<user>`, extrapolated to a web file system; Remote `readTree` P50 16-19s (local area network users around 0.1s), `prepareSession` 7～32s; Groups RPC Batch returns, matching the long-range event cycle to synchronized work.
- Zoom in path: `project/index.ts:281-306` After each reading, turn the N paths one by one. `resolveWorkspace`;`host/index.ts:3880-3916` Every time you create a new resolver; A remote workspace library is opened with a synchronized SQLite each time. `a13711c127`(Registration only once per connection) reduces loads and is not validated in slow file systems.
- Candidate: Network file system x Sync SQLite x sidebar is updated continuously; (b) Remote access is restricted; Containers CPU/IO Low quota.

## Risk

`9c555e6784` / `b7d49b4904` / `617231508b` Adds 30s to the open directory. This is the far end. RPC Often, 15-38s may mischaracterise the word "slow" as "no response to the directory". Requires validation on slow file system harness.

## To be completed

Far `df -hT ~; findmnt -T ~`,`nproc; uptime; cat /sys/fs/cgroup/cpu.max`, metadata delayed recycling test, remote access PixCode Time-consuming service domain name `time curl -sS -o /dev/null <Service address>`);`localhost` How port forwarding is established; Connects the panel to install logs and screenshots.

## Diagnostic recommendations

Far RPC Time-consuming and Provisioning phased-in feedback packages; (b) Phased time-consuming installation of records; Renderer Navigation Failed `logger.ts` Descending log (this time renderer does not record navigation failure).
