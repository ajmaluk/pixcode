# bot-topic-history-attachment

`topicHistoryAttachment.ts` writes Feishu topic increments as a `text/plain` attachment, and delivers it to the model along with user messages; server-side archiving is used for permissions and checkpoints, and does not generate model hidden messages.

- Public side: `createTopicHistoryAttachment` in `../topicHistoryAttachment.ts`, see signature in `contract.ts`.
- The attachment contains the snapshot ID, coverage and message text; files and pictures only list resource indexes (A1, A2...), and the content is not expanded. Each index item is `{ inputId, messageId, index }`, which is the input to `ReadTopicResource` ([Conversation Tool Design](../../../../../docs/architecture/pixcode-app-control-design.md) 0.8).
- If the upper limit of protocol attachments is exceeded, an error will be thrown and the text will not be truncated.
