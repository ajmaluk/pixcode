# New Task Draft page recommended hints

## Background

The new page of the New desk page adds the "Recommendable Tip" entry right below Chat Composer. Original horizontal button group by `clientScenesService` It's... `draft-suggestion` Scene's out; The active job recommendation list uses a local functionally maintained recommendation pool.

## Active mission recommendations

- The active job recommendations for the current period are shown only in the office model. The office mode provides the default tick option in step 3 of the onboarding; Programming mode does not show this option, nor does it show a list of voluntary offers, keeping the original Client Scenes small scene entrance. Sets the page to keep the Active Job Advertising switch to indicate that it is " supported only in office mode" and that it is not operational in programming mode. Programing mode does not show the active list even if it is actively recommended for startup in the old settings.
- (a) Maintain the plugin entry above the draft office mode input box: abbreviations display the three plugin icons in the first three of the current list and expand to list these and other plugins; Click on the entry to navigate to the existing plugin market and not inject plug-in fake data into the recommended function.
- Shows the file short, not including. `[placeholder]`; The text entered after clicking is complete, enforceable and available `[target audience]` The placeholder supplements non-essential information. The recommended tasks shall not be subject to the conditions of commencement "if the current warehouse is a certain type of project".
- Three sets each for each meeting board. (a) Avoid repeating icons and plugins on the same screen when extracting, and avoid as much as possible other icons already displayed on the partition; Three are still visible when there are insufficient candidates. The "replacement" only redistributes the current panel, while the batches and plugs already displayed in other panels confirm anchor points remain unchanged. Rotation shall be available within a limited number of rotations for each recommendation in the pool. Closes the recommendation to reuse existing settings and onboarding record.
- Recommends that the icons use 24px without a frame floor and inner margins; GitHub white base material has been scaled up to 18 px to avoid the white squares coming close to the edge of the bottom plate.
- Fill in the body '[@Plugin](plugin://stable-id)`Structified reference in the Composer by its original location; Multiple plugins can appear simultaneously. Click to replace the draft only, not automatically.

## Product syntax

- Click not to quote Plugin ** Prefilled ** to Composer, not automatically sent.
- Click Reference Plugin , waits for the first credible resolution of the target Host. The first local check can still be directly quoted without showing additional feedback. `ready` , and then write the structure once and for all Plugin Reference to prompt; Keeps the location where the plugin is quoted, does not repeat the prefix, and resolves the text to mention nodes individually when it contains multiple plugins. The only currently recommended item in the first inspection found that it could not be directly quoted Plugin Action Popover enters loating immediately. When other results or parse failed, write to pure prompt at once, avoiding the appearance of the main text and later jump into two-stage chip updates.
- The pre-filling session** replaces the current draft** without addition or consolidation; Users can continue to edit and send manually.
- It's not a good idea. `on_finish` Split, trim and weight, and then by visible. `switch` White list mapping behavior. The current navigational behavior supports the following, and terminates the current Composer prefill after the hit:
  - `NAVIGATE:AUTOMATIONS`: Reuse workspace main navigator to open Automations.
  - `NAVIGATE:AUTOMATIONS:OFFPEAK`\_Other Organiser Tasks/tasks data are ready when to be determined, only `Idle-time` Tick this tab automatically when it actually exists, otherwise the Automations default tab is maintained. If the same item simultaneously states two categories of Automations action to be more specific `NAVIGATE:AUTOMATIONS:OFFPEAK` Whichever and only once. Unknown or empty action does not change the normal prompt prefilling syntax.
