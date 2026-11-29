# SSH service does not return when registration failed

Status: done

belong to:[01 Dispensary records](01-source-server-startup-failure-triage.md) Category C.

## phenomena

SSH Connect in `Starting Source Server` Poster. `Failed to register service in.uthakkan.pixcode.server.<hash> (...)` Every time we try again, it fails. 5 Worksheets from 4 users:

| Subcategory                                                   | Worksheets                                                                          | Gene.                 |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------- |
| `enable --now` → `Failed to enable unit: Access denied`       | ZCT-2112890300914847744                                                             | Mechanisms identified |
| `enable --now` → `Unit file … does not exist.`                | ZCT-2112493484545282048, ZCT-2112467993947463680(Same equipment)                    | Mechanisms identified |
| `systemctl --user daemon-reload failed (1):`, stderr is empty | ZCT-2112838145302466560, ZCT-2112472098199756800(all root users, different devices) | Insufficient evidence |

## Mechanisms identified (before rehabilitation)

```text
Detect systemctl --user show --property=Version ── successful (only proves that the user manager is connected)
  └─ Write unit to server root ── daemon-reload successful ── enable --now
        └─ User manager failed to read unit file (EACCES / ENOENT)── Throw error, no fallback fallback── Failed every time it was retried
```

- Detection: `packages/pixcode-server-cli/src/platform/serviceManager.ts:176`. It doesn't prove manager can readserver root.
- No retreat: `packages/pixcode-server-cli/src/cli.ts:324-326` It is clearly stated that "the failure to register after the detection has been completed must be returned to the root cause and can no longer be concealed by detached fallback".
- Recurring (arm64 ubuntu 2204 + systemd 249 + sshd, real 3.16.2 CLI):
  - `~/.pixcode` Point to a directory that only one group can enter and add the user to the group after user manager starts: output is the same word for word `Access denied`.
  - user manager uses private `/tmp`,`~/.pixcode` Point `/tmp`: The output is the same as the worksheet `Unit file … does not exist.`.
- The environment in which the user is actually changing (group changes, home catalogues in the network file system, manager mounted view) is unknown.
- These two types of environments, even though unit wrote `~/.config/systemd/user`,`ExecStart` Still pointing to a manager who can't read a server root, service doesn't start. So there is no partial revision without changing the semantics.

## Product decisions (2026-10-23)

Change to automatically retreated fallback and decide whether to withdraw by the step of registration, not by the stderr script. This changed the original agreement that "the registration failed after the detection". See the specifications. [R3 § 5.2 daemon start-up capability determination](../../architecture/r3-source-server-remote-architecture.md) and [R2 Registration of Platform services](../../architecture/r2-server-cli-and-daemon.md).

```text
serve --daemon
  ├─ Existing daemons (ready/starting)── will be reused (except for migration of the old identity service with the same root)
  └─ Cold start
       Detect Version──Failed──► fallback (unchanged)
       └ Success
          daemon-reload ─┬─ failed ──► fallback, connection log with original error (new)
          enable <path>─┘
          start <unit name> ── Failure ──► Return an error and do not roll back (unchanged)
```

1. When the cold starts, you do not last save the fallback selection for each startup. The environment is repaired and automatically returned to stemd.
2. The surviving daemon is all reused. Delete "free fallback moves to OS service" after stopping; Keeps the move with root old identity service.
3. systemd Registered Dismantling `daemon-reload` → `enable <path>` → `start <unit name>`. When the loading phase (the first two steps) fails, no unit is activated this time, and the reaction is direct; unit is enabled when startup is not possible. Maintaining the status quo returns the error.
4. Do not: Enduring policy file, new lock, systemd status query, retry command, clean unit before retreat. The same root only one Core by existing `server.lock` Promise.

Three types of worksheets failed during loading (`enable` Two categories, `daemon-reload` (Class I) will be back and linked after repair. The root cause of the empty stderr subcategory is still not confirmed, and the original error will enter the connection log.

Linux system; macOS launchd, Windows Task Scheduler, WSL/Docker The visible skip of registration remains unchanged.

## Pending evidence (empty stderr subcategory)

Could not close temporary folder:%s `id`,`type systemctl`,`systemctl --user status`,`journalctl --user -u 'in.uthakkan.pixcode.server.*' -n 50`.

## Comments

- 2026-10-22: ZCT-2112890300914847744 Already `v3.16.2` Exact version review. The code for detection, registration, no-return rules and wrong text is consistent with this document. v3.16.2 The rule of no return is `cli.ts:322-324`, the line number of this article is the Hotfix line; The text that is released from the dissensitization loop is consistent with the worksheet. The user environment is still unknown. See [2026-10-22 Batch of consultations](../remote-tickets-3-16-2-1022/01-ticket-triage.md).
- 2026-10-23: as decided above. The systemmd registration into three steps and marking the failure phase, `serve --daemon` Back off detached fallback and output when loading failed `serviceFallbackReason`, the ballback line reason for connecting to the log; Resume all live daemons to remove idle fallback migration. Single-scale coverage of three-step calls, stage tags, regression, start-up phase and no-stage error not to retreat, survival fallback (including running tasks, Starting) reuse. Real System 249+ SSH Desktop E2E(R3A-BLD-08 Three sub-scenes passed: Group List Expiry, Manager Private `/tmp` It's all connected, and it's in the logbook, and it's back together. `serve --daemon` Reuse Same Supervisor/Core; Refresh the group list and return to OS service automatically after stopping; Normal environment is still registered as OS service. Empty stderr subcategory does not recur on site and the root causes remain unrecognized.
