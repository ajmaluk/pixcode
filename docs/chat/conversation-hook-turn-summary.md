# Conversation Turn Hook Summary

> Status: product semantics confirmed 2026-08-19, as the factual spec for the conversation-bottom Hook icon, details popover, and multi-client projection.

## Goal

When a product turn actually executed a user, workspace, or plugin
Hook, add an `Anchor` icon to that turn's bottommost assistant action bar:

- Hover or keyboard focus shows only the localized short hint "Hooks".
- Click or keyboard activation opens a details Popover anchored to the icon; mobile Web opens by tap.
- Details answer only "which Hooks actually ran this turn, in order, where each came from, and whether anything went wrong".
- With no Hook actually executed, no icon shows, and no empty assistant work container or empty virtual row remains.

This feature changes no Hook configuration, Trust, matcher, execution order, output consumption, or task success/failure semantics.

## Product boundaries

### Counting scope

- The icon and details aggregate by authoritative `turnId`, not the whole session. - `UserPromptSubmit`,
  tool Hooks, `Stop`, and others belong to the real product turn that triggered them. - `SessionStart` on a
  normal first send belongs to the first turn via the `turnId` the runtime already carries. - A "real
  user-intent turn" means a `user-visible` TurnStarted. Maintenance turns (controlOnly command turns like
  manual `/compact`) cannot host SessionStart summaries: neither pending placement nor cold merge attribution
  may treat them as settling targets. - model-only ≠ maintenance turn (2026-08-28 review revision):
  background_task notification turns, subagent_message turns, and goal continuation turns are also
  `inputVisibility="model-only"`, but they are agent turns that really run tools; their
  PreToolUse/PostToolUse/Stop must attach directly to the original turn by `event.turnId`, keeping live and
  cold merge attribution consistent. Maintenance-turn exclusion applies only to SessionStart pending
  placement, never indiscriminately blocking all Hooks. - When a session is only opened with no later real turn, no visible timeline content is manufactured just for resume Hooks.

Bug background (2026-08-28, HK17): in the Runtime, `runSessionStartHooks` executes before `/compact` input
parsing; when the first input is `/compact`, the SessionStart Hook really executes and its event carries
compact's runtime turnId; projection flush and cold merge attribution looked only at "the next TurnStarted"
without excluding model-only maintenance turns, wrongly attaching the Hook summary to the compact marker turn:

```text
User's first input "/compact"
  Runtime turn()
    ├─ runSessionStartHooks("startup")     ← Hook really executes (didExecute=true)
    ├─ parseCompactCommand(input) → compact
    └─ executeManualCompact()
         └─ TurnStarted{ inputVisibility="model-only" }   ← maintenance turn
            ├─ compact lifecycle marker
            └─ TurnComplete

Projection placement (live / cold same-source constraint)
  SessionStart lifecycle → pending
  TurnStarted(compact, model-only)  ─X→ must not flush/attribute (fix point)
  TurnStarted(next real, visible)   ─→  flush to that real turn
  Only /compact with no later input        ─→  summary stays pending, no visible timeline content manufactured
```

- Cold recovery must first build the runtime turn → hydration turn mapping from persisted messages'
  `anchor.turnId`, then classify Hook lifecycles; completed turns' Hooks must not remain in runtime-turn orphan or
  pending sets. - When one runtime turn splits into multiple product turns through queue drain, cold merge must
  advance the current hydration turn by `TurnSteerDrained/SessionInputPromoted.messageId` and freeze that
  invocation's attribution when the first Hook lifecycle arrives; shared runtime anchors across durable messages must not discard the mapping.

### Definition of "actually executed"

- Only executions receiving `HookRunStarted` count as "actually executed" in details. Success,
  failure, timeout, cancellation, and Hooks actively blocking after their own execution all
  remain. - `HookRunBlocked` produced directly by admission before process execution does not
  display as "ran"; the existing Workspace Hook pending/review UI keeps explaining untrusted or
  policy blocks. - Internal Hooks default to `clientVisible=false` and do not enter user-visible
  summaries. - The icon shows only when at least one actually executed client-visible execution exists.

### Sources

Sources keep three real semantics, never disguising plugins as User or Workspace:

| `sourceKind` | Chinese display | English display |
| ------------ | --------------- | --------------- |
| `user`       | User            | User            |
| `project`    | Workspace       | Workspace       |
| `plugin`     | Plugin          | Plugin          |

