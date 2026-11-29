# Server-Driven Draft Model Migration

Updated: 2026-11-19

## Background

Operations publishes a migration rule under `client/configs`. New drafts and new defaults (Recent) under official Providers
switch to the target model on next open; when the rule carries copy, a bubble pops once on the model button. Each draft scope switches once;
each device shows the bubble once per rule revision.

## Rule

```jsonc
// /api/v1/client/configs → data.configs.draftModelMigration
{
  "revision": 3,
  "targetModelId": "model-b",
  "sourceModelIds": ["model-a"],
  "notice": { "zh-CN": "You have been switched to model-b", "en-US": "Switched to model-b" },
}
```

| Field            | Constraint                             | Semantics                                                              |
| ---------------- | -------------------------------------- | ---------------------------------------------------------------------- |
| `revision`       | Positive integer                       | Must increase on every rule change; clients execute only larger values |
| `targetModelId`  | Non-empty string                       | Exact full-string match against Registry modelId                       |
| `sourceModelIds` | Optional; non-empty string array       | Migrate only these models; unconfigured migrates all non-targets       |
| `notice`         | Optional; language → bubble copy table | Sole source of bubble copy; see "Bubble copy" below                    |

- If any of `revision`, `targetModelId`, or `sourceModelIds` is invalid, the whole rule is treated as `null` without affecting other public fields.
- `notice` validates per entry, with invalid entries dropping only themselves; a fully invalid table or one without valid entries counts as unconfigured, and migration proceeds.
- Deleting the rule only stops new migrations without rolling back migrated choices; smaller `revision` values do not trigger.
- Rules are read through the Host `ClientConfigService`; see [Client Config Service](../client-config-service.md) for refresh intervals.

### Operations constraints

`client/configs` is readable without sign-in and visible to packet capture: target models and copy in rules are public once published. Rules and copy
may publish only after the target model publicly releases. Clients skip when the target model is absent from available lists (see "Judgment"), only covering the brief window
where rules take effect before the Registry, never pre-laying rules. Client code, local copy, tests, and docs contain no
specific unreleased model names; examples always use neutral names.

## Scopes and sources

Draft scope `S = [clientNamespace, hostId, projectId]`, consistent with [New Draft Lifecycle](../ui/project-task-draft-lifecycle.md):
two projects in one directory, desktop and mobile, and different remote hosts are different scopes. Only Root new drafts participate;
existing conversations' follow-up drafts, edit states, share imports, templates, and other explicit handoffs do not.

Each Root draft open has exactly one source:

| Source      | Condition                                                         | Migration rewrites         |
| ----------- | ----------------------------------------------------------------- | -------------------------- |
| `rootDraft` | Opening restored a text-bearing new draft                         | The text draft's model     |
| `recent`    | No text draft; the model initializes from Recent                  | Draft model + Recent model |
| None        | Host recommendations, navigation handoffs, existing choices, etc. | No migration               |

## Judgment

```text
Open Root draft (this mount I, scope S, source src, initial selection base)
  ├─ Read clientConfigService.getSnapshot() once        failure → rule unknown
  └─ Wait for ModelSelectionView ready (matching the current selection)
        ▼ Judge once after both are ready (at most once per mount)
  skip    Rule unknown or absent · current selection no longer base · effective selection empty
          · effective Provider lacks the target model · draft handed to first send      → write no marker, judge again next open
  settle  marker[S][src] ≥ revision · non-official Provider · already the target model
          · sourceModelIds configured and current model not among them           → write marker, no switch
  migrate Change the draft to the new selection via the menu model-pick path; src=recent CAS-rewrites Recent
          Write marker[S][src]; when the rule has notice and the bubble marker < revision, queue the bubble
```

- Judgment looks only at the View's `effectiveSelection` resolved for the current selection. Account plans remap by current connection,
  so stored providerId alone is insufficient. When the current selection is invalid (model delisted, plan connection unavailable), no migration occurs, keeping
  the existing "leave blank for user reselection" behavior.
- Official Provider: the effective Provider meets either condition:
  - `config.access.type === "account"` (Start / personal / team plans);
  - `templateId` belongs to `OFFICIAL_PROVIDER_TEMPLATE_IDS` (`zai-api`, `zai-standard-api`,
    `account-provider-api`, `account-provider-standard-api`). Other templates and fully custom Providers do not count.
- New selection: `{ original providerId, targetModelId, tier }`. Keep the original tier when the target model supports it; otherwise, as with menu
  model picking, take `completeNewModelSelection`'s tier. Keeping the original providerId keeps account-plan remapping effective.
