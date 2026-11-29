# CUA Enter the box to host the entrance button (first: button + status machine)

- Date: 2026-08-18
- Status: Design confirmed, to be achieved
- Upstream PRD:"PixCode CUA Enter a box-based button & free experience PRD v0.2(internal product document)
- Branch:`feat/cua-composer-entry`
- Subsequent changes: see "2026-09-11 Change: Computer Control Default Closes" at the end of the text, which deletes "unable" as described in many places in this paper. `plugin-disabled`) UI state, read the status table below and ASCII Reference is made to the figure.

## Background

CUA There is currently only one active user portal: `set up → computer control (Computer Use)` It's... `pixcode-cua` Plugin master switch (%1)`packages/ui/src/settings/ComputerUseSection.tsx`). Weak user perception, high cost of discovery. PRD § 2.1 Core issues identified.

PRD The complete programme consists of a free experience orientation level and a free quota system. ** Only partial entry and status was achieved during the period,** due to the extent of the line link (see figure II). `cua-trial` entitlement, token reserve/settle Official probation Provider + Multi-modular trial model, experience freezing, promotion of bullet windows) based on current warehouse zero and dependent z.ai Billing service end down; PRD And it says, "The draft, pending final bill."The achievement of the customer-level UI will only result in a return to work before the service calibre is determined.

## Scope

### Achieved during the period

1. `V4ComposerToolbar` Right-hand permanent "computer operation" button for permission mode selection
2. 5 external UI + low intensity status points (ash / enabled / green / rights missing yellow / error red enabled) (2026-09-11 "unenabled" has been deleted and is now 4; Unable to redo)
3. 6 Tooltip Text (5 state + closed in session), bilingual Chinese (2026-09-11: `…tooltip.disabled` Delete with Unable to Enable, now 5)
4. `session-busy` Interactive Overwrite: Any turn run run within workspace is disabled as a whole
5. Platform door: remote / linux / Normal Web / Remotely unrendered
6. Click behaviour: All Visible State Jumping Settings Page `computerUse` (a) Regions; Only session-busy Override without responding (2026-08-20 change, formerly "unabled, lost privileges, remaining only over tooltip"; see under "Click Behaviour" section below)
7. Sets the switch on the page " Show computer operations button in input box " (the default display, long hidden after closing) (2026-08-21 to default hidden; 2026-09-11 Switch ash and prompt case for computer control off)

### Not for the current period

| PRD Chapter                 | Do No Item                                             | Reason                                                                                                                  |
| --------------------------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| §4.2 / §6.2                 | Free experience with the detonating missile layer.     | Product decision: No bomb layers introduced during this period, buttons jump directly to the settings page              |
| §7 / §7.1 / §7.2            | Free scale, trial model, experience, promotion window. | Dependency z.ai Billing service-end, caliber unfinal                                                                    |
| § 4.2 Step 2 / § 4.3 Item 4 | `capability-changed` Protocol events                   | \_Other Organiser `@pixcode/protocol` + `apps/pixcode-cli`+Helperheart approximation for current period plugin toggling |
| §4.5                        | Multi-task float window                                | Combining with the scale/symmetry rule                                                                                  |
| §4.6                        | Put some funnels in there.                             | The main funnel is the conversion rate of the guidance layer, and the funnel is meaningless if it does not.             |

** Decline caliber determined by readiness**: PRD § 4.3 All 5 requests are exceeded. This period, the actual determination of 3 items - plugins are written successfully and the Helper permissions are passed (mac, mac, mac, mac). `isCuaPermissionTccGranted`: TCC Double-listed, Helper status available.

** Why not a functional probe** (amended 2026-08-19): The article was originally written as follows: `isCuaPermissionStatusFullyReady` (TCC Double + two functional probes ok) and when you land, it's a constant fake condition. Upstream `shouldRunCuaScreenCaptureProbe` Request for Visibility `includeFunctionalProbes`(The active screen must be the user's intent) and only read and refreshed at the permanent entrance. `screenCaptureProbeOk` So it's always been `false`, the user who has completed the authorization will always stop at 'Deficit' macOS The rights of the yellow dots. Now use the same as setting page permission lines TCC caliber; Tool Call Failed to Normal MCP Error reaches the model, which can be called read-only as required `request_access`. Renderer does not automatically extrapolate permissions based on the wrong text, nor does it automatically open the authorized guide.

