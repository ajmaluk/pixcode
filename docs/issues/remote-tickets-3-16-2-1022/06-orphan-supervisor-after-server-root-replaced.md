# Supervisor wrote read, Desktop could not read ingress-token

Status: done

belong to:[01 Dispensary records](01-ticket-triage.md). Worksheets: ZCT-2112854001415753728; Consolidated sample:[Commence the consultation 05.](../remote-startup-failures-3-16/05-unexplained-ssh-timeouts-and-token-read.md) G category ZCT-2112503947329736704. Line number by `v3.16.2` Yes.

## phenomena

SSH Connection log appears directly after probe `Source Server registered with the remote OS user service manager`(none previously\*\*) `Starting Source Server`),1s in-report `Command failed (code 1): cat: [redacted-path]` It's the same every time we try again.

## Mechanisms (high probability, reproduced)

```text
external:daemon Delete at runtime/replace ~/.pixcode/server(Inferred trigger condition)
  │ The old Supervisor(S) and the old Core(C) continue to run; the token/lock/control.sock of the old run/ disappears with the directory
Old S: Each Core message (heartbeat 10s) → rename and write new run/status.json(ready, pid=C, port=P) according to the path
Desktop connection
  ├─ This work order: probe reads status.json, kill -0 C successful → observedReady → skip serve --daemon
  └─ G sample: reinstall → serve --daemon → enable --now (unit is active, no operation) → wait until the old S is ready
ensureDaemon print "registered…" → readFile run/ingress-token → file does not exist → failed
```

- Desktop:`packages/server/src/source-server/transportAdapter.ts:376-378`(observedReady),`:379-380`(The only way to start and execute service)`:398-408`(Renewed path also)`:409-412`(readFile token).
- probe:`sourceServerProbe.ts:53` Use only `kill -0` Judge Core pid from status.
- Writing: `runtime/statusSnapshot.ts:33-50` Only by path; `supervisor.ts:463-493` Every Core message is permanent; Token only writes once on Core startup (`server-core/core.ts:58`,`ingressToken.ts:5-17`); Only uninstall delete token, and uninstall stop the service; Desktop does not call uninstall.
- CLI:`cli.ts:279-288` Only control socket responses are reused; `serviceManager.ts:39` unit name by path Hashi (no change after reload)`:214` `enable --now` Do not restart unit; `cli.ts:629-650` Just looking. status.json.
- Recurring (Ubuntu 2204 + system 249, 3.16.2 official linux-arm64 Package, 3/3: `rm -rf ~/.pixcode/server` Reload it. `serve --daemon` Returns the old core pid; before deleted; `cat run/ingress-token` (a) Does not exist; `run/` Just... status.json;`/proc/<pid>/exe` Show `(deleted)`.`systemctl --user restart` It's back.
- Errno was wiped off: v3.16.2 `sanitizeRemoteConnectionLog` Yeah. ENOENT/EACCES/EISDIR/ENOTDIR/EIO/ESTALE Output `cat: [redacted-path]`(`shared/src/source-server/connectionLog.ts:44`,`:54`).

## Not confirmed

Whether the user has deleted or moved `~/.pixcode` / `~/.pixcode/server`. G sample "1h18m ex daemon ready thither" `bin/pixcode` The disappearance requires heavy loading" as a strong bystander; This worksheet does not have earlier connection records, nor does it have an app log (the master log of the day was not packaged and extrapolated to be more than 8 MiB).

Excluded: token before writing ready, expired + PID Reuse (token still exists, symptoms fail to shake hands), unit HOME/ZCODE\\\* Different (ExecStart Visible Belt `--server-root`), HOME Start-up output contamination (de-sensitization residuals). EACCES The possibility is low.

## Design deficiencies and needs decisions

Ports and tokens are from two files that are not intergenerationally bound; Supervisor does not confirm that he still owns the current server root; `serve --daemon` Watch only in service mode status.json. Optional orientation:

1. Port with token and with intergenerational (token with generation, or acquired once through control socket) `{port, token, generation}`).
2. Supervisor confirms that it's still in possession until it lasts. `run/server.lock` And control socket is still there; Otherwise not 0 exit (trigger) `Restart=on-failure`).
3. CLI: service mode status is ready but control is replaced by restart `enable --now` or clearly misstating.
4. Diagnosis readFile Keep errno categories with the connection log when failure `status.pid`/`updatedAt`.

## 3.16.3 Status

Repaired, use direction 2, only check locks, without checking otherwise the control sock (the lock is the only factual source for the owner). See the rules. [R2](../../architecture/r2-server-cli-and-daemon.md)"A running Supervisor only writes when still holding a lock `status.json`".

- `557280ab05`: Every writing `status.json` The lock on the front-read path; Lock does not exist or owner is changed without writing, and Core exits after stopping. E2E:`conversation-session-remote-server-root-replaced-ssh`(`--systemd`).
- Follow-up fix: Exit at 0 when lock is changed, without trigger to restart the service manager. Only when the lock does not exist will exit by 1. The reason is that the two main opportunities for sharing home have taken over from each other.[Commence a break-up 04.](../remote-startup-failures-3-16/04-shared-home-across-hosts.md)) with 1 to rotate and restart on the exit. E2E:`conversation-session-remote-shared-root-peer-host-ssh`(`--systemd`).
- Still not covered: the orphan Supervisor, who started the old version, will not quit himself and will need to be manually restarted unit (see "temporary recovery" below); `crash-loop-stopped` When the state of the message without Core does not write a snapshot, it will not be found lost root. Direction 1, 3, 4 Not used.

Previous submissions: `62ba0eecd3` For the re-use only, replace the text with `Reusing running Source Server`;`7c9139f8b0` I have no idea what I am doing here. `cat` Throw it before handshake and back to get the orphan ready; `76edccb16a`,`e450176615`,`46b6a998f2` Not relevant.

## To be completed and provisionally restored

```sh
ls -la --time-style=full-iso ~/.pixcode/server/run
P=$(sed -n 's/^[[:space:]]*"pid"[[:space:]]*:[[:space:]]*\([0-9][0-9]*\).*/\1/p' ~/.pixcode/server/run/status.json | head -n1)
readlink /proc/$P/exe; ps -o pid,ppid,lstart,args -p "$P"
systemctl --user show -p ActiveEnterTimestamp,MainPID 'in.uthakkan.pixcode.server.*'
```

`run/` Just... status.json, exe display `(deleted)`, unit start earlier than `run/` Create the mechanism. Temporary restoration: `systemctl --user restart 'in.uthakkan.pixcode.server.*'` After reconnection.