- When the target model is absent from the effective Provider's available list, no marker writes; when the model later appears in the list, the next open migrates;
  if the bubble already showed, that migration does not prompt again.

## Storage (client localStorage, one copy per device)

| Key                                                   | Value                           | Write timing                   |
| ----------------------------------------------------- | ------------------------------- | ------------------------------ |
| `pixcode-draft-model-migration:v1:<composerScopeKey>` | `{ rootDraft?: n, recent?: n }` | settle / migrate               |
| `pixcode-draft-model-migration-notice:v1`             | `{ revision: n }`               | When the bubble truly displays |
| `pixcode-composer-recent:v2:<composerScopeKey>`       | Replace only `modelSelection`   | migrate with src=recent        |

- Markers separate by source, so text-draft migration never causes Recent to miss migration.
- Recent rewriting is the sole exception to [Recent writes only on acceptance](../ui/project-task-draft-lifecycle.md#default-configuration):
  it writes only while the stored value still equals the judgment-time base, preserving `mode`, `order`, and `modeOrder`; late send receipts overwrite by the original
  order rules, with real sends taking priority.

## Bubble

- Reuse the model selector `ModelConfigSelect`'s guide bubble (the `guide` property), containing server copy and a close button.
- Display conditions: the draft is unsent, the model button is in its ordinary state, the menu is closed, the current page is not settings, and this device's language yields
  copy. When conditions fail, the pending-display state persists by draft scope without writing the bubble marker; reopening the same scope (e.g. tapping "New" right after restart)
  keeps displaying, while switching to other scopes does not display.
- A shown bubble ends after leaving that draft (first send entering the conversation, switching scopes), never popping again on return; reopening the same scope
  (e.g. tapping "New") and visiting settings and back do not count as leaving, continuing to display while unclosed.
- Close: tap the close button, open the model menu, or press the pointer outside the bubble and button.
- Desktop and mobile share the component; each device pops once. When two windows migrate simultaneously, rare cases may pop once each.

### Bubble copy

Clients have no default copy. Successful migration queues the rule's `notice` table with the bubble, selecting copy by this device's current UI language at display:

```mermaid
flowchart LR
  N["notice table<br/>fixed with the bubble at migration"] --> V{"Validate per entry"}
  V -->|invalid| X["Drop that entry"]
  V -->|valid| L{"Select by this device's language"}
  L -->|1. exact language zh-CN| B["Show bubble"]
  L -->|2. same language zh / zh-*| B
  L -->|3. English en-US / en / en-*| B
  L -->|none| H["Show no bubble, write no bubble marker<br/>migration and migration marker proceed"]
```

- Language keys: language tags like `zh-CN`, `en-US`, `ja-JP`, case-insensitive; other keys drop. When one tier hits multiple entries,
  take the key identical to the language first (e.g. `zh`), otherwise the first in server publication order.
- Copy: strings, non-empty after trimming, at most 256 characters (counted by Unicode code points), without newlines
  (`\n`, `\r`, `\u2028`, `\u2029`). Plain text displays verbatim: no placeholder substitution, no links or buttons.
- Copy fixes with the bubble at migration; later config refreshes do not change queued bubbles.
- Layout: the bubble sits above the button, preferring its right edge aligned with the model button's right edge (expanding toward the input area's inside); when the button's left lacks room
  (e.g. mobile), collision handling shifts it right. The bubble keeps 8px from the viewport, width at most `min(28rem, available width)`,
  never crossing the composer's left/right edges; long copy wraps, with the close button staying at the first line's right.

## Races and boundaries

| Scenario                                                         | Result                                                                                             |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| User manually changed the model before judgment                  | Current selection is not base, skip                                                                |
| User already typed text before judgment                          | Migrate normally; body unchanged, draft saves with the new model                                   |
| First send already started before judgment (sending or accepted) | See "First send vs. judgment ordering" below, skip                                                 |
| Prewarm session still uses the old model                         | Same as menu model picking; the model submits atomically with sendText, no separate CAS            |
| Rule reads are slow or fail                                      | With an old snapshot, wait at most 3 seconds; cold-start failure means rule unknown, skip          |
| Desktop continuous / mobile replayable                           | Delivery and recovery boundaries unchanged; mobile reads ClientConfig released through attachments |

### First send vs. judgment ordering

Rule reads wait up to 3 seconds (with an old snapshot) or 15 seconds (cold start). Users may tap send before judgment: the submission freezes on the source model,
while the draft still awaits handoff to the new conversation after acceptance. If the rule then arrives and migrates, the first message uses the source model but the handed-off
draft is the target model, silently switching later messages; Recent is then written back to the source model by the send receipt, yet the marker is written, so that scope
never migrates again under this revision.