** Known risks**: Survival tool set may not be updated, users see green points but Agent Not yet. CUA Tools. It's... `capability-changed` The immediate consequences of the absence must be completed in the next issue.

## Visibility & Status Deduction

```
                    ┌──────────────────────────────────────────────┐
  Visibility Gate (Four levels from 2026-09-11, any one of them → does not render DOM, not rendered as disabled)│
  ├ Platform Gate: macOS desktop || Windows desktop and local workspace │
  │ remote / linux / web / mobile phone remote control → unsupported │
  ├ Setting gate: AppSettings.computerUseComposerEntryHidden === true │
  │          → hidden                                              │
  ├ Service gate: services.cuaPermissionService is missing under mac → does not render │
  └ Plug-in gate: cuaPlugin.enabled !== true and not in toggling → not rendering │
             (Added on 2026-09-11, see changes at the end of the article) │
                    └──────────────────────────────────────────────┘
                                    ↓ All passed
  ┌───────────────── Bottom status (aggregation of three data sources) ─────────────────┐
  │ ① pluginManagementStore : cuaPlugin.enabled / togglingPluginId
  │ ② useCuaPermissionStatus: accessibility / screenRecording + probes
  │ (query only when mac and ①enabled is true)
  │ ③ session running fact: current pane snapshot.control.canStop
  │                           || workspace runtime running/activeInputId
  │                           || visible task index status=running
  └──────────────────────────────────────────────────────────┘
                                    ↓
   Internal state → UI state state point click behavior
   ────────────────────────────────────────────────────────────────
   plugin-disabled → (Deleted on 2026-09-11: changed to not rendering, see plugin door)
   starting (toggling) → enable subtle spin to jump to the settings page computerUse
   permission-required → Permission missing amber Jump to the settings page computerUse
   ready → enabled green jump settings page computerUse
   error → error red jump to the setting page computerUse
   ────────────────────────────────────────────────────────────────
   session-busy ── can be overridden interactively and does not change the underlying state ──→ grayed out + disable tooltip + does not respond to clicks
```

### Click action (2026-08-20 changes)

The original design only allows `plugin-disabled` and `permission-required` It's not like I'm a kid. `starting` / `ready` / `error` Tri-state is a pure-state lamp. PRD § 3 No. 6. The physical sense of landing is bad: the user is following the lead. TCC After the authorization, the button turns green, then the interface doesn't react -- a control that looks like a button, has a tooltip, but responds to a zero click, and the user understands it as a malfunction, not as a "no action in the design of the state."

Now read ** Visible Point of Access, always skips the settings page `computerUse` Region**, with the exception of session-busy Overwrite (the button is then ash and replaced with a "session in progress" tooltip, allowing jumps to contradict visual performance).

This is based on the destination itself: set up pages `computerUse` The zone has a user-specific setup in any state - the total plugin switch, the mac permission line and authorization button, the error details, and the "Show the computer operation button in the input box" switch. The entry of the readiness point is closed; The error points are visible; Enables mid-point entry to see the plugin line syncing. There is no "jumping past nothing to do" status, so the white list has no value. It's a direct deletion. `CLICKABLE_STATES`,`clickAction` By `interactionDisabled` Separate decision.

### Sources of determination of internal situations (delivering the contract)

| Internal state        | Conditions for determination                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `starting`            | `togglingPluginId === PIXCODE_CUA_OFFICIAL_PLUGIN_ID`(Performing highest priority, presses down all below)                                                                                                                                                                                                                                                                                                                                                                       |
| `error`               | ①`pluginManagementStore.error` It's not empty and this is the target. pixcode-cua(According to the store) `lastFailedPluginId` Record: tape pluginId The operation failed to write the id, marketplace/validate/load Wait for the failure of a target without a plug-in... CR-01, prevent sharing error from misimaging unrelated failure as button error); or 2mac plugin enabled but Helper status `!isCuaPermissionStatusAvailable(status)`(Helper startup failure/inhealthy) |
| ~~`plugin-disabled`~~ | ~~`cuaPlugin?.enabled !== true`~ ~ ~ 2026-09-11 Delete: Unenabled is no longer UI state but is blocked by plugin doors outside rendering                                                                                                                                                                                                                                                                                                                                         |
| `permission-required` | Mac + plugin enabled + Helper state available + `!isCuaPermissionTccGranted(status)`                                                                                                                                                                                                                                                                                                                                                                                             |
| `ready`               | Plugin enabled, and (Windows) or (mac) `isCuaPermissionTccGranted(status)`)                                                                                                                                                                                                                                                                                                                                                                                                      |

