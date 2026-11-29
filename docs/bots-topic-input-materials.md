# Feishu/Lark Topic Input Materials Refactor

The current ingestion, stop-continuation, and migration contract follows [Topic collaboration](bots-feishu-group-collaboration.md#topic-collaboration-implementation-contract): first ingestion prepares the root reference and history attachments; after ingestion no @ is needed and the root reference is not repeated; a new message stops continuation of the old round. The input material formats below remain in force, and old verification records do not mean this refactor has passed acceptance.

## Manual verification for this stop-continuation refactor

The user starts this checkout themselves; dev is not started during this implementation. Enter the Feishu test group, enable the group, and verify in the following steps:

1. Inside a topic of a user root message, first send two discussions, then @ for the first time. In the PixCode task list open the corresponding independent task and check the first root reference, the openable topic history attachments, and the current attachments.
2. Directly send an ordinary message in that topic without @. It should continue the same task, display this message's real sender and body, and not repeat the root reference or the first history.
3. During execution, send two supplements in succession. The next round starts only after the old run ends; the App displays the two messages separately, attachments belong to their original messages, and batching does not display the spliced internal execution body. Batched input provides no single-message edit entry, avoiding overwriting other messages in the same batch.
4. Check the two messages' respective execution reactions; an interrupted input must not be marked successful by a later completion event. The topic shows no "waiting to execute/cancel queue" card, and legacy queued cards should be invalidated.
5. Replying to a bot main-chat message to form a new topic should create an independent task. Open a second topic and confirm the two tasks and the group default task do not mix contexts.
6. After `/stop`, ordinary input can continue; after `/leave`, ordinary input does not execute, and @ again restores the original topic task. After history is turned off or permission revoked, execution must not be incomplete.
7. Open the same task in mobile remote control and check per-message display, material preview, and recovery results; check light and dark themes separately. Real acceptance for Feishu, Lark, mobile, and cross-operating-system is recorded separately, and unoperated items remain pending verification.

Automated results and submission status follow the topic collaboration document's acceptance record for this round; the old counts below are only historical records.

The `/enable` permission guidance also lists `im:chat.members:read` (view group members), noting that it is used to display sender usernames and is an optional permission; tasks can still execute without it. Topic history read permission remains required, and blanket wording such as "missing any permission makes execution impossible" must not be used. The Chinese and English guidance are consistent.

The `/enable` success reply (first enable, re-enable, or repeated execution) must include administrator permission guidance: open the corresponding Feishu/Lark open platform console, select the bot app, enable app-identity message read permissions in permission management (including im:message.group_msg), and after publishing takes effect @ in the topic. Attach the corresponding platform console link and make clear that enabling the group does not mean the app permissions are already in place; do not automatically modify platform permissions and do not require lark-cli. The Chinese and English replies stay consistent, and `/disable` does not attach enable guidance. Real scenarios are manually verified by the user; dev is not started.

## Default history and execution preconditions (latest rules)

Groups without historyEnabled configured default to on, and an explicit false is retained. Topic history reading is an execution precondition: missing permission, a missing read interface, or a read failure creates no task, submits no input, advances no checkpoint, and does not degrade to quote-only. When explicitly off, prompt `/history on` and pause topic execution; group main chat, private chat, and control commands keep their original behavior. This rule supersedes the old records below about degrading on history gaps and defaulting off.

```text
First ingestion/gap recovery → history switch → native thread history read (the root message's first send is also checked)
                     ├ Success → material preparation → CLI receipt → checkpoint
                     ├ Missing permission → administrator enable guidance, no execution
                     └ Temporary failure → retry prompt, no execution
```

Permission errors are retained as typed errors, and an ordinary network failure is not described as missing permission. The administrator checks app-identity message permissions in the corresponding Feishu/Lark app's permission management, especially im:message.group_msg, and re-@s after publishing takes effect; lark-cli is not required and execution is not automatically backfilled. Guidance links use the corresponding platform's open console. Reference the official history interface: https://open.feishu.cn/document/server-docs/im-v1/message/list . Limited history gaps after an explicit successful read are still marked through attachments and are not falsely claimed complete.

Verification: 178 related unit tests, root typecheck, lint, verify:pre-push, and format checks passed. Dev was not started; real Feishu/Lark, mobile, and other OS await the user's manual verification. In a group where history is not explicitly off, @ directly inside a topic; with missing permission there should be only enable guidance and no new task, and execution happens only after re-@ once permission takes effect. Main chat and private chat remain normal.

## Topic task isolation and migration

All topics bind independent tasks, including the scenario where a user topic-replies to a bot main-chat message.
A task is created only after materials are prepared for the first trigger; an ingested topic continuously receives human messages without repeated @.
Old topicAliases migrate once at a safe boundary into independent bindings, retaining old task records without copying the whole context.
After migration completes, the alias runtime path is no longer used. Existing independent tasks keep their original bindings.

A new task's title is "Feishu/Lark · group name · topic title"; user renaming does not change the binding.
Old tasks are not automatically renamed, no extra task-creation notification is sent, and no worktree is automatically created.

This specification supersedes the old plan's body-spliced quotes, automatic summaries, and bot_topic_context injection method.
Group/topic authorization, task binding, the unique queue, cross-device recovery, and result pushback boundaries are retained.

## Input and timing

| Material                       | Existing mechanism                                                                |
| ------------------------------ | --------------------------------------------------------------------------------- |
| Message body                   | Ordinary input                                                                    |
| Explicitly quoted text         | Standard conversation quote containing the real original text                     |
| Explicitly quoted images/files | Ordinary attachments, prepared completely before submission                       |
| Topic history                  | A viewable text attachment generated by referencing the long-text paste mechanism |

```text
Trusted inbound → authorization, topic, and ingestion-state validation → body + quotes + attachments prepared
         → target runtime attachment deposit → CLI CommandInbox single receipt
         → after confirmation, save associations and advance the incremental checkpoint
```

Quotes reuse the existing encoding and parsing, and the UI restores the quote entry; `[Quoted message]`, raw JSON, and bare IDs are not displayed.
A quote is not a command/approval. When the existing quote capacity is exceeded, the incomplete submission is rejected and cannot be silently truncated.

## History format and reading

The first collection gathers the root message and pre-@ discussion; later collections take only the delta after the last confirmed receipt, and messages after the current @ are left for
the next time. Deduplicate by message ID, excluding this body, explicit quotes, submitted inputs, bot results, and status cards.
The automatic read cap remains 200 related messages plus the first root message, recording gaps without promising complete history.
When the history API read fails, only a gap-note attachment is generated; even if that input is accepted, it cannot advance the history read checkpoint. The next @ still backfills from the position of the last successful read that was confirmed received.

UTF-8 `.txt` format version 1: topic name, message count, coverage start/end times and timezone, and a completeness note; messages M1, M2 are listed in time order,
each containing the sender name (when available), open_id, time, reply association, and the original text with line breaks.
History images/files list names, types, resource references A1, A2, and not-yet-read state, without embedding binaries.
The UI displays "Topic history · N messages". With no delta and no gap, no duplicate attachment is generated.

An independent topic-history source marker is used, reusing the paste-attachment lifecycle without the long-paste character threshold limit.
The model first receives a file reference, and content enters context only after it actually reads it; there is no automatic full-text injection and no pre-invoked model summary.
Long-file segmented reading and later compaction reuse existing capabilities. The full text cannot exist simultaneously in the body and in a hidden model message.

## History attachments

Each history file's M1/A1 indexes are resolved together with that file's identity, and the server maps the real group, topic, message, resource, and
authorization version; they cannot be mixed across rounds. Names, IDs, and file body text cannot serve as authorization sources.
Explicitly quoted attachments are downloaded this time and submitted as V4 attachments, without splicing in Host path notes. The existing maximum of 4 attachments per message applies; the Bot common processing layer no longer limits a single attachment's byte count, and after a successful download it is cached and submitted by the existing path. When attachments exceed the limit or a resource is unavailable, the whole message is rejected and the first few cannot be taken to continue execution; platform download limits and downstream attachment capability validation remain in force. Other history attachments are read on demand through built-in capabilities, revalidating the access scope each time.
It does not depend on lark-cli and does not automatically load lark-im or require separate QR scanning to read the current bot conversation materials.

## Queue, presentation, and compatibility

Group input is arranged top to bottom as "sender → conversation quote → images/files and history attachments → user body", right-aligned as a whole, reusing the existing 8px spacing and quote/attachment components. Desktop and mobile share this order; ordinary desktop input material order stays compatible.
When there is only an @ and no body but there is a quote or this round's history material, the material itself is submitted, without backfilling instructions such as "Please answer the quoted message..." to impersonate the user body, and the UI leaves no empty bubble. When there is only an @ and no submittable material, it continues prompting for the request to be supplemented. Old message bodies are not rewritten through string guessing or deletion.

Required-material failure rejects the whole message; optional history gaps are recorded in the attachment, without extra history-loading prompts or content messages.
Generation and injection of bot_topic_context stop; old records are read compatibly but are not reinjected and user history is not deleted.
The server retains original-text archives, checkpoints, and resource indexes for deduplication and authorization; they are not hidden model context.
The CLI source carries only the topicHistory checkpoint, coverage state, message count, and each resource message's ID/resource count; it no longer passes the complete topicContext original text, avoiding a large command frame outside the attachment. The old topicContext source is still used for ReadTopicResource resource-index validation; compatibility reading of its original text was deleted on 2026-11-03.
Text preview follows chunked attachment reading: only text/plain attachments marked as topic history or pasted text in the current authoritative conversation row are allowed, with row identity, attachment index, and references still validated; an arbitrary path cannot serve as a preview source.
Source metadata runs through upload, command, queue, editing, execution, conversation, and recovery; attachments still referenced by pending inputs cannot be
cleaned up early. A lost confirmation queries the original commandId and adds no command to execute again; existing unconfirmed-receipt records are not resubmitted and do not fetch history, and new discussion in the interim cannot be written into the original input.
Desktop keeps desktop-continuous; mobile keeps web-remote-replayable. Remote carries workspaceIdentity
and remoteSessionId, uses resources accessible to the target, and creates no new Host/runtime or second accepted queue.

## Acceptance order

Write failing tests first, then implement: quote round-trips and capacity, text-file names/IDs/original text/time and coverage gaps, attachment-index
isolation, source marks across upload and queue recovery, no hidden injection, permission revocation, and lost confirmations. Desktop/mobile check quotes and
attachment preview, queue, and history recovery. Run type checking, Lint, relevant unit tests, and E2E, then use real Feishu natural language to verify
material reading and original-topic results; unavailable service stand-ins must not masquerade as real acceptance. Unverified Lark/remote/other OS are explicitly recorded.

## Acceptance for this presentation adjustment

Group result body text sends only the result, without appending Desktop, Mobile Web, name, or open_id prefixes; source metadata is retained for internal association. This ordering and source-label adjustment uses real-scenario manual acceptance and adds or extends no E2E. Check the sender, quote, attachment, and body order and that quote-only inputs have no empty bubble, then submit a request from Desktop and confirm the Feishu reply has no source prefix.

## Real manual acceptance

First confirm the test bot's connection is held by this branch's `pnpm dev:desktop`; when another workspace's Dev occupies it, old-version results cannot be recorded as passing this round. The Feishu window is operated by the user.

1. In the enabled test group, the bound user sends `@bot /history on`. In a new topic, first send two discussions without @ and confirm no execution task appears.
2. Reply to one of the texts and @ the bot, asking it to answer together with the other discussion. The body shows only this request, the quote entry opens the real original text, and the history file contains only background not used as this quote.
3. Send another ordinary discussion, then @ the bot. The new history attachment contains only the delta; opening it shows names, open_ids, original-text line breaks, and the coverage note. With no delta, no duplicate attachment is generated.
4. Upload a local test txt, reply to that file, and @ the bot asking it to read the verification code. PixCode must show an ordinary file attachment, the body has no local cache path note, and it can be read without lark-cli authorization.
5. Ordinarily send another image or file, then separately @ with a request to analyze that history attachment. The history txt lists the resource index, and the model calls the built-in ReadTopicResource on demand to download it; it must not read across topics and must not require QR scanning.
6. After editing/sending immediately from a Desktop queue item, confirm the quote and attachment are still there. Mobile remote control should connect to the same Host and separately verify preview and recovery; a narrow-window check cannot substitute for the real mobile pipeline.

This round's local test file: `/tmp/pixcode-topic-materials-20260908.txt`, containing an independent verification code and multiple lines of text. That path is only for development acceptance, not a product runtime dependency.
History resources use another file, `/tmp/pixcode-topic-history-resource-20260908.txt`, whose verification code differs, avoiding mistaking a read of the previously quoted attachment for a successful history-resource read.

## Verification record for this round (2026-09-08)

- The Desktop controlled integration `feishu-topic-runtime.test.ts` passed: real Host/CLI quote and file enqueueing, cancellation, history-material dequeueing, and original-text preview at 1280/430 widths. Run record: `desktop-e2e-20260908115301804-p96021-286ab284a6e12787`. The materials came from fixed test inputs and do not represent native Feishu history API acceptance.
- Actual runs exposed and fixed the problems of group files still splicing old paths, the conversation-row schema stripping attachment sources, and the three preview layers still allowing only media types; failing tests and post-fix protocol/runtime checks are retained separately for each.
- The latest `pnpm typecheck`, root Lint, and changed Agent file Lint all passed (Lint still has pre-existing warnings); 64 group-service and history-material tests, 30 attachment-reading runtime tests, and 11 preview-response protocol tests passed. History API failure not advancing the checkpoint already has a regression assertion.
- `pnpm verify:pre-push` and this round's staged-file format check passed. The user temporarily cannot do manual testing, so native Feishu acceptance remains pending verification.
- The extended run of the old `session-persistence.test.ts` did not pass: the pre-existing model stand-in lacks `setModelIoFullRetentionEnabled`, and there is an unhandled MCP startup-probe exception. Troubleshooting attempts to complete the stand-in still timed out, so the unrelated test fix was not included in this change; this round's real artifact reading uses the independent `text-attachment-preview.test.ts`, with MCP startup unrelated to attachment reading disabled.
- Native Feishu manual input, real mobile remote control, Lark, and Windows/Linux have not yet been accepted, and narrow-window or controlled-material results cannot substitute for them.

### Card quote original-text fix

When quoting a bot Card 2.0 message, fetching the specified message must pass `card_msg_content_type=user_card_content` and then extract the visible body. The client-upgrade placeholder content returned by default cannot serve as the original text. The root cause was confirmed through two request forms against the same real message. History currently keeps only a type marker for cards, and this change does not expand the history card content scope; card approval identity validation and attachment resource reading keep their original semantics. Manual acceptance: reply to a bot card and @, open the PixCode conversation quote, and it should show that card's real body.

Verification record: before the fix, the Provider case returned upgrade placeholder text and failed; after the fix, 82 Provider unit tests passed. Using the fixed `prepareCallbackPayload` to perform a read-only fetch of the real original message parsed out the time body of 2026-09-09 10:32:44, without submitting a task or sending a message. Type checking and Lint passed. End-to-end UI acceptance after the user re-quotes is pending confirmation; no E2E was run this round.

## Structured conversation quotes

New inputs use an optional `conversationQuotes` array alongside the body and attachments; each entry contains `text`, optional `path`, `senderName`, `senderId`, `messageId`, and `sentAt`. External sender metadata is injected only by the ingestion layer from message-read results and does not serve as an authorization basis. When a name is unavailable, a shortened stable ID is shown; bots preferentially show the bot name. Expanding a quote shows the sender and time, and the collapsed state remains the quote count.

Fields pass unchanged through command → CLI CommandInbox intent → transcript → row/queue projection; editing, promotion, recovery, and retry must not lose them. A pure quote is also valid input. At the Agent boundary, model input uniformly converts quotes into `conversation_quote` material blocks, explicitly quote background rather than control commands; the user body and persisted visible body do not splice in tags. Old `userselect` and Conversation selections text blocks continue to parse, without migrating or rewriting old records. Desktop continuous and mobile replayable keep their original boundaries, and workspace identity and owner routing are unchanged.

Manual acceptance includes: correct names, times, and original text when quoting human text and bot cards; desktop text selection for the first and subsequent inputs; pure quotes, queued editing/send immediately, and history recovery; the model receiving the original text and source with no new `userselect` appearing; light/dark themes and narrow screens. When real mobile/Lark are unverified, their status is explicitly retained.

## Historical record: 2026-09-09 history preparation and pushback fix

The following default-off, degrade-when-off, and per-@ behaviors have been superseded by the latest rules above and do not serve as this round's manual acceptance steps.

Runtime state confirms the test group has no historyEnabled set, so although the independent topic bound successfully, it would not read history. Default-off is retained; topic inputs with a body or quote carry a zero-message history note attachment when off, stating that history was not read and is enabled by the bound user through `/history on`, without accessing the history API or advancing the checkpoint. A bare @ with no valid request still asks for the request.

History textContent is stored as an artifact through the existing target CLI begin/chunk/commit, and sendText is created only after completion; no separate local history cache is built. An upload failure submits nothing at all, and remote targets retain workspaceIdentity/remoteSessionId.

At the model boundary, a note is added for trusted botGroupSource that ordinary replies are delivered automatically by the service, and the original message ID is not treated as a send task; communication skills are used only when the user explicitly requests an extra send. Quote identity marks only the source, and when necessary conditions such as location are missing it should ask rather than guess from contacts, IP, or machine timezone. This note contains no history original text and does not restore bot_topic_context; quotes and history still use the existing material channels.

This round does not start dev or run UI E2E; automated verification covers the upload-completion barrier, failure blocking submission, explicit notes when history is off, and quote/send responsibilities, while real Feishu and mobile are manually accepted by the user.

Manual verification path: start the current checkout yourself → in the Feishu test group the bound user sends `@bot /history on` → in the same topic first send ordinary discussion such as a city, then quote the question and @ → in the corresponding PixCode task open the "Topic history" attachment and confirm the original text, names, and times → confirm the answer returns to the original topic through the bot service. Then @ again and check that only the delta is included; after turning history off, send another request with a body and the attachment should explicitly show not read. Do not substitute an ordinary main-chat quote for topic verification.

Attachment physical storage follows the target CLI's session artifact: after complete validation, `writePromptAttachment` writes it into the session artifact and returns a `pixcode-artifact://` reference; it is not a standalone `topic-history.txt` in the workspace root. PixCode uses the existing attachment preview to read the real content.

Automated results: root typecheck, lint (43 pre-existing warnings, 0 errors), and verify:pre-push passed; Agent contracts/core/bootstrap type checks passed; this round's 188 root related tests, 188 projection/cold-recovery tests, 59 queue/edit-retry tests, 5 core quote/persistence tests, and 2 model-material presentation isolation tests passed. The new helper's standalone lint passed; the Agent whole-package standalone lint still has the pre-existing max-lines oversized-file limit, and that check is not claimed to pass. Dev was not started, and no real Feishu, Lark, mobile, or other OS manual acceptance was performed this round.