`internal` is not displayed.

### Visible states

| Runtime result        | UI state  |
| --------------------- | --------- |
| started, not terminal | Running   |
| success               | Completed |
| executed block        | Blocked   |
| failed                | Failed    |
| timed_out             | Timed out |
| cancelled             | Cancelled |

Hook failures do not auto-expand the Popover, raise global Toasts, or directly mark tasks failed. - An
actually executed `UserPromptSubmit` Hook blocking the current input syncs the redacted block reason to
`snapshot.control.lastError`, displayed by the chat area's `ChatErrorBanner`; this is only the current
input's error hint, does not turn a successfully completed turn into `phase=error`, and the next
`TurnStarted` clears the hint. Admission-stage not-yet-executed Hook blocks, and tool-boundary blocks like
`PreToolUse`/`PermissionRequest`, still show only in Hook details, avoiding misreporting tool-level permission decisions as chat input errors.

### Chat Error for UserPromptSubmit blocks

```text
HookRunner
  -> HookRunStarted
  -> HookRunBlocked(blockReason, stderrPreview/errorMessage)
  -> ProductProjection
       ├─ HookInvocationRow.executions[].blockReason
       └─ control.lastError(fault.runtime.hookBlocked)
  -> ChatErrorBanner (above the composer)
```

- `control.lastError` writes only when the same `hookRunId` already received `HookRunStarted` and the event
  is `UserPromptSubmit`; admission-only blocks do not meet the "actually executed" condition. -
  `lastError.message` starts with the stable error type `hooks_prompt_block`; when redacted `stderrPreview` /
  `errorMessage` / `stdoutPreview` exists, the summary format is `hooks_prompt_block: <diagnostic>`, otherwise
  only the error type shows. `recoverable=false`, with no retry entry. `lastError.detail` always keeps the
  generic `blockReason` and appends the full Hook error when diagnostics exist; Chat Error's "View details"
  button opens that content, with the Hooks icon on the banner's left. `traceId` remains for copying errors and
  feedback. - `TurnComplete(resultType="success")` remains the turn terminal state after a Hook block, with
  `phase` and task success semantics unchanged; `TurnStarted` clears the old `lastError`, avoiding old-turn reasons covering the next input.

## UI spec

### Action bar

```text
[Copy] [Like] [Dislike] [Fork] [Anchor]
                           │ hover/focus -> Tooltip "Hooks"
                           └ click/Enter/Space -> details Popover
```

- The icon reuses the Hooks settings entry's `Anchor`, sized like existing message action icons (`size-3.5`). -
  Desktop action bars keep the existing whole-turn hover/focus display; mobile remote-control action bars are
  always visible. - "Not resident" means data gating, not a new hidden state: the Hook icon renders only when at
  least one client-visible execution this turn satisfies `didExecute=true`; when no Hook actually ran this turn,
  the DOM has no such entry at all. - Hook actions are turn-local artifacts, located after body text, previews,
  scheduled-task cards, file summaries, and browser turn-tail images, but before the consecutive
  `turnTailBoundary`. - With assistant body text present, copy/feedback/fork/time keep showing; terminal turns
  without body text, interrupted, or errored may still show the Hook action alone when a Hook actually executed. -
  At most one Hook entry renders per turn: the ordinary assistant action bar and the standalone Hook action bar are
  mutually exclusive. Highspeed source footers render independently, neither duplicating Hooks on turns with body
  text nor covering the Hook entry on body-less terminal turns. - Hook actions share turn eligibility with
  copy/feedback/fork/retry: `timelineOnly` maintenance turns (pure compact/modelChange marker turns) must not
  render Hook actions or empty action bars even with historically leftover `didExecute=true` Hook rows; the
  body-less terminal-turn (HK11) exemption covers only real product turns. - Tooltip and Popover cannot be visible simultaneously; opening the Popover closes the Tooltip.

### Details Popover

```text
┌─ Hooks ──────────────────────────┐
│ SessionStart           User   12ms │
│ SessionStart           User   18ms │
│ UserPromptSubmit       User    7ms │
│ PreToolUse           Workspace   24ms │
│ PreToolUse           Workspace  1.25s │
│ PostToolUseFailure Workspace 8ms Failed│
└─────────────────────────────────┘
```