Priority is top-down short. Permission status has not yet returned for the first time (`status === null`, press when you start the window `starting` Deal with not `error`— to avoid a red dot just opening the window.

### Platform differences

- **macOS**: Mandate needs to be measured. 2 All roads involved in the determination.
- **Windows** TCC,2 through the road; `plugin.enabled === true` That's... `ready`.
- and `ComputerUseSection` The existing platform has been completely identical and reused `supportsLocalMacCuaPermissionOnboarding` / `IS_MACOS_DESKTOP`(`lib/cuaPlatform.ts`) and `isRemoteWorkspaceIdentity`, don't new the platform judgement.

### session-busy Semantic Boundaries

It is "interactive overlay" and is not 6 UI and does not change the bottom state: auto-restitution and original status point color after all turn. Current pane `snapshot.control.canStop` (a) as a minimum delay authority; Runtime running, `activeInputId` And the visible task index. `running` state, avoids any short-term release of the projection. The particle size is determined to be **workspace** (not monotask) - toggle the active plugin will render the toolset of all workspace sessions disabled, the prompt cache, and the impact side must be consistent with the disabled face.

Enter the box stop button to be unaffected by this disablement (going the existing stop-control link), otherwise running tasks cannot be aborted.

### Cost constraints for access queries

> 2026-08-19 Rewrite: This section originally describes "1s from each instance, independent timer, retreating to 10s" and requires a longer start interval. The round of inquiry has been deleted as a whole, and the current structure is set out below.

`useCuaPermissionStatus` There are no more normal timers. Store Status in `lib/cuaPermissionStatusStore` , set the page to read the same one as the entry to the input box, so that you do not check it every time, and you do not show it as a different result. Updates are the three times** driven by events**:

1. Mount (first rendering of entry settings page / input box entry); Use the latter when mount `ensure` (a) To make inquiries about the former flying;
2. Window Refocus (User has just recovered) macOS (a) The system set-up authorization is completed;
3. Caller Visibility `refresh`(plug-in switch, Helper restart, authorized return chain restoration).

It's not just the motivation to delete the question. RPC Cost: Every round of inquiries starts with a `fresh` The file setting the page authorization button will be reset in between "opening the system settings" and "validation..." and the width will change. The show was changed. `settled` (There is something to show about it, it's only a matter of height.)`fresh` For decision-making-type judgement only.

** The only timer** is instantaneous condensation: Helper cold start / post-enabled plug-in period, side of Main `getStatus` It's going to be a real return. If this sample is considered final, the entry point will be red dots and error will not be clickable, and the user will stop in the application without healing paths. So press 'resultable or query subject 'by `TRANSIENT_RETRY_DELAYS_MS`(1s/2s/4s(i) There is a retreat from re-testing, during which the sample will not be published and the previous state retained; After the limit has been exhausted, unviilable if the error is published, reject retains lastKnown The next real event. Steady-state zero timer.

Door still reserved: ** Only `cuaPlugin.enabled === true` Query only on the Mac platform**The reason is that the unenabled UI displays have nothing to do with the permission (which was always "unenabled" ash dots). 2026-09-11 is simply not rendered) and no information gain is added to the pull. This restriction is subject to a single test (see "test") to prevent subsequent re-engineering from inadvertently referring queries outside the door control.

## Component & File Division

