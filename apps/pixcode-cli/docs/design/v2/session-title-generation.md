# Session Title Generation

## background

PixCode currently truncates `session.title` directly from user input when persisting the session for the first time. This title is stable and cheap, but not readable enough for long prompts, contextual requirements, Chinese/English mixed input, and file attachment scenarios.

Core constraints:

- User titles and AI titles are separated. User manual titles always take precedence. AI titles are enhanced metadata and are generated at most once per session.
- Generate headers asynchronously after the first real user message in the root session and write back session metadata.
- Title generation is a low-risk sidecar capability. It cannot affect the main agent loop and cannot overwrite the user's explicit naming. It must enter the database and session event to facilitate the reuse of session list, resume and debug of the local TUI.

## Target

1. Automatically generate a more readable title after the first real user message is completed for a local TUI root interactive session only.
2. Title generation uses `ModelRole.Lite`. If `model.lite` is not configured, the current default/main model must be used, and errors cannot be reported or users can be forced to configure the second model.
3. Title generation disables the thinking/reasoning control field inherited from the autonomous session by default to avoid short sidecar requests following high/max thinking gears from slowing down or wasting output budget.
4. The AI-generated title can only overwrite the default/first input title, and cannot overwrite the generated AI title or user-defined title.
5. The header results are written to the `SessionStorePort` and persisted by the SQLite adapter.
6. Title updates emit observable session events, including traceId/sessionId/turnId/modelRef/source.
7. When the generation fails, times out, cannot be parsed, or the model attempts to return invalid content, the current title is retained and does not affect the main turn.

## non-target

- No new environment variables are added. Whether to enable, timeout, and model selection go to runtime config/session config.
- Do not automatically rename child session, subagent session, workflow child, and fork session.
- The title is not generated as a tool, nor is it allowed to call the tool.
- Does not directly access the model or database at the TUI layer; TUI is only responsible for enabling runtime config and consuming session projection/list/event.
- Do not enable title generation by default for PixCode app-server, headless `--prompt`, SDK/test host. They are only triggered when `runtimeConfig.titleGeneration` is explicitly passed in.
- Manual `/rename` commands are not implemented in version 1, but databases and ports must preserve non-overridable semantics for `custom` headers.

## Data Contract

`SessionInfo` adds optional header metadata:

```ts
type SessionTitleSource = "default" | "first_input" | "generated" | "custom";

interface SessionInfo {
  title: string;
  titleSource?: SessionTitleSource;
  titleMessageID?: MessageId;
  time: {
    titleUpdated?: number;
  };
}
```

SQLite `session` table added:

| Field | Type | Description |
| --- | --- | --- |
| `title_source` | text not null default `first_input` | Title source. |
| `title_message_id` | text null | The user message based on which the title is generated/set. |
| `time_title_updated` | integer null | The last update time of the title. |

`SessionStorePort.updateSession` supports header CAS:

```ts
interface UpdateSessionInput {
  title?: string;
  titleSource?: SessionTitleSource;
  titleMessageID?: MessageId | null;
  expectedTitleSources?: SessionTitleSource[];
}
```

When `expectedTitleSources` is not empty and the current `title_source` is not in the list, the adapter must no-op and return the current session. AI header writing uses `["default", "first_input"]` so that neither generated `generated` nor user-defined `custom` will be overwritten by late or duplicate AI results.

## Trigger rules

Title generation is initiated by the core runtime but must be explicitly enabled by the outer host. In the first version, only the CLI TUI entry passes `runtimeConfig.titleGeneration`; headless `--prompt`, PixCode app-server session, workflow child and external SDK host do not pass this configuration by default.

After enabling, you still need to meet:

1. Both `sessionStore` and `modelAdapter` exist.
2. `titleGeneration.enabled !== false`.
3. The current session is root interactive session: no `parentSessionId`, `taskType` defaults to `interactive`.
4. The current turn is the first real user turn in terms of counting after recovery.
5. The user prompt is not summary, compact, rewind, hook synthetic, slash command expansion or pure blank.
6. The persistent session title source is `default` or `first_input`.

The turn count of item 4 and the "tried" mark in the runtime memory will be rebuilt during cold recovery: if only summary and hidden reminders are left in the active history after compact (there are no real user messages in the retained segment), the count will return to 0, and the mark of the new runtime will also be the initial value. Therefore, "whether it has been generated" is only based on the persistence source in Article 6: read once before sending the request, skip `generated` / `custom` directly, and do not send the title model request; use CAS to avoid concurrency when writing back. The exception is the first time `/goal`: it borrows the same title request to generate the goal summary title. It will still be requested when the source is `generated` / `custom`, but the result will only write the goal summary and not the session title.

The first version starts an asynchronous sidecar request after the main turn completes; it does not enter the main `TurnResult.usage`, but does send its own model request/model complete/session title event.

## Bootstrap and entry boundaries

bootstrap does not enable global automatic activation. It only completes the title model reference and provider options if `runtimeConfig.titleGeneration` already exists.

CLI TUI entry is passed in when creating an app:

```ts
runtimeConfig: {
  titleGeneration: {},
}
```

headless `--prompt` and `--target` do not pass `titleGeneration`, so an additional background model request will not be sent, and the script output and exit timing will not be affected. The app-server session also does not pass `titleGeneration` to prevent the protocol client from receiving additional costs, events and model calls outside of a prompt. In the future, if the PixCode protocol client clearly needs a title, it can design the protocol capabilities and display semantics first, and then open it explicitly.

