# Override ingress token while multiple hosts share home

Status: needs-info

belong to:[01 Dispensary records](01-source-server-startup-failure-triage.md) Category E.

## phenomena

ZCT-2112747431410888704, ZCT-2112410572815409152:`Source Server registered with the remote OS user service manager` Poster. `Server info response is invalid`.

## Part identified

- Failed shape: Desktop read `run/ingress-token` Not in line with running Core, Core `/api/server-info` Returns 200 and anonymous body, Desktop verification failed.
- Recurring: two containers with the same home directory, PID Naming Space Independence, the second Supervisor sentenced the first lock to stale and took over, and its Core covered `ingress-token`. Docker and kernel unix socket can connect across containers, unlike the real cross-host. `serve --daemon` . The return value is extrapolated by code.

## High probability but not proven

ZCT-2112747431410888704 The log shows the same user using the same working-space path on two cluster nodes, one having a success, a few minutes after it continues to fail, and the other always reporting an F-class error. There is no direct evidence of the "two-point shared household catalogue". ZCT-2112410572815409152 There are no desktop logs.

## Design status

- The server root default is only used on this machine: lock does not record the host (`packages/pixcode-server-cli/src/runtime/lock.ts`) Every core startup covers the same `run/ingress-token`, `status.json` and `control.sock` It's shared. `run/` Down. The specification does not have an agreement to share home.
- The lock process identity of this branch (boot_id + starttime) was also determined to be stale at the time of cross-hosting, with the same behaviour as before repair.

## Decisions and materials required

- Product: Whether multiple hosts are supported to share home (e.g. by host run directory or server root).
- User: Confirms whether the two hosts share a home directory (%1)`df -h ~`,`mount | grep " $HOME "`).

## Comments

- 2026-10-26: replaced repair of server root[06 Orphans](../remote-tickets-3-16-2-1022/06-orphan-supervisor-after-server-root-replaced.md)) Let Supervisor stop after the lock has been taken over. When sharing home, both hosts have identified each other's living lock as stale, and the receiver has withdrawn by one. `Restart=on-failure` Restart, take over, and stop every 10 to 20 seconds, Core (independent with inner packaging) PID The second user service of the namespace has been reproduced. Now locks are switched to owner and exit with 0, no more automatic cycles, only the last party to start. The two hosts will still take over from each other on connection or login, and the sharing of home will be supported by the product. E2E:`conversation-session-remote-shared-root-peer-host-ssh`(`--systemd`).