- Cell phone. `/remote` Do not load Automations; When the page does not have Automations navigation capability, the recommendation for any Automations Navigation Action must be filtered, and no invalid entry or bypassing the existing side boundary should be displayed.
- The recommendation can state a fixed Plugin stable ID. Just... Plugin First writing before prompt adds canonical '[@Plugin](plugin://stable-id)`Leave and create structured Plugin chip.
- Plugin Recording of the click during the first credible resolution renderer-local Composer revision; If the user enters, inserts externally or restores the draft to change the view, this operation silently gives up late writing and subsequent Popover, and does not allow the late recommendation to overwrite the current draft.
- `missing` We have to just refresh it. `pixcode-plugins-official`, re-dialysis after re-engineering; No, no, no, no, no. `unavailable`/`conflict`, it is prohibited to install old snapshots with a single key and keep pure prompt.
- `pixcode-plugins-official` Refresh up to 10000 ms; Actively suspend refreshing and pressing after timeout `marketplace_refresh_failed` Fail closed, continuing to read old snapshot candidates is prohibited and only pure prompt is retained.
- One-click installation only allowed `pixcode-plugins-official`, fixed `scope: "user"`, install to current authority Agent Current user for Host; Remote workspace writes remote Host.
- First local check found target. Plugin When the official Marketplace was not in existence, it was about to be refreshed. Agent We have to press first. `operationId` Send `refreshing` Progress; UI Immediately after receipt, let the current recommendation Plugin Action Popover to load. First credible resolution direct return `disabled` , UI lets the same Popover enter the room before writing pure prompt. `ready`,`conflict`,`unavailable` The reconciliation failed to create a second Popover only for the first check.
- Each recommended operation has at most one at any given time Plugin action Popover. Only one update, installation/open confirmation, installation/opening progress, and success/failure `PopoverContent` It's... phase/message/action; Toggle the recommendation to clear the same example of an old operation before the new operation reuses the only mount point and prohibits parallel mounts, nesting or supersing of the second Popover.
- `missing` / `disabled` Credible results continue to give pure prompt to Composer; Only when the Composer has consumed the insertion request, the input area and the recommended item completes the current layout of the round will the same loating Popover be converted to a confirmation in situ. Popover has the current recommended entry button as the anchor, right below the button `9px` Open, do not grab the Composer focus, do not block any other interaction of the page, desktops and mobile phones must be restricted to the current view. Confirm state width as `240px`(a) Highly localized content is naturally open; Do not set an automatic closing time limit. Close Popover, cancel the operation and keep only pure prompt when users click on the Popover outer area with their primary pointer; Focus migration, Popover internal clicks, pre-loading, installation/opening progress and result patterns should not trigger this confirmation closure.
- First credible resolution returned `ready` , which is replaced by a one-time chip + prompt; No workspace level currently available Plugin No more calls. `plugins/referenceCatalog`, and may not invalidate the draft Runtime or call again for a credible resolution. Only after installation or commissioning has been successful will the draft of the delay expire, Runtime, and will be re-defended by target Host.
- A credible resolution can carry the official Marketplace listening display-only `icon`; This field does not participate in identification, installation of judgement or permission, and returns with the same resolution. UI writes it Plugin mention; Use existing defaults when missing or invalid Plugin icon, not just for the icon to restore the catalog RPC.
- The same PopoverContent collects a resident progress from the confirmation state after the user has confirmed the installation or enabled; Only the target, Host, is deciphered again as `ready`, Composer has consumed and cleaned the corresponding prefix. requestId , and then you will be able to show success. The vertical scroll structure of the label is repeated when the progress content is switched to the successful content: `AnimatePresence initial={false} mode="popLayout"` Keep mount point, old progress from `y: 0` Align `-0.75em` Fade out, 16px Check and successful file from `y: 0.75em + opacity: 0` Enter to `y: 0 + opacity: 1`, duration `200ms`♪ Easing `[0.4, 0, 0.2, 1]`; reduced-motion Direct static replacement below. The recognition, failure and re-test phases do not trigger the rolling. Installation/enablement failed to condense by Popover failure and keep pure prompt.
- (b) A maximum of 100,000 ms for the remote operation to be installed at the end of the first key; Timeout to determine installation failure, cancel old operation, block late results, keep only pure prompt and allow the same Popover to restore installation confirmation for retry while pressing UI logger `warn` Failed with Warning toast record. This timeout will only work at the installation stage and will not limit the end of the subsequent Composer.
- Every credible request for resolution must carry the only one `operationId`, and carry the target attachment `clientMode` and `deliveryKind`: Desktop is as `desktop-continuous` The cell phone is remote. `web-remote-replayable`; They only declare that they have a chain boundary and do not create a new stream or restore a state.
- Interrupting the old operation when clicking on another recommendation in the course of installation or enable; The late results of the old operation cannot be written in drafts, Popover or Chip, and other recommended items may be temporarily disabled when they have not been completed.
- Plugin Use the current locale when it does not exist or is not enabled Plugin Label demonstrates recoverable status and retains pure prompt; Conflict, workspace RPC Decline to pure prompt without displaying false Plugin chip. Initial clicks do not automatically install or enable, only when the user explicitly clicks on the installation/enabled action in Flow.
- Plugin References are only Capability hint, not automatically sent, and do not change tool privileges and approvals; Not this time. API Key, Outlook or user plugin configuration.
- Drafts continued by renderer-local Composer draft held; Sending still exists `desktop-continuous` Or a cell phone. `web-remote-replayable` Link, do not add relay/main/Host Business status.

