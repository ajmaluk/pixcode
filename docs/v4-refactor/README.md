# V4 Session Structure: Current Status and Document Navigator

Update: 2026-07-15

V4 conversion Main link is down: CLI Maintain canonical facts, code inbox and regulation; Host/relay Forward connection with topic; renderer/web Subscriptions, sends command, and retains only partial UI status.

This directory combines two types of documents:

- Current specifications: schema, recovery, fault, sessions-index (b) Still binding the current code;
- Implementation trajectory: phasing, review, deletion/parity The log migration is based on the text's legacy path, number of rows and " to be achieved " only for the current state.

Prefer product semantics to read [Conversation Product Protocol](../conversation-product-protocol.md) System overview first reading [PixCode Protocol](../pixcode-protocol.md) and [Message Flow](../architecture/message-flow.md).

## Current Topup

```text
Electron / Web / mobile remote
  |-- SessionPane + read-only projection stores
  |-- command(commandId, clientId, baseRevision, payload)
  `-- local draft / scroll / focus / optimistic overlay
          |
          | @pixcode/rpc MessagePort / remote attachment
          v
Host connection scope
  |-- trusted clientMode / connectionId
  |-- owned topic subscription routing
  |-- runtime generation / stale subscription cleanup
  `-- no conversation reducer or second queue
          |
          | @pixcode/shared/pixcode-protocol-v4 over stdio
          v
PixCode CLI
  |-- transcript + session metadata + goal facts
  |-- V4 command inbox / durable input admission
  |-- ProductProjection + SessionsIndexProjection
  |-- topic publisher: snapshot / delta / seq / logEpoch
  `-- runtime config, queue, interaction and active/background work
```

Cell phone. `/remote` Pass. shared-host Antachment connecting desktop already exists, to carry the target workspace scope Local/Remote Host. Relay and desktop Main only for recognition, pairing, heartbeat and frame/app Payload fax, does not own session, queue, snapshot or program.

## Current Not Variables

- The conversion of the UI by the promotion rolls does not re-engineer the turn, Timeline, endedness or action avilability from the flat message array.
- used `commandId` Identities and options `baseRevision`; ACK Clear division of labour with follow-up practice.
- Every one attachment/subscription Independent, independent, independent, seq and independent; The next line frame only delivers owner port.
- It's not like you're a cop. It's a cop. Mobile remote is replayable. Shared CLI Facts, but recovery route cannot spread to the desktop online main link.
- snapshot atom replacement; Delta must be continuous; gap/epoch Change triggers resync, not to allow late online frame coverage while returning.
- Session Queue and interation pending state CLI; Host, relay, renderer do not create a second accessed Queue.
- identity/cache/topic Isolated use `workspaceIdentity?.trim() || workspacePath`; Path execution still in use `workspacePath` The remote link's still to be carried. `remoteSessionId`.
- `tasks-index` There's a long-term team together and... pin/archive/group/unread (a) Organizational patterns; `sessions-index` Only have list activity and real-time details summaries, and the client does field level join for the left table with taskrow.

## Current Code Entry

| Layer              | Access.                                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| V4 schema          | `packages/shared/src/pixcode-protocol-v4/`                                                                |
| UI transport/store | `packages/ui/src/v4/agentConversationTransport.ts`,`conversationProjectionStore.ts`,`sessionDataLayer.ts` |
| UI pane/commands   | `packages/ui/src/v4/SessionPane.tsx`,`ConversationComposer.tsx`                                           |
| Host/service route | `packages/services/src/pixcode-agent/pixcodeAgentConnectionScope.ts`,`pixcodeAgentService.ts`             |
| CLI gateway        | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/v4-gateway.ts`                               |
| CLI projection     | `product-projection.ts`,`sessions-index-projection.ts`                                                    |
| CLI commands       | `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/commands/`                                   |

## Document Index

| Documentation                                                          | Current Role                                                |
| ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| [01-topology.md](./01-topology.md)                                     | (a) Tunneling and job design; Read with Current General     |
| [02-projection.md](./02-projection.md)                                 | Design and decision basis                                   |
| [03-commands.md](./03-commands.md)                                     | command/ACK/inbox Specifications and uncompleted items      |
| [04-sync-and-recovery.md](./04-sync-and-recovery.md)                   | topic Subscription, seq, snapshot, limit                    |
| [05-transport-and-backpressure.md](./05-transport-and-backpressure.md) | transport/wire/backpressure Specifications                  |
| [06-ui.md](./06-ui.md)                                                 | V4 UI design and implement trajectory                       |
| [07-persistence.md](./07-persistence.md)                               | Canonical facts, projection reconstruction and migration    |
| [08-phasing.md](./08-phasing.md)                                       | History phasing and clean-up tracks, not current schedule   |
| [09-protocol-schema.md](./09-protocol-schema.md)                       | Early schema design; Leave field conflict to code 10        |
| [10-protocol-spec.md](./10-protocol-spec.md)                           | V4 Field Master Specification                               |
| [11-deletion-plan.md](./11-deletion-plan.md)                           | Historical Delete Implementation List                       |
| [12-fault-catalog.md](./12-fault-catalog.md)                           | fault/reason Code Glossary                                  |
| [13-golden-test-mapping.md](./13-golden-test-mapping.md)               | Case to reducer/protocol/WDIO Evidence Map                  |
| [14-sessions-index.md](./14-sessions-index.md)                         | sessions-index Current specification and portal realization |
| [design-review.md](./design-review.md)                                 | Pre-relocation code audit and risk trail                    |
| [review-meeting-brief.md](./review-meeting-brief.md)                   | Review history input, not a summary of the status quo       |