```text
Open → read rule (pending) → tap send: submission freezes source model → claim hands out draft ─┬─ accepted → handoff to new conversation
                                                               └─ failed → restore body
                                    Rule arrives ↗ no further judgment this open
```

Therefore, when the draft hands to the send transaction (claim), this open's migration source clears with it: no later migration, marker, or bubble.
The new conversation keeps the send-time model; Recent is written to the source model by the send receipt, and the next new draft judges by the rule again. When first-send failure restores the body,
this open also judges no further, likewise deferring to the next open. Submission freezing and claim complete within one event task, separated only by one completed
Promise await; the judgment effect also follows the latest state, so late effects never rewrite handed-out drafts.

## Implementation entries

- Rule and copy parsing: `packages/shared/src/clientConfig.ts`; official templates: `packages/shared/src/model-provider-types.ts`
- Judgment, markers, and copy language selection: `packages/ui/src/v4/composer/draftModelMigration.ts`
- Wiring: `packages/ui/src/v4/composer/useDraftConfigControl.ts`, `newTaskDraft.ts`, `lib/composerRecent.ts`
- Bubble: `packages/ui/src/ModelConfigSelect.tsx`, `ControlHintTooltip.tsx`, `v4/composer/V4ComposerToolbar.tsx`, `v4/SessionPane.tsx`

## Acceptance cases

E2E UI language is a case precondition, never depending on the run machine's system language. DMM-01 and DMM-09, before writing
source-model Recent and triggering migration, pin via `pinE2ELocale("zh-CN")` and wait for the desktop app language to take effect.
DMM-10 pins the desktop renderer's Chinese preference before restart and writes the Chinese language setting after process exit,
avoiding retained renderer preferences overriding settings after restart. After mobile connects, confirm the app's `html.lang` is `zh-CN`,
then construct Recent; setting only the browser context locale cannot substitute for app language, because remote control reads desktop settings first.
Rules still provide only the copy each scenario requires, without test-passing fallbacks; English, same-language, and no-match copy scenarios
keep validating per the table below.

| ID     | Precondition → action                                                                                        | Assertion                                                                                                                                                                                                                                               |
| ------ | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DMM-01 | Project Recent is an official-template Provider + source model, rule r1 (with `zh-CN` copy) → new draft      | Button shows the target model; bubble shows the server copy verbatim; Recent rewrites with mode unchanged; first send uses the target model; sending without closing the bubble, then returning to the same project for a new draft, does not pop again |
| DMM-02 | Continue 01 → new draft in another project / task partition                                                  | Both switch, no bubble again                                                                                                                                                                                                                            |
| DMM-03 | Fully custom Provider, same-named model                                                                      | No switch, marker settles                                                                                                                                                                                                                               |
| DMM-04 | Text draft uses the source model → open                                                                      | Model switches, body unchanged                                                                                                                                                                                                                          |
| DMM-05 | After migration, switch back to the source model and send → new draft again                                  | Keeps the source model                                                                                                                                                                                                                                  |
| DMM-06 | Refresh interval 60 seconds, rule rises to r2 (copy only `zh`), wait over 60 seconds → new draft             | Switches again; Chinese UI shows the `zh` copy by same language                                                                                                                                                                                         |
| DMM-07 | After one successful read, the API returns 503 or hangs                                                      | Judges with the old rule within 3 seconds, UI usable                                                                                                                                                                                                    |
| DMM-08 | Delete the rule or shrink revision                                                                           | No trigger, migrated choices do not roll back                                                                                                                                                                                                           |
| DMM-09 | Account plan + connection remapping                                                                          | Judges and migrates by the effective Provider                                                                                                                                                                                                           |
| DMM-10 | Mobile remote-control new draft (longer Chinese copy)                                                        | Mobile scope migrates independently, mobile bubble pops once; copy wraps, bubble inside the composer and ≥ 8px from screen edges                                                                                                                        |
| DMM-11 | Restart while the rule is pending, restore the text draft and send immediately, then release the rule        | First send and new conversation keep the source model; no marker written; next new draft migrates and pops the bubble                                                                                                                                   |
| DMM-12 | Rule carries only copy matching neither the current language, same language, nor English (e.g. only `ja-JP`) | Migrates normally and writes the migration marker; no bubble, no bubble marker                                                                                                                                                                          |
| DMM-13 | Chinese UI; `zh-CN` contains newlines, some language exceeds 256 characters, `en-US` is long English         | Invalid entries drop, falling back to English; long copy wraps, bubble right edge aligns with the button, stays within the composer, ≥ 8px from the viewport                                                                                            |