```text
Click on recommended item
  -> clientScenesService.list()
  -> Find options.prompts.items of scene == "draft-suggestion"
  -> Parse item.labels / item.contents into label / prompt according to the current locale
  -> item.on_finish press "," to split, trim, and remove duplicates
     -> Hit NAVIGATE:AUTOMATIONS
        -> Invalidate earlier asynchronous Plugin queries
        -> Reuse onOpenAutomationsMain
        -> Write workspace navigation history and open Automations
        -> End without rewriting Composer
     -> Hit NAVIGATE:AUTOMATIONS:OFFPEAK
        -> Invalidate earlier asynchronous Plugin queries
        -> Write automationTab=idle to renderer-local workspace navigation history
        -> Open Automations and wait for scheduled / idle tab data to be ready
        -> visibleTabs contains idle ------> switch to Idle-time and consume intent
        -> visibleTabs does not contain idle ---> keep the default tab and consume intent
        -> End without rewriting Composer
     -> no supported action
        -> Continue prompt to prefill link
  -> Check optional Plugin based on option key + item id of item.defaults
  -> Read prompt / optional pluginStableId
  -> No Plugin ----------------------------------> Immediately write a pure prompt in one go
  -> There is Plugin -> Record Composer revision -> Subscribe to operationId progress -> Agent trusted resolution
                  -> revision changes during parsing ---> silently give up without overwriting the current draft
                  -> enabled and conflict-free --------> One-time write to Plugin chip (with optional display-only icon)
                                                 + canonical text + prompt
                                                 -> Do not read workspace catalog
                                                 -> No invalidation of Runtime, no secondary analysis
                  -> disabled ----------------> Only Popover enters loading -> Writes pure prompt once
                                                 + After Composer consumption, the same Popover switches to "Open {Plugin label} plug-in" + "Confirm"
                  -> Does not exist locally -> Issue refreshing(operationId) -> The only Popover enters loading
                  -> missing -> refresh pixcode-plugins-official (10000ms timeout)
                               -> timeout --------> marketplace_refresh_failed; abort refresh and reject old snapshots
                               -> Failure --------> unavailable, disable old snapshot installation; one-time write-only prompt
                               -> Successful and candidate is credible -> Write pure prompt once
                                                    + After consumption by Composer, the same Popover is switched to "Install {Plugin label} plug-in" + "Confirm"
                                                    -> Click outside Popover: Silently cancel, leaving only pure prompt
                                                    -> Click: User-scope installation
                                                       -> Reach 10000ms -> Cancel and determine failure, leaving only pure prompt
                  -> conflict/unavailable ----> Write pure prompt once
  -> Installing/activating Popover is resident at the original anchor point
  -> Expiration delay draft Runtime after installation/enabling is completed, and re-trusted resolution by the target Host
  -> Then move the Plugin chip to the latest draft
  -> After Composer is updated, the same Popover converges to the successful state
  -> If the installation fails, restore the confirmation state and allow retry; if the enable fails, the failure result will be displayed.
  -> Replace Composer + Persistent Draft + Focus
  -> User sends manually
```

```text
operation A active
        |
Click to recommend B
        v
Close A's existing Plugin action Popover (if any) -> abort A -> plugins/cancelOperation(A) -> clean up A results
        -> B becomes active immediately; all late results of A are discarded
        -> Do not show cancellation or interruption feedback
```

## Component

`packages/ui/src/v4/ConversationDraftSuggestedPrompts.tsx`

```tsx
<ConversationDraftSuggestedPrompts className="mt-6" onSelect={(item) => …} />
```