| Documentation                                               | Duties                                                                                                                                                                                                             |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `packages/ui/src/lib/cuaComposerEntryState.ts`(new)         | Pure Functions `resolveCuaComposerEntryView(inputs)` → `{ visible: false }` or `{ visible: true, uiState, tone, spinning, tooltipMessageId, clickAction, interactionDisabled }`. Zero React / Zero store dependent |
| `packages/ui/src/hooks/useCuaComposerEntry.ts`(new)         | Organization of the HOOK: Gathering three-way data sources, pressing enabled door access, calling the pure functions above                                                                                         |
| `packages/ui/src/v4/composer/V4ComposerCuaEntry.tsx`(new)   | Two-layer component: outer platform door + inner layer presentation (see below)                                                                                                                                    |
| `packages/ui/src/lib/cuaPlatform.ts`(revision)              | Platform determines the change of inert function from the modular constant and adds Windows door                                                                                                                   |
| `packages/ui/src/v4/ConversationComposer.tsx`(revision)     | `leadingActionsNode` Internal `V4ComposerModeSwitch` Insert after                                                                                                                                                  |
| `packages/ui/src/settings/ComputerUseSection.tsx`(revision) | Add "Show Computer Operating Button in Input Box" line to the main switch card                                                                                                                                     |
| `packages/shared/src/protocol.ts`(revision)                 | `AppSettings` Add `computerUseComposerEntryHidden?: boolean`                                                                                                                                                       |
| `packages/shared/src/validationAppSettings.ts`(revision)    | Synchronization Validation                                                                                                                                                                                         |
| `packages/shared/src/test-ids.ts`(revision)                 | Add `TID_V4_COMPOSER_CUA_ENTRY`                                                                                                                                                                                    |
| `packages/ui/src/i18n/locales/{zh-CN,en-US}.ts`(revision)   | Add File                                                                                                                                                                                                           |

Extracting the state from a zero-dependent pure function is the core of this design: the state mass (platform x hidden switch x plug-in x power x busy) allows only the pure function to measure the matrix in its entirety, without having to set up a set of store marks for each combination.

### Why are the components on two floors?

`V4ComposerCuaEntry` Only the outside. `useOptionalPlatform` / `useOptionalServices` The platform doors, but they go straight back to the noll; Inner layer `V4ComposerCuaEntryMounted` Called `useCuaComposerEntry`. Two reasons:

1. ** Semantic**: Platform doors are not always created to subscribe, not read plugins store, do not start permission queries, return nuld more thoroughly than the internal level to "no visible backstage expenses should be incurred".
2. **Stagger** (at the time of impact): Composer will not exist `PlatformProvider` / `ServiceProvider` And the host of the host rendering -- that's what the three existing composer component tests are. Inside. `usePlatform` / `useServices` When you lack a provider, you drop an anomaly and drag the whole coposer down (22 established tests were hung at the first connection). The outer layer is determined by an option variant, where the missing or silent downgrading is not rendered.

Use the tab store in the same hook `useOptionalTabStore`\_Other Organiser `openSettingsTab` Degrades to noop, the button can still render with the hoover, just click not to jump, not crash the whole tree.

### Platform determination changed to inert function

`cuaPlatform.ts` Original `IS_MACOS_DESKTOP` is the module level constant, which is requested when you are in an Import. This prevents single measurements of the UA subplatform from covering multiple platforms in the same process (changed) `navigator.userAgent` is invalid for the constant of the requested value. Replace with `isMacOsDesktopUserAgent()` / `isWindowsDesktopUserAgent()` Inert function, running-time behavioral equivalence -- UA in the real environment doesn't change halfway. Windows Gate Capability `executeDesktopCommand`(desktop-only Injection) No. `openCuaPermissionOnboarding`\_Windows None TCC That's not the way it was.

### Visual norms

Follow `DESIGN.md`:

- Trigger uses the same set of determinations in Draft with existing sessions, desktops and mobile phones: cumulatively perform the following seven-storey compressions by the only layout in the toolbar owner based on the actual width available, each space is sufficient to stop, and non-existent controls skip:
  1. Computer Use 28px square icon button.
  2. Mode harvest 28px square, Plan, the relevant text is retained with the supplier.
  3. Plan The 28px square, the relevant text continues to be retained with the supplier.
  4. Think closes text and pulls arrows, and maintains icons + small green bars; Vendors and model names continue to be presented in full.
  5. Hide provider-text, theink keeps a small green bar and the model name continues to be shown in full.
  6. Think of removing the little green bars, yielding 28px squares, and the model name is still fully displayed.
  7. Model harvest 28px square icon button. There is no additional slot to omit the model text first or to cut the icon below 80px.
