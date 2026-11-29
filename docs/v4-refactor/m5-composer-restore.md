# M5: v4 Session Composer Revert (Input Area Capability Port)

## Objective

Revert the input area of v4 SessionPane from M3 to the full capability of the old UI: Lexical editor, mode selection, model selection, reflection depth, context usage, sending key status machine, `/` Candidate panel.

## Old and new boundaries (hard constraints: UI in old, new logic)

| Layer                                                                                                    | Source                                       | Annotations                                                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `LexicalChatInput`(packages/ui/src/LexicalChatInput.tsx)                                                 | From `b44d4a87a^` Restore as is              | Provider Read Alive `v4/activeTaskProvider`;`ChatComposerPasteEvent` (a) To receive this document; Reservations `enableMentionPanel` Switches; Slash command fixed read CLI workspace catalog |
| `ChatPromptEditor` / `ChatPromptActionMenu` / `usePromptEditorDragState`(packages/ui/src/prompt-editor/) | Restore as is                                | Pure props display shells; `onSubmit` Return value overpass (false = retention draft) is the only fit                                                                                         |
| `CatalogSlashCommandPlugin`(packages/ui/src/prompt-editor/)                                              | Initial migration component has been deleted | Host static command directory channel retired and currently only readable CLI Workspace slash catalog. `SlashCommandPlugin`                                                                   |
| `V4ComposerToolbar`(packages/ui/src/v4/composer/)                                                        | New                                          | Re-enact ModelConfigSelect / ChatModeSwitchControl / ThoughtLevelCycleControl / ChatContextUsage; Current value v4 `snapshot.config` / `snapshot.usage`; Write Path v4 Command                |
| `ConversationComposer`(packages/ui/src/v4/)                                                              | New rewrite                                  | Send the state machine +hold choice + Stop + dock layout                                                                                                                                      |

## Data interface

- Models/deep thinking `switchModelConfig`. Thrust Only Semantic Events `onSelectModel(providerId, modelId)` / `onSelectThought(thought)`(value) `decodeCustomModelValue` Decoding), ** command parameters are from SsessionPane snapshotRef(latest projection) Completion** - config prop of memo subcomponents will be one step behind in continuous operation; CAS /Stave it to me `ack.revisionAtDecision` There is a re-test (continuous "slict model to think deep" competition).
- Mode Selection Add additive command `switchCollaborationMode`\*\*(mode ∈ build/edit/plan/yolo, CAS):
  - CLI handler(`commands/handlers/model-config.ts`):`app.getMode()` Quick! `app.setMode(mode)` → `runtime.emitModeChanged`(New core method, supplementary) `SessionModeChanged(source=command)`; `app.setMode` It's not an incident in itself.
  - Projection: `onSessionModeChanged` → `config.mode`(additive fields, with default) `"build"` Don't break the old frame. Plan Tool Path enterPlanMode/exitPlanMode The session ModeChanged was also consumed, UI followed.
- context usage → `snapshot.usage.contextWindow`(Assisted Fields, Projection on Modeline), UI reuse ChatContextUsage `{used: usedTokens, size: maxTokens}`).
- Model directory (optional option) is configured: temporary survival service reading (`useModelProviders` + `useToolbarConfigOptions(workspacePath, null)`),** dying = configuration V4 **.
- Send key state (old ChatViewComposer): Running+empty Draft Stop(v4) `stop` Command, move from header into company; held(inputRouting.mode(a) = choice) Clear/retain two buttons (M4 testid contract unchanged); pending → spinner; Can not get message:%s%s

## e2e Contracts

- `TID_V4_COMPOSER_INPUT` Turned into Lexical contensible: `setInputValueByTestIdDom` Increase `__pixcodeLexicalInputE2E` Bridge branch (driving real edito state; Lexical update microtasks only came together, written in a round of interviews confirmed), spec asserted that the semantics remained unchanged.
- Radix Control Driver: Controlled Dropdown Menu triggers real hits with WebDriver (element.click() Does not contain papertown); Radix SelectItem's recognition composite pinter gesture will be ignored, and the "item focus + Enter" keyboard path will be taken unattended. `selectRadixOption` helper) + Menu closes the check.
- Observability: Production of renderer logs closed, v4 command back digest written `window.__pixcodeV4CommandAcksE2E` Area Ring Buffer (Buffer)`v4/commandAckObservability.ts`), spec automatically attach failed messages.
- M4 Debug Form (v4-model-provider-input 4 testid)`switchV4Model` Helper Fit to Driver `TID_CHAT_MODEL_SELECT_*` / `TID_CHAT_THOUGHT_LEVEL_SELECT_*`(Real Selector)
- Add `TID_CHAT_MODE_SELECT_TRIGGER/ITEM`(Model selection e2e anchor); `TID_V4_MODEL_CONFIG` Omnibus Extension data-mode / data-usage-used / data-usage-max.
- New spec: `conversation-session-v4-composer-toolbar.test.ts`(slash panel appearance/filter/checking, model selection cut secondary, mode change projection, usage projection non-zero).

## Do not do this period (entry retention, props switch close)

mention/@/ # Panel, attachment selection/ drag/ paste attachment, prompt history protracted -- v4 data surface ready and open (`showMentionButton` / `attachmentAction` / `enableExternalFileDrop` / `enableMentionPanel` / `onPaste`). \_Other Organiser `config.mode` Attitude fixed `"build"`, Enduring Boild is based on the first SessionModeChanged TODO M6: Draft period free of revisitation feed channel).