| Prop                  | Annotations                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------- |
| `className`           | Additional class name for outer packagings                                                            |
| `items`               | From `clientScenesService` (a) A list of recommended items following the mapping; Default empty array |
| `onSelect`            | Click back to configure the full recommended item                                                     |
| `disabled`            | Disable recommendation during old operation                                                           |
| `pluginActionPopover` | Current installation/opening of Popover anchors, stages, scripts and confirmation actions             |

- Mount point: `packages/ui/src/v4/SessionPane.tsx` It's... `conversationBottomDock` Medium `{composerNode}` After that, only draft state (`isDraft` Rendering. Draft Page By `welcome -> composer -> suggested slot` The organization of the sequence; Container uses the fixed in the normal document stream `h-8` slot, do not use absolute positioning. The slot is kept empty during the list step load, and the data returns to the same slot with the button to avoid loading the altitude changes before and after.
- Layout: button group to keep line from Common `24px` Spacing, internal use hug-content single-line horizontally arranged, button spacing `gap-4`. Desktops are centered below Composer; A narrow screen keeps a single line and allows horizontal scrolling, without folding into a vertical list, and without crushing Composer. Button group does not add additional card background per se, Composer and empty slots participate in the calculation as a whole of the same middle layout.
- Every reuse shared `Button` It's... `outline` Interact, row high `h-8`, with 8px `rounded-lg`,`px-3`; Keep Left `size-4` Icon Slot (internal) `size-4` lucide icon) with right priority for current local `label`(from Client Scenes) `labels`). Use after clicking `prompt`(from `contents`) Prefill Composer.
- Waterfall entry effect on the first rendering of the Client Scenes list: press the button DOM Order from Left to Right `65ms` Interspacing, and each button expands from the top and from the top `12px` Fall back. Animation does not change the height of the button group layout. System's on. `prefers-reduced-motion: reduce` When the animation is completely closed.
- Buttons for common use with visible text and icons `text-foreground`; Default content transparency is `opacity-70`, over by `transition-opacity` Transition `opacity-100`. Visible Text Continues with `text-ui-base` Shows and always maintains single-line omissions. The narrow screen does not change lines, and when the width of the button group is exceeded, it is carried by a horizontal scrolling of the group, which does not allow the page itself to spill horizontally.
- `plugin` Configure only the capability resolution after the click. Plugin Label and canonical references are not shown in the recommended list.
- Icon to use the prompt item `img` Name as Lucide canonical kebab-case, for example `file-text`, by name dynamic load SVG. Icon does not set separate colours, use `currentColor` Inheritor of icon slots `text-foreground`; `img` Revert neutral when empty, name not in current Lucide version or module loaded `SquareCode`. Do not read locale related `imgs.cn` / `imgs.en`.
- Service i18n field used `cn` / `en`;`zh-CN` Read `cn`,`en-US` Read `en`, the field is empty and retreats from another language.

## Client Scenes Map

Consumption only `ClientSceneConfig.scene === "draft-suggestion"` It's... `options.prompts.items`; Old. `ai-writing` No longer participating in the recommended list as fallback, other scene and option:

| `DraftSuggestedPromptItem` | Source                                                                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                       | It's not a good idea. `id`                                                                                                                                      |
| `label`                    | It's not a good idea. `labels`(`cn` / `en`)                                                                                                                     |
| `prompt`                   | It's not a good idea. `contents`(`cn` / `en`)                                                                                                                   |
| `iconName`                 | It's not a good idea. `img` Name of Lucide canonical; Unequivocally not read `imgs`                                                                             |
| `actions`                  | It's not a good idea. `on_finish`; Save only UI explicitly supported action after split by commas                                                               |
| `plugin.stableId`          | From all over the place. `defaults`; Key Positioning `scene.options[key]` id of the value locates the item of the option, read the match of the item `contents` |
| `plugin.label`             | The same one that matches item `labels`(`cn` / `en`)                                                                                                            |

`defaults` Missing, option key does not exist, ortem id does not exist or Plugin statable ID is empty, the recommendation is nil Plugin Deal. Current `DraftSuggestedPromptItem` Just one. Plugin, therefore the first in the order of service-level declarations is taken when there are multiple valid defaults references.

