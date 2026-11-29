# WSL Host Pooling Run-Pertification Evidence

## Validation range

- Date: 2026-07-20 (Asia/Shanghai)
- Branch:`fix/wsl-remote-process-cleanup`
- Tested for submission: `8a9f553abfcdc53ddb514fce372b118428a2a84b`
- Platform: Windows+ WSL2 `Ubuntu`, Linux user `dev`
- App version: `3.4.0`
- Electron:`41.0.3`
- Remote resources: Intranet CDN `http://intranet.example.invalid:12345/pixcode/@electron/release/v3.4.0/`
- Start variable: `PIXCODE_DEV_REMOTE_ASSET_USE_CDN=1`and use `PIXCODE_REMOTE_ASSET_CDN_BASE_URL` Point at the above-mentioned inner roots.

This validation is reconstructed using the current branch `packages/desktop/out` Chromium parameter for renderer contains `--app-path="E:\GitProject\z-code\z-code\packages\desktop"`. No old version installed PixCode.

## Automation validation

Directly call the repository local binary, avoid pnpm wrapper triggers in offline environment:

```text
vitest desktop affected: 6 files, 54 tests passed
vitest server affected: 5 files, 46 tests passed
vitest services affected: 1 file, 79 tests passed
vitest shared validation: 1 file, 25 tests passed
tsc -b ...: exit 0
oxlint: 0 errors, 52 existing warnings
```

Covers release in connection, Host shutdown case, window level tool, 60 seconds make timer, running task blocking release, mobile attachment owner, Docker dedicated, WSL discovery cache, remote asset installer, WSL Back and stdio lifecycle.

## How to run

Desktopend started from current branch, by developing a state fixed port `9229` It's... CDP Call preload Bridge:

```js
window.pixcode.connectRemote({ kind: "wsl", distro: "Ubuntu" }, requestId, {
  workspacePath,
  workspaceIdentity,
});
```

Process sampling use:

```powershell
Get-CimInstance Win32_Process
wsl.exe -d Ubuntu -- bash -lc "ps -eo pid,ppid,rss,lstart,args"
```

## Share Results

### A workspace

The first connection was successful, logical session is `80b8b530-d2ca-447a-9966-9d3472f76dae`:

| Layer                              |   PID |                      RSS | Start Time | Annotations                |
| ---------------------------------- | ----: | -----------------------: | ---------- | -------------------------- |
| Windows remote UtilityProcess Host | 24868 | Not collected separately | 17:26:13   | First WSL Workspace Create |
| WSL `pixcode-server`               |  1083 |               192188 KiB | 17:26:24   | Uniqueserver               |

### Two workspaces

The second logical session is `ba41c70a-8a04-46dc-a193-aeaa9062d8f0`. Windows remote Host after connect is still PID `24868`, WSL `pixcode-server` Still PID `1083`, server counts as `1`.

### Five side-haired workspaces

Reactivate App after cleaning the previous round and execute the same five times distro/user, a different connection to workspace education:

```text
elapsedMs=9985
success=5/5
remoteSessionId:
  6de57d48-38ea-4c13-b1cc-2ec5c8d0b180
  9987c0cf-6aa2-4462-9fa0-a66cd96a5616
  e386ab31-8ca7-4db7-ab05-693e42ea9bde
  60557e34-c818-4d4c-943b-a324b4a0d83a
  0e03e8c0-213f-4966-a119-0a4ebfcf6808
```

| Layer                              |   PID |  PPID |                      RSS |           Count |
| ---------------------------------- | ----: | ----: | -----------------------: | --------------: |
| Windows remote UtilityProcess Host | 24708 |  3596 | Not collected separately |               1 |
| Windows `wsl.exe` launcher         | 26684 | 24708 | Not collected separately | 1 launcher link |
| WSL `pixcode-server`               |  1106 |  1105 |               198232 KiB |               1 |

After the release of the 4th and 5th logical session and the retention of three workspaces, Host PID Still `24708`, server PID Still `1106`, server counts still `1`; At the time... RSS Yes. `167216 KiB`.

Conclusions: The same window, the same distro, and the same user 1, 3 and 5 logical workspaces are reused with a Windows Host and a set WSL `pixcode-server`. Follow-up attach didn't create sserver.

## Recovery Time

### Just workspace detach

Second session holds owner: Host PID `24868` and sserver PID `1083` Keeps all of them and does not kill the shared connection by mistake.

### Finally, own and idle TTL

Close final session:

```text
T+2s: Host PID 24868 present; server PID 1083 present
About 60s after the boundary: Host PID 24868 absent; pixcode-server-count=0
```

Command sample and WSL Starts itself with seconds of schedule cost, so only " about 60 seconds of boundary" is recorded in the operating state; Exact `60_000ms` By `remoteWslHostPool.test.ts` Make timer claims.

### App Quit Overwrite TTL

Reconnect to a workspace:

| Resources            | Before Exiting PID | After normal closure approximately 4.0s |
| -------------------- | -----------------: | --------------------------------------- |
| Windows remote Host  |              25468 | does not exist                          |
| WSL `pixcode-server` |               1122 | Count 0                                 |

Main Window Call `CloseMainWindow()` ♪ After the Main process in `741ms` Withdrawal; From the launch to the end PID Check As `4024ms`. There are three workspace owners that are still closed over and over again in the second round. `396ms` Quit. `3641ms` Host at check PID `24708` and sserver PID `1106` It's also gone.

Conclusion: Turning off the whole App will skip 60 seconds idle TTL, immediately enter the horizon for recycling.

## Not covered with border

- This time no actual task has been started, so no workspace has been created Agent/MCP PID; running-task Draining is validated by a unit test.
- The upgrade installation was not actually implemented and only shared with the update app/window Shutdown manager path and App exit from run state.
- No real device connection to execute a mobile phone; The boundaries of the mobile attachment owner are covered by the desktop manager test.
- Docker didn't get into this one. WSL PID (a) Measurement; Code and test confirm it's still gone. `InitRemoteWorkspace`, this change does not add shared pool for Docker.
- Do Not Call `wsl --terminate` or `wsl --shutdown`; Distro can continue after validation, only PixCode-owned Server's been recycled.
