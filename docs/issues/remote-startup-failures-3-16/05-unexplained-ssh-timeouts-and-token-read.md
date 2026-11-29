# SSH Start Timeout with ingress-token Read unknown reason for failure

Status: needs-info

belong to:[01 Dispensary records](01-source-server-startup-failure-triage.md) Category A (7) SSH) with G.

## Category A: 7 SSH Timeout

Worksheets: ZCT-2112917698278555648, ZCT-2112435343789551616(Same user, same device, lasting longer than 1 day), ZCT-2112851845933568000, ZCT-2112848580579258368, ZCT-2112590910155751424, ZCT-2112431540050116608, ZCT-2112389768754774016.

- Fact: None of the log attachments; From `Starting Source Server` 11-14s, equal to 10s of 3.16.2, waiting for pre-set charges. Not applicable for repair without passwd SSH(sshd login required) passwd/NSS).
- Candidatures and Coverage:
  - Slower cold start: 0.3 nuclei SSH The container was only measured by Supervisor 19.2s ready, 3.16.2 to report time out. By `46b6a998f2` Overwrite.
  - Expired locks cause each impact lock to start: by `e9c1bc2e8b` Covered (old format lock residue found) [06](06-legacy-lock-pid-reuse-after-upgrade.md)).
  - Core starts crash: the reason is unknown. After this fixation, the connection error brings out the Fatal cause of Core.
  - First time moving old data slow (Core before ready) `migrateApplicationStorage`: No real 3.15 remote data set, not validated.
- Why can't you distinguish between 3.16.2 errors without any core status and remote logs?
- Next step: Please upgrade the user to a version with this fix or return `cat ~/.pixcode/server/run/status.json` and `journalctl --user -u 'in.uthakkan.pixcode.server.*' -n 50`.

## Group G: Read ingress-token Failed

Worksheets: ZCT-2112503947329736704. It's a good sign. `ensureDaemon` Read it. `~/.pixcode/server/run/ingress-token` (`packages/server/src/source-server/transportAdapter.ts:418`Report! `Command failed (code 1): cat: [redacted-path]`.

- Excluded: shell start output contamination `$HOME` Parsing. The same connection is uploaded using the same cache. `$HOME` Parsing `~` It's a good upload and decomposition.
- Fact: Token written by Core Atom (Temporary file + name) until ready; The link didn't remove its code.
- Gap: client dissensitization `cat` The erno was erased together, and it was unclear whether "document does not exist" or "no permission".
- Next step: Please return the user `ls -la ~/.pixcode/server/run` and `id`.

## Comments

- 2026-10-22: A new sample with app logs ZCT-2112975518018420736. The shape is "Directly" twice. TCP Unattainable (presumably restarting the whole machine) with approximately 14-15s of continuous overtime each time, the slow machine has been excluded; Candidate for narrow reboot lock PID Repeat with Core crash-loop. See [2026-10-22 Batch of consultations](../remote-tickets-3-16-2-1022/01-ticket-triage.md) § A new sample for category § A.
- 2026-10-22: Second sample for category G ZCT-2112854001415753728. The mechanism has been reproduced in the real system environment: server root was deleted or replaced when daemon was running, and the old Supervisor wrote ready, token disappeared with the old directory. See [06 Orphans](../remote-tickets-3-16-2-1022/06-orphan-supervisor-after-server-root-replaced.md).
