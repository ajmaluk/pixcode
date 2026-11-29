# Remote scene usage site V1

> Status: Achieved

## Targets and calibers

This site is used to answer the following product questions:

- How many users have successfully used SSH, WSL, Docker, Server Remote Workspace.
- How many users have successfully used mobile phones? Remote Control.
- Web Remote Transformation of control from portal exposure, start-up, match-to-workspace Bridge.
- How many desktop devices are involved in the above scenario?

User UV priority `/event/report` Public Fields `user_id` (b) Heavy weight; Back off when you're not login `device_mid` Go heavy. Desktop devices only press `device_mid` Go heavy. Permeability denominators are used uniformly `app_daily_active` The same caliber of UV.

V1 Do not count cell phones for physics, nor do they count SSH Number of hosts. The former lack stable and compliant equipment markings, while the latter introduce remote host identity and privacy risks.

## Structured boundaries

```text
Desktop renderer               Desktop main / manager              Telemetry core
       |                                  |                               |
       | remote connect / web entry       |                               |
       |--------------------------------->|                               |
       |                                  | terminal lifecycle result     |
       |                                  |------------------------------>|
       | | Low cardinality fields only + public identity fields |
       |                                  |                               |

Mobile Web -- replayable RPC --> relay/main passthrough --> shared desktop host
                 No new reporter will be added, rpc-frame bridge will not be parsed, and the report will be reported from the desktop after success.
```

- Desktopmain only reported at the end of the life cycle of existing connections, matchmaking and host attachment, not carried session/task Business status.
- Cell phone. Web, continue. `web-remote-replayable`; Desktop continued `desktop-continuous` The burial site must not change the semantics of the two news links.
- External Relay No Parsing `rpc-frame`, Web bookle does not add a new independent reporter.
- Remote workspace remote control continues to be used shared-host Attachment, no new Agent Runtime, local host or remote session.
- The site failure must be best effort and must not interrupt the connection, match or bridge.

## Event Definition

All events are fully reported as low-frequency life cycle endings. `event_extra_detail` Allows only the following table fields, all values being string.

### `remote_workspace_connect_result`

Trigger point: A user-initiated remote workspace connection is successful or failed when the desktop Main is successfully connected.

| Fields            | Allow Values                                     | Annotations                          |
| ----------------- | ------------------------------------------------ | ------------------------------------ |
| `result`          | `success` / `failure`                            | Connection Results                   |
| `remote_kind`     | `ssh` / `wsl` / `docker` / `server`              | Remote Type                          |
| `connect_trigger` | `new` / `reconnect` / `restore`                  | New, User Reconnect or Start Restore |
| `error_category`  | See misclassification; Successfully empty string | Low base failed to classify          |

Current start-up recovery only restores disconected tab, does not automatically connect, so V1 does not create `restore`; This item is set for subsequent real automatic restoration, and cannot be misrecorded as a connection.

### `web_remote_control_entry_view`

Trigger point: User click Web Remote Control entry and open the dialogue box.

| Fields           | Allow Values                                       | Annotations                                     |
| ---------------- | -------------------------------------------------- | ----------------------------------------------- |
| `workspace_kind` | `local` / `remote`                                 | Current Desktop Workspace Type                  |
| `remote_kind`    | `ssh` / `wsl` / `docker` / `server` / Empty String | Could be reported by unified workspace analysis |

### `web_remote_control_start_result`

Trigger point: desktopmain handles a visible start-up or re-matching request and obtains its finality.

| Fields           | Allow Values                                       | Annotations                                                                                  |
| ---------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `result`         | `success` / `failure` / `cancelled`                | (a) Visible start-up or re-matching of the final state; `cancelled` Only for historical data |
| `workspace_kind` | `local` / `remote`                                 | Type of target area                                                                          |
| `remote_kind`    | `ssh` / `wsl` / `docker` / `server` / Empty String | Could be reported by unified workspace analysis                                              |
| `error_category` | See misclassification; Not Failed as Empty String  | Low base failed to classify                                                                  |

Automatically restores a remote run that is not a visible start funnel and does not produce this event. Currently Disktop Starts and Refreshs Link No More Bombing Confirms, so it only produces `success` / `failure`; schema reserve `cancelled` Be used only for historical events or other possible platform cancellations and not to take into account failure rates.

### `web_remote_control_pair_result`

Trigger point: The desktop receives a change in the final state of the relay.