- (a) The above-mentioned file is no longer hidden in advance using the width breakpoint of the container; The complete display of the model and the name of the supplier when space is sufficient is not pre-cut with 256 px. Fixed 12px spacing between groups, sending buttons kept available, and line breaks are forbidden. icon button to keep the original operation, Tooltip and accessibility names.
- Thinks that the slotting logic is maintained: progress is calculated in the configuration order, closing the item/invalid value is zero; When text is drawn up, Tooltip displays the current slotting (due to the disablement of priority). The semantic meaning of the single-segregation, multi-segregation selection remains the same. Replace only the command with the three above-stated modes, while the other callers retain the original response logic.
- Rejuvenation from the complete layout when space is restored: restore model name, resume think little green strip, restore supplier, resume think text and then restore Plan Text, restore Mode text, and eventually restore the Computer Use text. The late appearance of Computer, model/language changes and window scaling are remeasured; When the system is activated or closed, the vendor maintains the same text lines as the model and does not allow the reason DOM Level change branch or top-down cut.
- Acceptance and inspection: gradually shrink/relax the toolbar, check the order of the seventh tranche, separate collection/restoration of each tranche, inter alia, by verifying that the small green strip is not merged with the supplier, the square square and the square of the model are not merged into the same basket and are missing Plan/Computer/think skip, multiple/single think, long suppliers and long models, medium English, desktop/cell, deep themes, general/reduce animation. Checks small green bars for real visibility, slotting heights, and all controls retain their original operating capability.

  ```text
  Size or content changes → Toolbar unique layout owner → Measure full button
    → Computer Use Square
    → mode square (Plan, think and supplier text are reserved)
    → Plan square (think and supplier text reserved)
    → think small green bar (reserved by supplier)
    → Hide provider-text (think the small green bar is retained)
    → think square (the small green bar is hidden and the model name is retained)
    → model square
    (Measurement at each level will stop when sufficient; when relaxing, recalculate from the complete layout and resume in reverse order)
  ```

- Status indicator to use a compact dot as a normal flex sub-item on the right side of the content of the button, without absolute positioning; When text closes, the dots still follow the icon. Status colours still fully indicate not enabled/enabled, missing privileges, ready and wrong; Enables a light pulse to express a transient.
- Only word numbers. `text-ui-*`(DESIGN.md (a) Highest priority constraints)
- State dots follow the status machine. `subtle/green/amber/red` Tone, and map to semantic background; Do not enable/enable the use of minor foreground colours, missing, ready, wrong, using warning, access, different, `spinning` On the dot is map to pulse effect. Set Pages Existing `StatusDot` Not affected.
- ** Not strong**: Default weight with other toolbar controls to avoid misleading users in unusable settings

## Set Page Switches

- Fields `AppSettings.computerUseComposerEntryHidden?: boolean`
- Remove `hidden` Semantics Not `visible`:`undefined` The default shows that older users do not need data migration
- Read it out. `useSettings()`(Shared snapshot + broadcast across window), write away `services.settingService.update()`
- This mark is durable and neither restart nor version update will heal and can be re-opened only on the settings page (see also page). PRD §4.1)
- Hiding the entrance doesn't affect the ongoing mission.

## Documentary case PRD § 6.1 / § 6.4 Original)

| message id                                       | Chinese                                                                                                                                             | English                                                                                                      |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `chat.toolbar.computerUse.label`                 | Computer Operations                                                                                                                                 | Computer Use                                                                                                 |
| ~~`…tooltip.disabled`~~                          | {\i1 \cH30D3F4}Treat your computer. PixCode Directly operate your computer.                                                                         | ~~Try Computer Use — let PixCode operate your computer~~                                                     |
| `…tooltip.starting`                              | Enabled computer operation plugin...                                                                                                                | Enabling Computer Use plugin…                                                                                |
| `…tooltip.ready`                                 | Computers are in place. Just describe what you want. PixCode What I did.                                                                            | Computer Use ready — just describe what you want PixCode to do                                               |
| `…tooltip.permissionRequired`                    | Missing macOS Permissions, click to complete authorization                                                                                          | Missing macOS permissions — click to grant                                                                   |
| `…tooltip.error`                                 | Computer operation failed. Restart. PixCode Try again after applying, or let PixCode Check Log                                                      | Computer Use enablement failed. Please restart PixCode app and retry, or ask PixCode to investigate the logs |
| `…tooltip.sessionBusy`                           | The session is in progress and computer operations cannot be switched; You can try again after the mission.                                         | A conversation is running. Computer Use can't be toggled right now — try again after it finishes.            |
| `settings.computerUse.composerEntry.label`       | Show computer operation buttons in input box                                                                                                        | Show Computer Use button in the composer                                                                     |
| `settings.computerUse.composerEntry.description` | The input box after closing does not show computer operations buttons and does not automatically restore them; It can be reopened here at any time. | When off, the composer button is hidden and stays hidden until you turn this back on.                        |

