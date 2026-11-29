# Model request compatible with Provider Access product protocol

> State:current design valid; Compatibility Config has been deleted
>
> Recent update: 2026-10-07 (Official version security validation details are moved, this article is changed to neutral generalization)

This article outlines the model history of playback, API request coding differences and the attribution of Provider Access/Product protocols. Model Config no longer provides a general compatibility container; protocol differences must be included in existing real-world contracts or not in configuration.

## 1. General principles of the law

After the model response enters PixCode, the default is to follow the principle of lossless playback:

```text
Provider The Truth of Returning content / reasoning / metadata
                        |
                        v
              Canonical Message save
                        |
                        v
              The history of the message and the persistence
                        |
                        v
              Adapter request sequencing
                        |
                        v
          The same model is re-written as before.
```

The semantics and values of the fingerprint are constant, and do not require the same JSON wire for each middle layer. The non-standard field of the provider can be projected without loss at the input/output boundary if it is discarded by the standard type of the AI SDK; the project can only transport the actual data returned, and cannot be used to guess, replenish or fix missing values.

The new Adapter protocol project must meet the following conditions:

1. The standard code for the current AI SDK or target adapter cannot express the actual protocol of the service;
2. The behavior can be demonstrated by a current official contract, a PixCode product service contract or a replicable real request;
3. The adapter is not required to be identified by a specific ID hardcode;
4. The failure behavior is clear, and the compatible projection cannot be silently lost.
5. It is not an Access, security validation, queue or authentication state machine in another domain.

The General Compatibility field or Personal Model Rule should not be reconstructed for protocol specifications.

## 2. Field attribution decision

| existing field/behavior                                    | The ultimate belonging                         | The ruling                                                                                                                                                                                       |
| ---------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| OpenAI-compatible reasoning Reverse                        | No additional configuration                    | Keeping true reasoning, encoded by the current OpenAI-compatible SDK `reasoning_content`                                                                                                         |
| Anthropic-compatible Thinkingless tool-call                | Canonical replay                               | The synthetic thinking is not a tool-call; it's only a service that re-locates the real content.                                                                                                 |
| Anthropic thinking signature                               | Canonical reasoning metadata + Adapter project | save real signature/redacted data and not play it back; no real signature can be made                                                                                                            |
| PixCode text/tool block signature Candidate patch          | Not adopted                                    | The current HEAD/staging is not present, and the external candidate is not included in the reconstruction; the service wire can be independently tested, but test is not automatically inserted. |
| `omitMaxOutputTokens`                                      | delete                                         | The old GitHub Copilot specification does not reserve access to current unofficial support.                                                                                                      |
| `maxOutputTokensRequestField`                              | delete                                         | Current does not support Snowflake Cortex, nor does it retain field, rule or request body transcripts for it.                                                                                    |
| The official version of the security validation field      | `account/start-plan`                           | From Model Config remove; dynamicmaterials are still available through the official version product link                                                                                         |
| `failureProtocol`                                          | `account/off-peak`                             | String marker, interprocess error and UI state machine behaviour remain unchanged                                                                                                                |
| Access to the official version request security validation | Provider requestprotocol                       | Access is governed by the public domain name and the official domain name, and the specific rule is maintained only in the official version.                                                     |
| `requiresMfjsToolSchema`                                   | Model Config                                   | Keep model/API request encoding facts; enable, fail when only explicitly matched Model Config; settings page placed at the end                                                                   |

## 3. Reasoning history played

### 3.1 OpenAI-compatible

PixCode must save the true return of the reasoning block on the server side and return the same canonical history to the Adapter. Current `@ai-sdk/openai-compatible` has been able to encode the assistant reasoning content as `reasoning_content`, so there is no longer any need to retrieve, delete reasoning part or make `reasoning_content: ""` for empty tool-call. `withOpenAiCompatibleReasoningContent()`

The target links are:

```text
The truth reasoning_content
        |
        v
AI SDK reasoning part + provider metadata
        |
        v
PixCode canonical reasoning block
        |
        v
AI SDK assistant reasoning part
        |
        v
OpenAI-compatible SDK Codeing reasoning_content
```

If the future version of the SDK is regression, it should be fixed by testdiscovery and the SDK boundary by request object, and cannot restore the second fact source judged by model name.

### 3.2 Anthropic standard behavior is the most commonly used method of behavior.

The real thinking blocks, empty thinking, signature and redacted thinking of Anthropic must be saved and played back as they were in the tool-use cycle. The following two types of vacuum pumps must be distinguished:

```text
Return of the Service empty thinking + real signature
└─ The real answer is that you have to save and play it back.

The service ends are not back at all thinking
└─ default cannot be made in space empty thinking / empty signature
```

