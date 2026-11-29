# topic-resource-tool

Based on [Conversational Tool Design](../../../../../../../docs/architecture/pixcode-app-control-design.md) 0.8. `ReadTopicResource` is the only successor of the original `ReadSessionContext(topic, attachment)`.

- Public side: Tool name, input and output schema of `contract.ts`; ToolEntry of `../handlers/read-topic-resource.ts`. `reader.ts` is internal implementation.
- Enter `{ inputId?, messageId, index? }`, which is consistent with the resource index written by the Host to the topic history attachment; `index` defaults to 0. Output `{ status, path, fileName, mime, bytes, messageId, index }`.
- Authorization only comes from the latest real user input with `botGroupSource` in the current session; when passing `inputId`, the resource must be in the resource index of the snapshot; the Host port is then verified according to the authorization ID. The model cannot specify other sessions.
- Side effect: After reading the resource through the Host port, it writes the managed binary artifact of the session retention period, so it is not read-only; `sideEffectScope: "session"`, no approval is required, and the timeout is 5 minutes.
- Registration: Register only after `topicResourcePort` is injected at runtime, delayed exposure; does not belong to the dynamic workflow grayscale gate; workflow actor is disabled.
- Errors: Missing ports, no authorization, unindexed resources, inconsistent sizes or encodings will all throw errors and will not fall back to other sources.