PRD § 6.1 Deleted "in enabled" but the status list of § 3 number 2 remained that way. This design retains this provision: Delete the line is understood as "not acting as an independent point of departure" rather than "not giving any hint to the user" - toggling is the real middle, and no hint during this period will make the user think the click is not working. (This state was not previously available, and 2026-08-20 jumps to the remaining visible state settings.)

## Test

Press AGENTS.md"Current test before code":

1. **`cuaComposerEntryState.test.ts`(Major, 23 cases)**: Status extrapolation matrix. Platform(s)mac/win/Other (x)x Hide Switch x Plugin State disabled/toggling/enabled/error)x Permission State ()granted/denied/stale/Incoming probes/ unavailable/Unreturned)xbusy, grouping assertion `{visible, uiState, tone, spinning, tooltipMessageId, clickAction, interactionDisabled}`; One of them goes through the five-state lock-up of the "deletation" session-busy "to prevent the reintroduction of the white list.
2. **`useCuaComposerEntry.test.ts`**: Connecting fact. The core is the cost constraint of "Plugin is not enabled / List is not loaded / set page hidden without opening permission query" plus remote workspace and remote session unrendering, clicking, and locking separately canStop, runtime activity input, tsk index running locks, and triminal task index unlocks
3. **`v4ComposerCuaEntry.test.ts`(7 instances)**: display layer of faithful mapping of the view - invisibility, data properties, tooltip follow, `clickAction` Whether or not to trigger onActivate Disables the use of a state that does not respond to clicks but keeps the over DOM, and Computer Use `@2xl/composer` Responsive boundary
4. **`computerUseComposerEntrySetting.test.ts`(5 instances)**: setting the default display, writing of the page switch true/false..........................................................................................

** Not available. E2E**: Button really depends macOS TCC With the status of the Helper process, there is no meaningful assertion in the CI container, but only an ordinary case of "no rendering."Wait. `capability-changed` The behaviour of the chain is then evaluated after it is constructed inside the container.

## Multi-end Impact

- ** Desktop mac/win Local workspace**: Add a new button, main link
- ** Desktop Remote Workspace SSH/WSL/Docker)**:`isRemoteWorkspaceIdentity` Hit, hit, hit, hit, hit.
- ** Cell phone `/remote`**: Remotely controlled protective constraints
- ** General Web**: Platform door is too small to be rendered
- **linux Local**: Product Host Not Connected Zero Rendering

Do not touch the session / task realtime stream, not related `clientMode` / `deliveryKind` border, do not change the own / base / snapshot link. 2 data sources are established host RPC Read Query Only, 3 is read by the local storeer.

## 2026-09-11 Change: Computer control default closure

Computer control in product decision-making CUA) Revert from the "First Default Opens" to "Default Closes, Users are setting page displays". Three places affected in this design:

1. **Plugin default**: `official-plugin-definitions.ts` Not anymore. computer-use Statement `defaultEnabled`, `packages/shared/src/plugin-marketplaces.ts` The default enabled list removes the entry simultaneously (bootstrap single detector against two lists). The verdict is... `enabledPlugins[id] ?? defaultEnabled`, therefore the user who has set a manual page has dropped a disk display `true`, not affected; The user that has never been switched off becomes closed.

2. ** Visible door plus plugin door**: Unable or unrendered buttons no longer being rendered as grey spot to pull new entrances. Under the semantic of default closing, that gray dot is equal to a permanent extension for each new user; And the button that the user was setting the page off computer control was still in place, and it was like it wasn't off. The exception is... `pluginToggling`: Switching `pluginEnabled` Still the old value before the switch, and blocking the spinner that is "enabled" will make it empty.

3. **`plugin-disabled` / Unenabled UI status deleted**: unattainable after gate: (the only unenabled combination that passes through the door is toggling, and toggling returns first) `starting`), with `chat.toolbar.computerUse.tooltip.disabled` The file was removed together to avoid leaving an inaccessible branch and an isolated case. The external UI state has been reduced from 5 to 4.

Attached Settings Page Adjustment: When the computer controls are closed, the "Show the computer operation button in the input box" switch is ash and described instead `settings.computerUse.composerEntry.requiresEnabled`("Put computer control on first...") Otherwise it's a clickable, written switch, but the button never appears, and the user will only think the switch is broken.