Client Scenes by sharing `useClientScenesResource()` Access: scheduled / under the same Service order off-peak Templates are only sent once when mounted. Show empty lists during cold cache loading; Maps and displays old directories immediately when caches are available, rechecking backstages cannot empty the list. Interface failed for the first time, responding `code !== 0`Lack of `draft-suggestion` scene or missing `options.prompts` displays empty lists of times without retreating to local static recommendations; Failed to verify with cache last-known-good Recommendation. Failed to use UI logger `warn` It doesn't affect Composer. Locale Switches only i18n fields in the remagnation cache, and does not trigger requests. Cache to remove the heavy window for 10 minutes; Page actual experience has to be recreated by mandatory rechecking in a heavy window around the past, the same Service/cache Multiple recommended items or templates cannot be repeated by the consumer.

## State Clip and Overwrite

| Case  | Status                                                              | Expectations                                                                                                                                                                                                                                                                                                                         | Overwrite    |
| ----- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------ |
| DSP01 | `draft-suggestion` No problems                                      | Map service i18n, replaced by pure prompt, not automatically sent                                                                                                                                                                                                                                                                    | focused unit |
| DSP02 | Difaults Plugin, the first analysis is ready                        | Do not write before resolution; One-time replacement after return with Chip + prompt, undefended Runtme, non-recommended, non-read workspace datalog; Optional icon with structured chip writing                                                                                                                                     | focused unit |
| DSP03 | Plugin missing                                                      | The first local check is missing and sent first `refreshing`, the only Popover into loating; Only the official market was refreshed, 10,000 ms were suspended over time and failed; Once completed, write pure prompt; Composer after consumption same Popover in situ to untimed confirmation, click Popover External Silent Cancel | focused unit |
| DSP04 | Plugin failed / failed / datalog request                            | Disabled first to get the only Popover into loating, write pure prompt, consumer consumption and switch to confirmation; conflict/Failure does not add a second Popover; Request to carry clientMode/deliveryKind                                                                                                                    | unit         |
| DSP05 | Click on another recommendation during installation or enable       | Quietly close the old. Plugin Action Popover and cancel old operations; (b) Eliminate the use of other recommended items before curtailment; Late result does not overwrite new selection                                                                                                                                            | focused unit |
| DSP06 | Installation completed and user edited drafts                       | Popover progress is permanent; Keep body, will be the only Plugin Chip front; Composer Updates and shows success by rolling vertically with the same model label, not sending automatically                                                                                                                                          | focused unit |
| DSP07 | Installation or commissioning failed or 10000 ms installed          | Installing failed to confirm Popover and allow retrying; Enables failure to display failure results; Installation Cancel Operation, Pure Prompt                                                                                                                                                                                      | focused unit |
| DSP08 | scenes load failed/not successful code/Target Configuration Missing | Empty list, Composer keep available                                                                                                                                                                                                                                                                                                  | unit         |
| DSP09 | ..................... `zh-CN` / `en-US`                             | Use Separately `cn` / `en`, cross-linguistic retreat when missing                                                                                                                                                                                                                                                                    | unit         |
| DSP10 | `img` Effective / Missing / Load failed, and `imgs` Any             | valid icon; The rest of you retreated and ignored. `imgs`                                                                                                                                                                                                                                                                            | focused unit |
| DSP11 | Plugin User Modify During First Credible Parsing                    | Revision silently relinquished late writing and Popover, current draft not covered                                                                                                                                                                                                                                                   | focused unit |
| DSP12 | `on_finish` Comma, blank, repeat or unknown action                  | Save only after heavy supported action                                                                                                                                                                                                                                                                                               | focused unit |
| DSP13 | Click `NAVIGATE:AUTOMATIONS` Recommendations                        | Open Automations, do not prefill, do not automatically send                                                                                                                                                                                                                                                                          | focused unit |
| DSP14 | Click `NAVIGATE:AUTOMATIONS:OFFPEAK` Recommendations                | Open Automations; Autocheck when Idle tab exists                                                                                                                                                                                                                                                                                     | focused unit |
| DSP15 | OFFPEAK Intent data not available Idle tab                          | Keep default tab and consume one-time indent                                                                                                                                                                                                                                                                                         | focused unit |
| DSP16 | Cell phone. `/remote` No Automations Navigator                      | Filter two navigational recommendations, normal prompt to keep available                                                                                                                                                                                                                                                             | focused unit |