| Fields           | Allow Values                                       | Annotations                                                  |
| ---------------- | -------------------------------------------------- | ------------------------------------------------------------ |
| `result`         | `success` / `failure`                              | Match Results                                                |
| `pair_kind`      | `initial` / `reconnect`                            | Current manager life cycle first paired or reconnected after |
| `workspace_kind` | `local` / `remote`                                 | Target working area type at remote control startup           |
| `remote_kind`    | `ssh` / `wsl` / `docker` / `server` / Empty String | Could be reported by unified workspace analysis              |
| `error_category` | See misclassification; Successfully empty string   | Low base failed to classify                                  |

The same transfer status duplicate notifications are not repeated; Enter paid again from disconnectation as `reconnect`.

### `web_remote_control_bridge_result`

Trigger point: Cell phone requests to open the working area Bridge, shared-host Attachment was successfully created or failed.

| Fields           | Allow Values                                       | Annotations                                            |
| ---------------- | -------------------------------------------------- | ------------------------------------------------------ |
| `result`         | `success` / `failure`                              | Bridge, results.                                       |
| `workspace_kind` | `local` / `remote`                                 | Type of target area                                    |
| `remote_kind`    | `ssh` / `wsl` / `docker` / `server` / Empty String | Remote target type; Locally Empty                      |
| `entry_kind`     | `home` / `task`                                    | Open the first page of the workspace or specify a task |
| `error_category` | See misclassification; Successfully empty string   | Low base failed to classify                            |

Bridge Success is "Practical use of Web" Remote Control's main calibre. Matching successfully but not opening the workspace does not take into account the actual user.

## Misclassification and privacy

`error_category` Only allow:

- `auth`
- `connect`
- `deploy`
- `host_start`
- `attach`
- `relay`
- `unknown`

Catalogues can read error codes or messages locally, but only the number of count values can be uploaded. No upload is allowed in any event:

- `workspacePath`
- `workspaceIdentity`
- `remoteSessionId`
- SSH host, username or port
- Docker container
- WSL distro
- Original error message or error stack

## Calculation of indicators

| Indicators                                  | Calculator                                                                                                      |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| SSH Users used                              | `remote_workspace_connect_result` Medium `result=success && remote_kind=ssh` Press an actual heavy.             |
| Users by remote type                        | Ibid., by `remote_kind` Group and press actor to heavy                                                          |
| Web Remote Number of users used for control | `web_remote_control_bridge_result` Medium `result=success` Press an actual heavy.                               |
| Web Remote Control Usage                    | Web Remote Number of users used in the control/ same period `app_daily_active` actor UV                         |
| Desktop Devices                             | Press for target success event `device_mid` Go heavy.                                                           |
| funnel conversion                           | \* The present document is being issued without formal editing, without formal editing, without formal editing. |

The search rule for an actual `user_id` Use non-empty hours `user_id`, otherwise use `device_mid`. Client does not add `actor_id` fields, do not do cross events UV to heavy.

## State ownership and realization position

| Status / Fact                      | Owner                                            | Bury a little bit of position.         |
| ---------------------------------- | ------------------------------------------------ | -------------------------------------- |
| Remote Workspace Connection Final  | desktop remote IPC / session manager             | IPC Return before success or failure   |
| Web Remote Control Access Exposure | desktop renderer                                 | Dialogue Open Action                   |
| Early Start Final                  | desktop remote IPC                               | start/reset Request Finality           |
| Relay Match Status                 | WebRemoteControlManager                          | Transport status migration             |
| workspace-scope Host attachment    | WebRemoteControlManager + shared-host attachment | Bridge Attachment                      |
| User & Desktop Device common field | TelemetryCore                                    | Existing `/event/report` Public Fields |

## Case Planning and Croping

The following must be covered:

- SSH/WSL/Docker/Server New connection successfully and failed field stability.
- Reconnect Visible Carry `connect_trigger=reconnect` Normal connection default `new`.
- Local and remote workspace entry, startup with the Bridge event.
- First paired and after breakup reconnect paied.
- The failure of the attachment only produces a permitted error classification and does not leak the target information.
- The reporting failure for telemetry does not change the return value of the original business.

Cuts for the current period:

- Do Not Add conversation/session E2E; This function does not modify the syntax or protocol for the status of conversion.
- V1 Do not measure the number of mobile phone devices, remote hosts, logical sessions, and the length of time they are sent or connected; Logical session with observable connection by [Remote Workspace Connection ARMS Custom Event](./remote-usage-arms-telemetry.md) Take it. ARMS It's... `active_target_count` Only de-sensitized diagnosis is performed, which varies from remote host to host.
- Do not forge connection events to start resuscitation.
- Not in relay, Web bookle or `rpc-frame` Add a burial site.
