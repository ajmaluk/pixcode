# Active transcript

`projectActiveSessionMessages(messages, session, rewindEvents)` projects the persistent message ledger into the active branch.

- The input is all persistent messages of the session, session lines (take `revert`) and `RewindTriggered` event; pure function, no reading or writing of storage.
- Continuous rewind gives priority to the `keptMessageIDs` saved by the runtime at that time to avoid resurrecting old branches; unavailable rewind events without `createdMessageId` do not clip messages.
- The success receipt of the internal `/rewind conversation` does not belong to the conversation content and is removed during projection.

`isTranscriptVisibleMessage(message)` reuses the product projection strategy and only retains real user input, visible replies and timeline events; hidden user messages such as runtime reminders, environment information, and interruption markers are not returned.

Caller: `session/messages`, `session/read` of PixCode protocol and `ReadSession` of standalone CLI. The protocol read retains the original complete message form, and it is up to the caller to decide whether to filter by visibility again.