- Credible resolution of looding, remote waiting, RPC Error is classified as "Current Unverifiable" with DSP04 Representative, do not spread the wrong type of flute Caldwell.
- "Uninstalled" must have been deciphered and updated in the official market; The lack of a catalog cannot be directly considered to be installed, nor can old snapshots be used when refreshing failed.
- Popover shared with the draft latest-wins borders, late old catalog responses should not overwrite drafts or display outdated tips; The interruption caused by the manual switch recommendation remains silent.
- Neither loating nor conformation triggers automatic closing of the clock; Only confirmation responds to an external Popover click on the main pointer and cancels the current operation. Mount a maximum of one at any given time Plugin action Popover.
- Common workspace-scoped Prefill with canonical text, do not repeat to each Plugin (a) State fork-time; Artificial UI acceptance checks desktop and mobile phones at the same time.
- conversation E2E Adopt representative links: desktop local installation, desktop remote User-scope Host quarantine, remote-control refreshing failed to resume, plus installation toggle recommended entries. Theme, Language, Popover action/Permanent/External Click, Keyboard Focus, Mobile Layout and reduced-motion By manual acceptance, no claim of automated coverage of UI.

## Impact Brief

| Fields         | Conclusions                                                                                                                                                                                                                                                                                                             |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change layers  | `option-source`,`presentation`,`draft-default`,`validation`,`commit-effect`                                                                                                                                                                                                                                             |
| UI surface     | New Task Draft Page `ConversationDraftSuggestedPrompts`                                                                                                                                                                                                                                                                 |
| Draft owner    | renderer-local Composer draft / workspace-scoped insert request                                                                                                                                                                                                                                                         |
| Option source  | `clientScenesService.list()` → `draft-suggestion.options.prompts.items`                                                                                                                                                                                                                                                 |
| Validation     | Clarent Scenes Map Border + Target Host `plugins/resolveSuggestedReference` Credible Parsing                                                                                                                                                                                                                            |
| Commit sink    | `requestComposerTextInsert`; Do Not Call `onSendText`                                                                                                                                                                                                                                                                   |
| Persistence    | V4 Composer Draft practice                                                                                                                                                                                                                                                                                              |
| Invariants     | Normal prompt replaces and does not automatically send; Navigation action without prefilling; OFFPEAK Only switch between existing Idle tabs; Plugin Pure prompt; workspaceIdentity Segregation; Cell phone. `/remote` Do not add Automations portals; Operation carry clientMode/deliveryKind And it can be cancelled. |
| Graph evidence | `capability.plugin-reference` + Add suggested-prompts surface; Current environment no codegraph, use feature graph seeds with depth-2 Accurate call point check                                                                                                                                                         |

The component continues to serve as a pure display and click entry; The service-end configuration provides only credible resolution of candidates and Capability hint, UI only consumes Host, no longer reads workspace datalog, and maintains single-line titles, hides Plugin Existing contracts quoted, replaced and not automatically sent.

## Prompt Template Click to bury point

Recommend Prompt templates (including regular Prompt prefills, Automations and Off-Peak Navigator) all through existing `reportAppTelemetryEvent()` Report once to the site of the product. Web and mobile phones keep the current wheel only for existing UIs and do not call the burial site; The two ends of the real reporting chain are being followed up separately. The event is fixed to:

| Fields                             | Value/ caliber                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `elementName`                      | `prompt_template_ck`                                                                                          |
| `eventRegion`                      | `app.session`                                                                                                 |
| `eventType`                        | `ck`                                                                                                          |
| `eventText`                        | Name of template actually seen by the user in the current interface language                                  |
| `eventExtraDetail.template_id`     | Clint Scenes promised item. `item.id`, as a statistical dimension that is stable across languages and renames |
| `eventExtraDetail.template_prompt` | Full Prompt after the current interface language resolution; Does not contain user after-editing              |

`eventExtraDetail` Strictly only include `template_id` and `template_prompt` I'm not going to pass it on. `template_name`, `template_action`,`talkId` or `messageId`. Click to bury point to trigger at the start of the click processing and to walk away from it Plugin Operating, navigation, or draft prefilling; The failure of the site must not prevent the original interaction. Desktop's `userId`, client context and device fields continue to be established `/event/report` Host chain supplement. Web / Cell phones are far away from the current round `/event/report` Statistical scope.
