# Chat Model Select Menu

> ** Current status**: chat sides have been migrated to V4 company.

## Objective

Chat input box reuse `ModelConfigSelect`. Composer Merge Panel with Popover Load Provider, common search bar, list of listbox models and primary sliders; The other call points continue to use DropdownMenu.

## Current Achieved

- `packages/ui/src/ModelConfigSelect.tsx`
  - Non-Composer call points to use existing `DropdownMenu` Component Render Model menu, maintain `bg-menu`, the synonym of the compact line high and keyboard menu.
  - Show first-degree menus when there are multiple providers; Displays the model under this program after suspending or expanding the secondary menu on the keyboard.
  - Accounters family display the current connection short logo in group headings, for example `Start`,`Individual`,`Team`, `API`; The connection mode logo uses a weak surface pill with no border, and the model item itself does not repeat the logo. Connections are only set for page switching, and the input box menu only consumes the current selection.
  - When there is only one provider, the first menu shows the model list directly, without an extra layer of provider.
  - Composer Model `role="option"` and `aria-selected` (a) Express a single state; Use other call points `DropdownMenuRadioItem`; A model limited by the current running task uses a forbidden terminological and lock-in hint without trigger switching.
  - The model configuration contains any nonText value, and the model name follows the locally defined Visual / Vision compact logo. The logo uses a light circle pill: thin border, weak surface background, `text-ui-xs` \* Reissued for technical reasons. The logo belongs to the left-hand model content, and the end-line logarithm is selected at the same place. It describes only the type of input that has already been declared in the projectr registry, and does not promise that the current adapter will be able to send the corresponding attachment.
  - `Ctrl+M` Only the model menu is called up, and the pattern is not rotated sequentially; Models must be clearly selected by the user in the menu.
  - Repeat toolbar rolling label at file switch, consistent with mode / thought level control; Direct static replacement when system opens reducated motion.
  - Customised display identity by `providerName.trim() || providerId` Parsing, consistent with menus; Trigger is still generated when name is missing, empty string or pure blank `providerId/` Prefix and complete title. Visibility of prefixes continues to be determined by compression in the seventh tranche. The built-in account suite maintains the rule that only the model name is shown.
  - Composer trigger executes the seven-storey cumulative compression from the actual space remaining: Computer Use square Mode square Plan Square Think Icon + Small Green Bar Hide provider-text Think squares (small green bars hidden) model squares. Each of the tranches will stop as it is sufficient, and when it is relaxed, it will be restored in reverse. Keep full single line and bottom arrow when model names are displayed, and the last tranche is changed directly to the 28px Lucide `Package` icon button and hide the arrow, and do not omit the model text by pressing the width threshold additionally. See the specific rules. [CUA Composer layout contract](../superpowers/specs/2026-08-18-cua-composer-entry-design.md). Provider prefixes and model names must remain structured and not press from the final file `/` Cutting; button to use the full identity file. Commonly shares the same single-line container structure with the selected motion to avoid a two-line split between the supplier and the model. Desktop subscreens, regular Web and mobile phones share this rule.
  - Model entries also use model ID as a non-transparent string; `openrouter/ox-alpha` Or more levels. `/` The selection value continues to use the full ID without participation in the determination of capacity or the split of the name.
  - When you switch the model, loadinner is placed behind the file to avoid visual beats due to a change in the width of the left side of the model name.
  - The "management model" portal continues to be controlled by the caller, with only changes to the load component and no changes to the settings navigational links.
- `packages/ui/src/v4/composer/V4ComposerToolbar.tsx`
  - Only to group, lock and switch back the talking toolbar `ModelConfigSelect`.
- `packages/ui/src/v4/ConversationComposer.tsx`
  - Three configurations of patterns, models, depth of thinking composer-local the open state; A maximum of one picker at any given time. When clicking on another trigger, the old Picker must exit the visible state and the clicker keeps it open.
  - Turning off old picker's late call can only clean itself up and can't shut down the already taken over brother picker.
  - Picker owner only at present `workspaceKey + sessionId/draft scope` (a) In-house effectiveness; The scope switch must be emptied simultaneously. `ConversationComposer` React instance can be crossed task/draft Reused, but open without scope retention or automatic eject.

## Compatible borders

- The desktop and Web end share the same React components, and the menu interactively does not introduce the Platform's exclusive logic.
- Picker cross-references are only single examples of a compost, do not enter the global store and do not span the pane, window or desktop continuous / web-remote Replayable boundary sync.
- (a) The Web end continues to avoid the mandatory restoration of input box focus after closing the menu, preventing touch devices from pulling up the system keyboard to block the menu; The model trigger does not retain fixed width, text cut or draftr logic for mobile phones, and relies on the usable space decision of the coposer.
- PixCode Agent , the current directory can contain Anthropic-compatible, OpenAI-compatible Chat Rules and OpenAI Reponses models; Bot `/model` The entry will be re-extended to the same provider capability boundary.
- A selection has been made for the session through V4 `switchModelConfig` Write CLI; Draft Selection By `useDraftConfigControl` Write `draftConfigRef`, workspace default and preheat session. Remote recovery must be maintained workspaceIdentity / remoteSessionId, without legacy task model write.