Some Anthropic-compatible streams place the real thinking signature on `content_block_start`, while the AI SDK only reads `signature_delta`. `anthropic-stream-compat` can project the actual value that has been received as a standard event that the SDK can recognize; this is a lossless transport, not a signature generation.

### 3.3 Is not synthetic thinking

Any Anthropic-compatible Provider performs canonical replay in a single instance: the service end returns the original thinking/signature save and playback; the service end does not replace the block or signature when it returns. The behavior does not accept Model ID, Provider ID or configuration switching distribution.

2026-09-10 added: history signature compatible judgement separated from the above block coding rule. The old Coding Plan ID and the same service Individual/Team ID can be re-compatible with a pure function that is accurately listed by the Adapter; the model ID must still be consistent. PixCode, account provider, and other providers keep accurate ID judgments, no newconfiguration or persistencefield, no rewriting history identity, and no use of the function for type and authentication. The full border with veriy see [Reasoning History Replay](../../../../../apps/pixcode-cli/docs/design/v2/model/anthropic-reasoning-history-replay.md#anthropic-reasoning-history-replay).

### 3.4 PixCode text/tool block signature: Candidate implementation not adopted

Current HEAD and `origin/staging` have no text/tool block signature replay; the relevant implementation only exists in the unsuccessful candidate branch. The project is not implemented by the candidate, and the project is not implemented by the candidate. A separate wire test can be performed on a real PixCode service to confirm the existence of non-standard signature; however, the test results only provide new evidence, preventing the candidate branch from automatically entering the design.

If the future is re-thinked based on real evidence, the principle will still be that what the receiver gets is what the receiver gets:

```text
It's not really standard. block.signature
        |
        v
Adapter Captured and stored in correspondence block metadata
        |
        v
Persistence is not lost
        |
        v
SDK serializer The border is rewritten block
```

The standard Anthropic SDK current only allows thinking blocks to carry a signature, so that in the future, the wire will only redesign the SDK boundary when it does, without creating missing signatures or making up for empty thinking.

## 4. Output Token limitcompatible

### 4.1 Delete GitHub Copilot omit special features

`omitMaxOutputTokens=true` current is used for the old GitHub Copilot + GPT matching. GitHub Copilot is not the official Built-in Provider supported by this round, and this historyrule is not supported by current product contracts, so deletefield, Built-in Rule, Runner branch and related build tests. The new interface will be redesigned to the current interface when Copilot is officially accessed in the future, and the old rule cannot be restored as default.

### 4.2 Snowflake Cortex is not currently supported

`maxOutputTokensRequestField="max_completion_tokens"` current is only available for Snowflake Cortex, which renamed the SDK to `max_tokens`. This round of rulings does not support Snowflake, so delete the field, Built-in Rule, request body overwriting and exclusive test, without keeping compatibleread. In the future, if Snowflake is officially supported, the old rule cannot be restored as a default if it is redesigned according to the interface at the time.

## 5. Provider Access product protocol

### 5.1 Official version access security validation

Start Plan requires additional access security validation in the official version. It is a product protocol, not a model's static capability or API coding preference. `access.type=account + mode=start-plan` is the only statically distributed fact; dynamic materials are generated and injected by request-period links, not persistence into Model Config. The specific implementation is maintained only in the official version.

### 5.2 Official version request security validation

Individual/Team Coding Plan, explicit manual plan Access and official domain name requests are subject to additional request security validation in the official version, with specific access rules and implementation maintained only in the official version. Open source design only limits the following:

- The two types of manual Access are retained as they were when covering, sequencing, editing Key and binding Model; cannot be reduced to normal `api-key` when saving;
- Access to the configurations snapshot that is currently binding to the Model, not read the Registry in real time, not modify the Access,Template or Model Selection saved, or add migration;
- Not included in Model Config, not accessed by model ID, template ID or Key content speculation;
- Connectiontest, common request, subtask, local and remote execution continuous walk shared Adapter; does not change the ownership of desktop continuous, mobile replayable or host/worker state;
- Access Key uses `apiKeyManagementUrl` to display metadata, single entry point for individual/team shared templates, no new identity exclusive link field, and no authentication inferred by the link. 116

### 5.3 Off-Peak to execute protocols for Access

Off-Peak's queue, Ticket and default retry are the execution protocol for the access product service, not model fact. `access.type=account + mode=off-peak` is the only statically distributed fact.

Current Adapter throws a string error containing `off-peak-ticket-expired`, and the Desktop/Renderer identifies it by string or rule. The state-run system keeps the wheel equal, and does not convert the configuration to a structural error because it belongs to migration.

The wheel is kept:

- Delete Model Config `failureProtocol` and enable the same behavior by the complete Provider Access `mode="off-peak"`;
- The existing ticket marker string;
- existing cross-process transmission and UI recognition;
- Off-Peak queue, Ticket, restore and schedule semantics.

It is not necessary to turn the wheel into a structural error, nor to put a single pump field in order to disguise pumps as a product state machine migration. It was designed as a clear technical debt reserve and a future independent design.

### 5.4 Coding Plan request source attribution Header

All model requests are sent to the per-request layer of the Adapter by `x-pixcode-session-type`, with the value ranges being `main`, `subagent`, `side_chat`, `other`. It represents the host session type; the title, memory and the internal request of the tool inherit the host, and the call uses the `x-pixcode-query-source` independently expressed. The workspace independent request for connectiontest is assigned to `other`.

The header is a request-level source attribution, not a Provider/Model static capability, nor authenticationmaterials:

- Not entering Provider Config, Model Config, Registry or Active Model;
- The user can choose to use the service provider's ID, model ID, endpoint or access mode to make inferences.
- generated from the context of the call and covers the static header of the same name in the Provider static header;
- The same structural logic is used by stream, non-stream and adapter retry, and retry does not change the source classification.

For the full classification table and compatiblerule see [`Agent Model request attribution Header`](../../../../superpowers/specs/2026-06-09-agent-model-request-session-header-design.md).

## 6. Settings boundaries

The first edition of the Model edit page does not show:

- The `family` and `mode` of the WISP Provider Access;
- The `openai-reasoning-content`, `omitMaxOutputTokens`, `maxOutputTokensRequestField` and Model Config `failureProtocol` have been deleted.

`requiresMfjsToolSchema` is still a Model Config that is allowed to edit, but is placed at the end of the high-end area. Conversion is performed only if the field is explicitly true; conversion failure must be reported and another Tool Schema cannot be silently sent.

## 7. Implementation and Verify thresholds

1. The final HTTP request body test demonstrated that the current OpenAI-compatible SDK can natively play back non-empty reasoning and then delete PixCode helper.
2. delete GitHub Copilot omit field and rule, without keeping compatibleread;
3. The official version security validation is `account.mode` with explicit Access allocation, and keeps dynamic materials and running state from entering Config;
4. Off-Peak enable is `mode=off-peak`, and the string marker remains the same as the existing running state machine.
5. DeepSeek performs canonical replay uniquely, without retaining synthetic empty-thinking or Compatibility Config;
6. PixCode text/tool signature candidate implementation is not adopted; real wire test as a standalone proof task;
7. delete Snowflake field and exclusive request rewriting, current does not support Snowflake;
8. The adapter does not restore the general compatibility config, registry query or ID hardcode.

## 8. Current evidence record

This section saves only the verifiable entry points that this round of judgments relies on, and does not establish a commit-by-leaf heavy history audit.

- The following is a list of the most popular and most popular websites in the world. Clearly require full tool-use re-routing, real-world thinking blocks and signatures, and allowing real empty thinking to carry an effective signature; < https://platform.claude.com/docs/en/build-with-claude/thinking >
- DeepSeek's official Thinking Mode: < https://api-docs.deepseek.com/guides/thinking_mode > OpenAI format tool requests the relay service end to real `reasoning_content`;
- DeepSeek's official Anthropic API: < https://api-docs.deepseek.com/guides/anthropic_api >. Current only declarations support formats such as `thinking`, `tool_use`, `tool_result`, and no synthetic empty thinking or signature requirements;
- `convert-to-openai-compatible-chat-messages.ts` will encode the assistant reasoning parts of the current `@ai-sdk/openai-compatible@2.0.60` as `reasoning_content`; the SDK changelog will start with 2.0. 20 will explicitly contain reasoning content for multi-round tool calls;
- `apps/pixcode-cli/packages/adapters/src/model/anthropic-reasoning-metadata.ts` is a current synthetic empty thinking implementation; `apps/pixcode-cli/docs/design/v2/model/anthropic-reasoning-history-replay.md` savehistory claims to be an internal design, but not an external service evidence;
- `syntheticReason` in current DeepSeek Replay fixtures clearly indicates that the relevant wire shape is constructing data and cannot independently prove service end constraints;
- Text/tool block signature Candidate submit `70546bde31` is only located in `origin/anthropic-block-signature-replay-staging-latest`, not the ancestor of the current HEAD or `origin/staging`;
- The off-peak current marker is constant to `off-peak-ticket-expired`, and the adapter and UI still transmit and recognize through the error string, which is retained as it is.
