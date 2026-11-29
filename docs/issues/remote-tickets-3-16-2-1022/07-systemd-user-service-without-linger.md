# System used user service unopened linger: Core, Agent With the mission stopped.

Status: ready-for-human

belong to:[01 Dispensary records](01-ticket-triage.md). Worksheets: ZCT-2112831808419442688(No logbook, mechanism reproduced, not substantiated on this worksheet). Line number by `v3.16.2` Yes.

## phenomena

User feedback SSH Easy to break, no task can be resumed after each automatic reconnection. "Tasks already running on the record will continue" `nohup ./gradlew …`.

## Mechanisms (repeated)

```text
Remote (systemd host, SSH in service mode)
sshd → logind session → user@UID.service
  └─ in.uthakkan.pixcode.server.<hash>.service(Restart=on-failure, WantedBy=default.target)
       └─ Supervisor → Core → Agent CLI → bash → nohup gradle (same cgroup)
Disconnected: PixCode's SSH session is the only session for this user → session ends
  └─ Linger is not enabled: systemd stops user manager after 10 seconds → the entire service cgroup is terminated (nohup cannot save it)
Reconnect: New SSH session → User manager restart → New Core (new port) → The original round has been interrupted and can only be continued manually
```

- Unit definition: `packages/pixcode-server-cli/src/platform/serviceManager.ts:66-71`; Detection and registration: `:166-196`,`:212-214`. Product code does not process linger; One. `enable-linger` Call on Authentication Script `packages/pixcode-server-cli/scripts/verify-remote-ssh.mjs:164`.
- Recurring (Docker: Ubuntu 22.04 + system 249 + sshd, real 3.16.2 package): 10.07s after session `Stopping User Manager` Right away. `Stopped PixCode Server`; Cgroup `nohup sleep` I was killed, too. After Stop status.json It still says, "Ready and dead." pid/port.

| Experiment                      | Break interval | Result                                                   |
| ------------------------------- | -------------- | -------------------------------------------------------- |
| No Linger, only one session     | 15s            | Killed, reconnected and new, Core.                       |
| No Linger                       | 5s             | Survive.                                                 |
| Open Linger                     | 15s            | Survive.                                                 |
| No Linger, open another session | 15s            | (a) Survival; The session was closed and 10s was killed. |

- Only the task will not be suspended when Desktop breaks (Core's WS closes only to release subscriptions). `server-core/http.ts:189-194`); The problem is that the end of the session led to the cessation of the entire service.
- Conflict with specification and file: R3 Main specification REMOTE-03 Assuming that daemon does not rely on login sessions; Third row of banner `remote.conversation.tasksContinue` Show Unconditional (%1)`RemoteConversationDisconnected.tsx:59`).
- Discovery by-catch: when reconnected `serve --daemon` Automatically compete with ssystemd, 1 return in 3 times `starting, port:null`(`76edccb16a` ) 1 time, 9.75s (up close to the 10s ceiling of 3.16.2, `46b6a998f2` It's relaxed.

## Disconnection per se (insufficient evidence)

Keepalive is 15s x 3 `packages/server/src/remote/sshAuth.ts:4-6` About 60s was sentenced to death without a reply, which was processed by sshd, and Core/gradle The load is irrelevant, the verdict is not sensitive. The same version of the sample with the log is first. `read ECONNRESET` Again. `connect ETIMEDOUT`; The return log is also uploaded. `read ECONNRESET`. The most likely is the disruption of the network links; Far OOM(gradle build) is a minor candidate.

## Product decisions required

Triple 1 (sync changes R3 specifications and E2E):

1. Automatically open linger (required to confirm permissions and effects on remote systems).
2. No linger retreated during detached fallback.
3. The status quo is maintained, but UI is telling the truth that only "missions will continue" when they are established.

## 3.16.3 Status

Not repaired. No submission for processing linger; `3f0aa63628` Only keepalive disconnection case; Existing E2E The container was not stymd and could not be covered.

## To be completed

Export logs on the day of the break-up; Far `loginctl show-user $USER -p Linger -p Sessions`,`journalctl --user -u 'in.uthakkan.pixcode.server.*'`,`sudo journalctl | grep -E 'Removed session|Stopping User Manager|Out of memory'`,`free -h`; Is it still open? SSH/tmux Session. Distinction experiment: `sudo loginctl enable-linger $USER` After a long rerun and a grid break of more than 30s, the mission is confirmed by survival.

## Authentication requirements

With a stymund SSH E2E: Core's claim after the 10s is broken `startedAt` No change, cycle continues.

## Comments

- Reconnect is disabled while the banner is busy, and the text still writes "Reconnect to condition" working., the case needs to be uniform (similar) ZCT-2112908912096673792).