- Uses `bg-popover + border-popover-border + rounded-xl + shadow-md`. - Desktop uses a compact fixed
  width; mobile width does not exceed `calc(100vw - 2rem)`. - The title area uses 8px vertical padding, the
  list's outer layer keeps only 2px top/bottom spacing, each Hook uses 6px vertical padding; event and
  source keep 8px spacing, improving long-list scan density without shrinking font size. - The Popover
  shell's max height is constrained by both `20rem` and Radix `--radix-popover-content-available-height`;
  beyond that only the inner list scrolls, and the shell's `top/right/bottom/left` must not exceed viewport
  collision padding. - Invocations enter Renderer derivation in CLI row order; within an invocation,
  `didExecute=true` executions list in `hookIndex` order. Identical Hooks are neither aggregated nor
  deduplicated; repetition directly expresses authoritative execution order. - Each row shows only the Hook
  event and source; `project`'s product copy is uniformly "Workspace". - No `displayName`, runtime
  executable, script file name, tool name, or execution count shows. Even without an explicit Hook name, no
  user-visible name may be derived from commands or file names. - Terminal executions show muted durations
  after the source; under 1 second shows integer `Nms`, 1 second and above shows seconds, two decimals
  within 10 seconds and one otherwise. Running executions show no unfinished duration. - Successful
  terminal states show no repeated green icon or "Completed"; only running, failed, timed out, cancelled,
  and executed block show status text/semantic icons, never relying on color alone for anomalies. Anomaly
  status sits after the duration. - Executed blocks show the redacted block reason directly right of the
  status icon; when the reason is missing, the generic `Hook blocked execution` shows; the Hooks icon in
  the action bar synchronously shows the first block reason on its right, never requiring hover or tooltip
  opening to judge why it blocked. - The title shows only "Hooks", no longer a "N Hook executions total"
  subtitle. - Version one shows no runtime, script file names, tool names, counts, full commands, absolute
  paths, stdin, tool input, environment variables, stdout/stderr, or stacks; client-safe rows on the wire still must not transmit full commands or other sensitive raw fields.

The Popover is read-only details, offering no rerun, Trust, config editing, or settings jump entries.

## State and sync path

```text
HookRunner
  -> HookRunStarted / HookRunCompleted / HookRunFailed / HookRunBlocked
  -> CLI session event log (sole persisted source of truth)
  -> ProductProjection
       - hookInvocationId aggregates invocations
       - hookRunId aggregates executions
       - authoritative turnId / pending resume SessionStart placement
       - generate client-safe HookInvocationRow
       - UserPromptSubmit executed blocks synchronously generate transient control.lastError
  -> connection-owned delivery
       desktop-continuous     -> direct continuous delta/snapshot
       web-remote-replayable  -> replayable delta/gap/snapshot
  -> Renderer ConversationProjectionStore (no Hook-dedicated store)
  -> ConversationTurnRenderUnit.hookInvocations
  -> terminal turn action + details Popover
```

Cold recovery's identity conversion is fixed as:

```text
durable message anchor.turnId (runtime)
              │ transcript message identity
              ▼
       hydrate-turn-* event turn
              │ ProductProjection TurnStarted mapping
              ▼
       stable product turn (messageId)
              ▲
              │ Hook lifecycle first rewritten to the hydrate turn in cold merge
runtime Hook turnId
```

This conversion applies only to cold/replayable materialization; desktop continuous keeps
the original live event order and runtime → product mapping without splicing cold events.

Shared safe summaries contain only display identity, source, event/tool, state, redacted block reasons, and
authoritative durations. Desktop and mobile share the same business facts; the two differ only in
continuous/replayable delivery and recovery. Relay, desktop main, and Host owner/lease add no Hook session state and build no second cache or queue.

## Protocol projection

`HookInvocationRow` is a turn-local read-only product row. Executions contain at least:

```ts
interface HookExecutionProjection {
  hookRunId: string;
  hookIndex: number;
  didExecute: boolean;
  state: "running" | "completed" | "failed";
  outcome?: "success" | "blocked" | "failed" | "cancelled" | "timed_out";
  blockReason?: string;
  startedAt: number;
  endedAt?: number;
  durationMs?: number;
  displayName: string;
  sourceKind: "user" | "plugin" | "project";
  pluginName?: string;
  toolName?: string;
}
```

