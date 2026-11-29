#Conversation input source (ConversationInputSource)

User messages can take a structured source `source`. The interface uses it to display "From plugin X" and "From session...".
The default means that the user enters it himself. The origin is the fact that the trusted caller wrote it, the CLI does not infer it from the text, nor let the model set it.

This article is the complete contract of the CLI to the source. The agreement is in the form of
`packages/shared/src/pixcode-protocol-v4/input-intent.ts` (`conversationInputSourceSchema`),
CLI internal shapes in `packages/contracts/src/interfaces/session.port.ts` (`TurnInputSourceMetadata`),
Both places must be consistent.

## 1. Source type

| kind        | Field                                        | set by who                                                                                                           |
| ----------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `pluginUi` | `pluginId`, `toolCallId` | The plug-in UI is sent on behalf of the user via `ui/message` |
| `genUi` | `path`, `title?` | The interactive view is sent on behalf of the user |
| `session` | `sessionId`, `title?` (`title` reads only old data) | App Host: injected into the caller session by app-control when the model is sent across sessions |
| `extension` | `pluginId` | App Host: The extension gateway sends the plug-in ([Extension Host §17.8](../../../../../docs/plugins/extension-host.md#extension-host)) |

- Each is a strict object: if there is one more field or one required field is missing, the entire command will be rejected as `proto.invalidPayload`.
- `extension.pluginId` is a non-empty string and has the same value rules as `pluginUi.pluginId`. It comes from the extension process self-report and is only used for display and attribution, not as a basis for authorization (Extension Host §7.3).

## 2. Entrance

| Command | Field | Description |
| ------------------------------- | -------- | ---------------------------------------- |
| `sendText` | `source` | All sources |
| `createSession.firstInput` | `source` | All sources; the same first writing path as `sendText` |
| `editUserQuery` / `retryTurn` | — | Inherit the source of the original intent that was edited or retried |
| `sendQueuedNow` | — | Use the source of the original queue item |
| `createSelectionSideSession` etc. | — | without source |

## 3. Who can set up

```text
Model/Tool ──► Session control tool (cli_* / app_*)──► strict input parameter, no source field
                                               └─ App facade fixed {kind:"session"}
Extension ctx.sessions.* ──► Window Host extension gateway ──► Inject {kind:"extension", pluginId}
Rendering process / mobile phone ────► Host ──► sendText (pluginUi / genUi)
                         │
                         ▼ V4 command (stdio, the opposite end is only Host)
                       CLI: Only read the source from the command payload and write the canonical intent as is
```

- Only the App Host on the V4 command channel can set the source. The CLI's stdio peer is only the Host, and the CLI no longer distinguishes between callers within the Host.
- Models and tools cannot set sources:
  - The model input parameter of the session control tool is strict schema, and there is no `source` field. If it is included, it will be rejected;
  - CLI runtime, tool execution and model output do not construct sources;
  - CLI does not infer sources from text.
- App side requirements (responsible for the extension host P3c App step): `extension` can only be injected by the extension gateway. Host must reject `sendText` / `createSession` with `extension` source from rendering process and mobile phone. This CLI cannot be verified for the Host.

## 4. Persistence

The source is written together with the canonical input intent, the table structure is not changed, and migration is not required:

- Input to start execution: user message `metadata.conversationInputIntent.source` (complete fact, checked against schema when read) and `metadata.inputIntent.source` (old seed). Both are in the `data` column (JSON text) of the CLI session library `message` table.
- Queued input: session input ledger `payload.conversationInputIntent.source`, in the `payload` column (JSON text) of the `session_input` table. The queue itself is not persisted across processes (discarded on restarts and leaves a trace).
- Cold recovery reads back the source from `conversationInputIntent`.
- **Approved (user, 2026-11-05)**: The `extension` source will be written into the JSON of the above two columns as new values. The table structure remains unchanged and the user has approved it. All subsequent changes to the database (table structure, migration, writing new types of data into existing libraries) must first be manually approved by the user.

## 5. Projection

- `userInput` line with `source`; `queue.items[]` with `source`.
- live comes from the same source as cold recovery output. Desktop and mobile read the same line.
- Interface copy ("from plug-in X") belongs to the App, not the CLI.

## 6. Idempotent

app-control command (commandId prefix `app-control-`, model cross-session tool and extended writing share this facade)
The request identity contains the source (`requestIdentity` of `command-inbox.ts`):

- Retry with the same `commandId`, same source: `duplicate`, only one message is generated.
- The same `commandId`, `pluginId` is different: `proto.commandConflict`.
- The display title of the `session` source does not participate in the identity (existing rule).

## 7. Ability position

`runtime/capabilities` returns `extensionInputSource: true`.

Before the App sends a command with the `extension` source, it must first confirm the capability bit (`PixCodeAgent.supportsExtensionInputSource`). When there is no capability bit, app-control reports `unavailable`: it will not be sent, nor will it be sent after removing the source. The reason is that the old CLI behaves differently for the two portals:

| Portal | Behavior of the old CLI |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `sendText.source` | `discriminatedUnion` does not recognize `extension`, the entire command `proto.invalidPayload`. The failure is visible, but the cause is not clear.                                     |
| `createSession.firstInput.source` | `firstInput` is a non-strict `z.object`, `parseCommandEnvelope` silently strips `source`. The conversation and first message are created as usual, the message has no origin. This is a silent downgrade. |

## 8. Compatibility: old apps read new sources

```text
Write: New App ──(capability bit)──► New CLI ──► Persistence intent.source = extension
                                         │
Rollback: Reinstall the old app ──► Old CLI cold recovery ──────┘
        Old CLI: conversationInputIntentSchema does not recognize extension → complete fact fails overall
              → Return the metadata.inputIntent seed (without verification) → source the userInput line as is
        Old App:
          There is line-by-line degradation (from 2026-11-04, 04-sync rule 13) → this line becomes an unreadable placeholder line, and other lines are normal
          There is no line-by-line downgrade → the entire snapshot is rejected → fault.subscription.contentRejected, the session cannot be opened
```

- There is no running version skew by default: the local CLI is packaged with the App; the remote Source Server only promises the same version by default (`minCompatibleVersion` is equal to the product version by default, see [R3 Remote Architecture](../../../../../docs/architecture/r3-source-server-remote-architecture.md)); mobile pages are published in `app_version` sub-directories ([Remote v4 Static deployment](../../../../../docs/web-remote-control/remote-v4-static-deployment.md)).
- See [04-sync rule 13](../../../../../docs/v4-refactor/04-sync-and-recovery.md) for line-by-line downgrade.
- The skew only occurs when rolling back: the user reinstalls the old app, and the old CLI that comes with the old app reads the history written by the new CLI.
- Results by location:

| Location | Old App (with line-by-line downgrade) | Older App (without line-by-line downgrade) |
| ----------------------------- | ------------------------------------------------------ | ------------------------------ |
| Rows in snapshot `rows.window` | This row becomes a placeholder row and the text is not displayed | The entire snapshot is rejected and the session cannot be opened |
| Lines in delta | This frame is rejected, same as above after forcing snapshot | Same as left and overall failure |
| `rows/range` History backfill | This row becomes a placeholder row | The entire page is rejected |
| `queue.items[]` (Area A, strict) | The entire snapshot is rejected; it will not appear after rollback (the queue is not retained across processes) | Same as left |

- The existing negotiation mode is not applicable: `hostCapabilities` (CLI decides what to publish according to the Host declaration) can only constrain the new CLI; when rolling back, the old CLI reads the data, and the new CLI is not present. Therefore, no new negotiation mechanism will be added.
- **Decision (user, 2026-11-05): Do not handle rollback. ** Known consequences: After reinstalling the old version of the app, messages with plug-in sources will appear as placeholder lines in the app with line-by-line downgrade; older apps cannot open these sessions. Reason: It only appears when rolling back, there is no version skew during operation.
- Mitigation considered but not adopted: The new CLI only writes the `extension` source into the verified `conversationInputIntent`, and does not write into the old seed `inputIntent`. When the old CLI returns the seed, the message is displayed normally, but the source is not marked. The price is an asymmetry in the persistence format. This will be evaluated again when rollback is supported in the future.

## 9. Test

- `packages/bootstrap/tests/v4-extension-input-source.test.ts`: Capability bit; `createSession.firstInput.source` and `sendText.source` are dropped into the library, queued items and `userInput` lines; cold recovery keeps the source; illegal sources are rejected; use the baseline schema to reproduce the reading results of the old App and the old CLI.
- `packages/bootstrap/tests/command-inbox.test.ts`: Same request retry conflicting with `pluginId`.
- `packages/core/tests/session-control/tools.test.ts`: Session control tools do not expose `source` to models, calls with `source` are rejected.