When testing or external hosts inject a custom `modelAdapter`, unless `runtimeConfig.titleGeneration` is explicitly passed in, the title request will not be automatically initiated to avoid damaging the host's custom model call orchestration.

## Model selection

When a portal explicitly enables title generation, bootstrap generates `titleGeneration.modelRef`.

Model selection order:

1. If `model.lite` is configured, use the provider/model of `model.lite`.
2. If there is no `model.lite`, use the current default /main provider/model.
3. In both cases, the `modelRef.role` in the event is `lite`, indicating that the request is for a lightweight sidecar.

provider options are aligned with the final provider/model; `model.lite` reuses the default/main provider options when not configured. Before sending the title request, special conversion of title will be done:

- Retain fields related to connection or non-thinking behavior in endpoint, apiFormat, metadata, and extra body.
- Read the original reasoning options first, and then remove the `effort`, `reasoningEffort`, and `reasoning_effort` inherited from the main request; disable the ability to infer the model based on empty options after deletion.
- Anthropic namespace if it has `thinking`, change to `thinking.type = "disabled"`, and remove effort.
- OpenAI namespace only writes `reasoningEffort = "none"` for GPT base models that explicitly support `none`; other models only remove inherited effort and do not forge disabled values ​​that are not supported by the provider.
- OpenAI-compatible namespace preferentially disables according to the existing form: `thinking.type = "disabled"` or `enable_thinking = false`. GLM-5.2 and GPT base models that explicitly support `none` are converted to canonical `reasoningEffort = "none"` if the original options are only effort.
- MiniMax M3 writes the official shutdown parameters according to the existing `apiFormat` even if there is no reasoning options: OpenAI Chat uses `openaiCompatible.thinking.type = "disabled"`, Anthropic uses `anthropic.thinking.type = "disabled"`, and Responses uses `openai.reasoningEffort = "none"`. This only affects the title sidecar and does not change the main request or model scale.
- Kimi K3, GPT Pro/Codex, MiniMax M2.x and other models without safe off contracts only remove inherited effort and do not forge `none` or other off fields. The remaining models without reasoning options are left as is.

In this way, the main conversation can still use the thinking intensity selected by the user; short requests such as title and goal summary title that share the title sidecar will not inherit the high/max thinking of the main link.

## Prompt and output cleaning

System prompt requirements:

- Generate a recognizable title of 3-7 words.
- When there is a `language` announcement in the history, use the language of the latest announcement: `Write the title in <Language>. Keep technical terms and code identifiers in their original form.`; when there is no announcement or the latest announcement is a clear announcement, follow the user's primary language (`Use the user's primary language.`). Session titles share this rule with goal summary titles. `<Language>` is decoded from the announcement text according to the template, and then used to reconstruct the text, which is used only if it is word-for-word equal to the original text (the attachment metadata only has the source name); no additional reading is done from the Host (see [Agent reply language](../../../../../docs/i18n/agent-reply-language.md)).
- Sentence case; preserve proper nouns, file names, and technical names.
- Does not output explanations, markdown, numbers, quotes, or multi-line text.

Cleaning logic:

1. Remove `<think>...</think>`. This is because the compatibility model does not comply with the output cleaning of disabled fields, and does not mean that inheritance thinking is allowed on the request side.
2. Parse JSON `{ "title": "..." }` first; the compatibility model returns the JSON wrapped in a complete Markdown fenced code block (language mark is `json`); if it fails, the first non-empty text line is taken.
3. Remove surrounding quotes and markdown tags.
4. Collapse whitespace and limit maximum length.
5. Empty results, too short noise, or only punctuation marks are considered failures.

## event

Added `session_title_updated`:

```ts
interface SessionTitleUpdatedPayload {
  messageID?: MessageId;
  modelRef?: ModelRef;
  previousTitle: string;
  source: SessionTitleSource;
  title: string;
}
```

Title generation should also send normal `model_request` / `model_complete`, `querySource: "session_title"` so that debug and cost analysis can see this sidecar request.

## Error handling

- Model request failure, timeout, cancellation, return of empty content or CAS failure will not affect the main turn.
- The runtime only writes structured warn/debug logs and does not send a visible assistant message to the user.
- CAS failure is not an error and is logged as `session_title_generation.skipped` with reason `title_source_changed`.

## test

Minimum coverage:

- SQLite migration defaults to `first_input` for old sessions.
- `createSession` writes to `title_source`, `updateSession` can update the generated title.
- generated header CAS cannot overwrite custom headers, nor can it overwrite existing generated headers.
- The conversation that has generated the title will be compacted and cold restored before sending the message. The title model request will no longer be sent, and the title will remain unchanged.
- When `model.lite` is not configured, header requests use main provider/model and role is `lite`.
- When configuring `model.lite`, header requests use lite provider/model.
- Title requests will be cleaned inherited thinking/reasoning provider options;The main request still retains the original provider options.
- When the title model fails, the main turn still succeeds, and the session title retains the first input fallback.
- After TUI is explicitly enabled, root interactive is triggered on the first turn, but child/fork/workflow/subagent is not triggered.
- headless prompt and PixCode app-server do not pass `titleGeneration` by default and will not trigger title model requests.