Constraints:

- `didExecute=true` can derive only from observing `HookRunStarted` for the same `hookRunId`. -
  Terminal-only `HookRunCompleted/HookRunFailed` may still safely settle rows, but must not infer
  `didExecute=true`, nor let that execution trigger the Anchor or enter details. - Admission-only blocked
  executions may complete invocations, but the Renderer excludes them from details and icon counts. - Rows
  carry no `HookExecutionDescriptor.commandDisplay/sourcePath` or raw error/output fields. - Async terminal
  upserts may arrive after turn completion but must not push settled turns back to running. - After CLI
  restart, started-only executions settle as `failed/cancelled`; ordinary task switching must not misjudge
  cancellation. - When edit/retry/rewind deletes a branch, the same turn's Hook rows delete with the authoritative `row.removed`.

## Multi-client boundaries

```text
one CLI projection
      ├─ connection A / desktop-continuous
      └─ connection B / web-remote-replayable

B gap/resync/snapshot  -X->  A continuous cursor
A direct live stream   -X->  B bypasses replayable recovery
```

- Mobile keeps attaching to the desktop window's existing shared Host/runtime, starting no new Agent, Host, or remote
  session. - Hook summaries carry no workspace paths, so no new `workspaceIdentity` key is added; subscription and
  task/session isolation keep reusing the existing attachment's `workspaceIdentity?.trim() || workspacePath` and
  `remoteSessionId`. - Replayable snapshots and rows/range must restore identical Hook summaries; live delta alone is insufficient.

## Cases and pruning

| Case | Setup                                                                                                                                                               | Action                                                                                          | Assertion                                                                                                                                                                                                               |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HK08 | A completed turn actually executed user/project/plugin Hooks                                                                                                        | Hover, then click Anchor                                                                        | Hover shows only "Hooks"; clicking lists event, source, and terminal durations in authoritative order, repeated Hooks unmerged; no runtime, script file names, tool names, or counts; position before the turn boundary |
| HK09 | One invocation contains admission-only blocked, terminal-only, and actually started executions                                                                      | Turn completes                                                                                  | Details count only actually started executions; all admission/terminal-only shows no icon                                                                                                                               |
| HK10 | Completed history Hooks carry runtime turnIds; the same runtime splits into multiple product turns via queue drain; or resume `SessionStart` has no product mapping | Cold reopen; or send the next real prompt after opening history                                 | Hooks belong to the corresponding hydration/product footers by message boundary, with no orphan runtime turns, `session-hooks:*` synthetic turns, or empty containers                                                   |
| HK11 | An interrupted/error/body-less terminal turn actually executed a Hook                                                                                               | Turn settles                                                                                    | The Hook action still shows; assistant-specific copy/feedback/fork are not fabricated                                                                                                                                   |
| HK12 | Desktop live and mobile replayable snapshot/gap                                                                                                                     | Open the same turn's details                                                                    | Safe-summary terminal states match; payloads contain no command/path/stdin/stdout/stderr/tool input                                                                                                                     |
| HK13 | An async Hook reaches terminal state after turn completion                                                                                                          | Receive an upsert with the Popover open or closed                                               | The same execution updates in place; the turn does not re-run and component identity does not reset                                                                                                                     |
| HK14 | A history branch containing Hooks is truncated by edit/retry/rewind                                                                                                 | Apply `row.removed`                                                                             | The Hook action and details disappear with the target turn, never appended to history's end                                                                                                                             |
| HK15 | A Hook footer with 15 actual executions sits near the sticky composer / viewport bottom                                                                             | Scroll the real Anchor into view, click via WebDriver, then scroll the inner list to the bottom | The Popover lies fully within the usable viewport; `ul.scrollHeight > clientHeight` with its own `overflow-y:auto`, and the DOM's last item is visible after scrolling, matching the authoritative order's last item    |
| HK17 | The first input is `/compact` with a client-visible SessionStart Hook configured in the workspace; then send a real prompt                                          | Observe the compact marker turn and the next real turn                                          | The compact maintenance turn renders no Hook Anchor; the SessionStart summary places onto the next real turn's footer; with only `/compact` and no later input, the summary stays pending with no orphan Hook row       |

Explicit pruning:

- No full Cartesian product with the seven Hook events; prompt, tool, and stop/session placements represent them.
- Theme/locale are covered by shared-component and i18n unit tests, without duplicating runtime state-machine E2E.
- local/SSH/WSL/Docker share the desktop continuous projection; SSH serves only as the workspace-isolation representative, without duplicating four UI case sets.
- Mobile validates only replayable recovery and tap interaction, without duplicating Desktop hover cases.
- Trust state, matcher, process/command, and sync/async execution effects remain covered by dedicated Hooks runtime/Trust cases.

## Validation

- contracts/shared: strict schemas reject sensitive fields; continuous/replayable both keep safe summaries. -
  bootstrap: live/cold, resume SessionStart placement, admission-only blocked, async terminal, rewind, and
  maintenance turns (model-only TurnStarted) not hosting SessionStart summaries (HK17). - UI: turn render unit
  extraction, no empty work, Tooltip/Popover, source/state/i18n, body-less terminal states, mobile width, and
  timelineOnly maintenance turns rendering no Hook action (HK17). - E2E: reuse the formal Hooks lifecycle fixture,
  asserting the Anchor, Tooltip, click details, and at least one Hook source. - Visual E2E must first scroll the real
  Anchor into the viewport, then use WebDriver pointer/click; using `HTMLElement.click()` on an invisible trigger and
  treating screenshots as layout-pass evidence is prohibited. After opening, assert both that the Popover rect lies
  within the viewport and that the list definitely overflows with the inner `ul` as scroll container; after scrolling
  to the bottom, verify the last item is visible. - Mechanical gates: `pnpm --filter @pixcode/desktop typecheck:e2e`, `pnpm typecheck`, `pnpm lint`.

## Implementation results (2026-08-19)

- 2026-08-28 HK17 fix: in the Runtime, `runSessionStartHooks` executes before `/compact` input parsing,
  so when the first input is `/compact`, the SessionStart Hook really executes with events carrying the
  compact turnId; the live flush, cold merge attribution, and UI action eligibility layers previously all
  looked only at "the next TurnStarted / turn end + didExecute" without excluding model-only maintenance
  turns, wrongly showing the Hook icon on the compact marker turn. Fix: ProductProjection tracks
  `currentTurnStartedModelOnly`, with flush and direct-attach paths using user-visible real turns as the
  sole settling targets; cold `hookInvocationTurnIds` skips model-only TurnStarted; UI `hasHookActions`
  shares `!timelineOnly` eligibility with copy/feedback/fork. Regression evidence: bootstrap
  `product-projection.test.ts` HK17×2, `cold-event-merge.test.ts` HK17×1, UI
  `v4ConversationTurnGroup.test.ts` HK17×1; E2E `conversation-session-hooks-lifecycle.test.ts` adds an
  HK17 case (first input is /compact). - 2026-08-28 review regression fix: the first direct-attach gate
  indiscriminately blocked all model-only turns' Hooks, causing tool Hooks (PreToolUse etc.) of the three
  model-only real agent turn kinds — background_task / subagent_message / goal continuation — to be
  swallowed by pending, wrongly flushed to the next user turn, forking live and cold attribution.
  Narrowed: the direct-attach gate's maintenance-turn clause applies only to `SessionStart`; tool Hooks
  again attach directly to the original turn by `event.turnId`. Regression evidence:
  `product-projection.test.ts` "HK17 keeps tool Hooks of a model-only real agent turn attached to that
  turn" (PreToolUse stays on turn-bg, never migrating to turn-user). - 2026-08-28 SG-01 added tests:
  abnormal model-only turn terminal states (TurnError non-controlOnly paths not clearing side tables,
  TurnComplete cancelled clearing side tables) behave equivalently across both settling paths — pending
  SessionStart does not leak onto abnormal turns, SessionStart arriving after terminal state does not
  direct-attach to dead turns, and the next real user turn settles both startup and resume pending
  summaries together. Regression evidence: `product-projection.test.ts` "HK17 keeps a pending SessionStart
  summary off an abnormally terminated model-only turn" (it.each ×2). - Registered unfixed defensive gaps
  (not introduced here, not blocking for now): UI `shouldKeepRenderUnit` still keeps whole sections for
  hook-only empty units (pt-14 ghost whitespace), hard to trigger under normal projection after the fix;
  pending SessionStart is silently cleared by `onSessionResumed` on runtime resume (epoch-switch
  semantics; the new epoch regenerates resume SessionStart). - 2026-08-24 review fix: terminal-only
  completed/failed no longer infer "actually executed"; cold merge, when one runtime turn splits into
  multiple product turns via queue drain, freezes Hook invocation attribution by persisted message
  boundaries. HK15's formal Electron independent replay passed 1/1, with 15 executions proving the inner
  `ul` really overflows with `overflow-y:auto` and the authoritative last item visible after scrolling to
  the bottom; artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-20260823-165442-024`. The adjacent
  HK-EF-01 independent re-verification passed 1/1, artifact:
  `packages/desktop/.e2e-artifacts/desktop-e2e-20260823-170301-439`. - 2026-08-21 Popover density tuning:
  keeping `w-80`, font size, and information hierarchy unchanged, title/list/row vertical padding
  tightened to 8px/2px/6px respectively; formal Electron replay passed 4/4, artifact:
  `packages/desktop/.e2e-artifacts/desktop-e2e-20260821-030515-480`, screenshot:
  `/private/tmp/pixcode-hook-turn-summary-compact.png`. - 2026-08-21 per-item durations added after
  sources: running stays blank, terminal states show compact `Nms` / `N.NNs`; targeted UI tests 5/5 and
  formal Electron replay 4/4 passed, artifact:
  `packages/desktop/.e2e-artifacts/desktop-e2e-20260821-032205-891`, screenshot:
  `/private/tmp/pixcode-hook-turn-summary-duration.png`. - Client-safe Hook rows, startup/resume
  SessionStart product-turn placement, cold merge, and continuous/replayable delivery are implemented. -
  The Renderer carries summaries independently via `ConversationTurnRenderUnit.hookInvocations`, outside
  assistant work, "worked" folding, and ChatLoading judgments. - Tooltip and click Popover,
  Chinese/English sources/states, body-less terminal states, pure admission blocked, and async terminal
  open-state retention all have focused tests. - Bootstrap targeted tests: 3 files / 211 tests passed;
  shared/UI targeted tests: 4 files / 94 tests passed. - Formal Desktop Hooks lifecycle replay passed 4/4:
  `packages/desktop/.e2e-artifacts/desktop-e2e-20260819-141042-191`. - 2026-08-20 feedback confirmation:
  earlier dark-theme screenshots came from tests directly clicking DOM triggers outside the viewport, with
  Popover height computed only from `100dvh`, so the panel exceeded the usable interface; those
  screenshots no longer count as visual acceptance passes. Results backfill after HK15 completes with real
  visible-click evidence. - 2026-08-20 boundary-corrected version confirmed: details returned to the
  minimal event + source + anomaly-state set; repeated executions list in order without aggregating to
  `×N`, and runtime, script file names, tool names, and command-derived names no longer show. - 2026-08-20
  cold recovery review fix: the old merge compared runtime turnIds directly with `hydrate-turn-*`, forming
  orphan rows for completed Hooks and leaving SessionStart pending. Now runtime → hydration mapping
  through persisted message anchors precedes ProductProjection; cold/replay focused tests 117/117 and Hook
  projection targeted tests 17/17 passed. - 2026-08-20 per-item version formal Electron replay passed 4/4,
  artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-20260820-055755-608`; visual sampling passed 1/1,
  artifact: `desktop-e2e-20260820-055915-282`, local screenshot:
  `/private/tmp/pixcode-hook-turn-summary-v3.png`. In the 1200×800 viewport, Popover bounds were
  `left=450.0, right=769.7, top=55.9, bottom=375.6`. - 2026-08-20 old aggregated-version re-verification
  record: formal Electron E2E first scrolled the Anchor into the viewport, hovered, then used WebDriver click; in the 1200×800 viewport, Popover bounds were `left=450, right=770, top=55.5, bottom=375.5`. At that time same-kind Hooks aggregated with success-state status/durations removed, full-chain passed 4/4, artifact: `packages/desktop/.e2e-artifacts/desktop-e2e-20260820-050537-413`; visible-path screenshot sampling run: `desktop-e2e-20260820-050654-995`. That artifact continues to prove only Popover viewport boundaries, not visual evidence for the current per-item information layout.
