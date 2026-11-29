# Historical Diagnosis: "Handled" Abnormally Appears at the Hook's Original Position (Fixed)

> Status: **Fixed** (2026-08-20); this document retains the pre-fix root cause and current landing point to avoid duplicate fixes
> Related: workspace hook trust v2 (squash `59c750020f0`); leftover issue after hook session UI deletion

## Phenomenon

After HookTrust's in-session UI was deleted, an isolated "Handled" collapse header appeared where hook execution originally appeared (in the session flow), with no content when expanded. It should not appear.

## Pre-Fix Root-Cause Chain

```
CLI core (apps/pixcode-cli/packages/core/src/hooks/)
  configured-runner.ts: workspace hook sourceKind="project"
  display-metadata.ts: clientVisible = sourceKind !== "internal" ⇒ true
  runner.ts soft gate: untrusted hooks do not execute, but emit a HookRunBlocked event
    (durationMs:0, outcome:"blocked"; successfully executed hooks emit Started/Completed)
        │
        ▼
Bootstrap projection (apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol-v4/product-projection.ts,
onHookRunLifecycle)
  onHookRunLifecycle: HookRunBlocked/Completed ⇒ hookInvocation row
  (state:"completed", row.appended into session rows)
  ⚠ This is a data path reserved for future hook UI adaptation and works by design
        │
        ▼
UI grouping (packages/ui/src/v4/conversationTurnWorkSegments.ts:73)
  isAssistantWorkRow = kind !== "turnHeader" && kind !== "userInput"
  ⇒ hookInvocation rows are counted into workRows
        │
        ▼
UI rendering
  ConversationRowView has no hookInvocation rendering branch (hook UI deleted) ⇒ row is invisible
  resolveConversationTurnWorkStatus: workRows.length > 0 ⇒ hasWork=true
  ⇒ empty-content collapse segment ⇒ fallback copy "Handled" (chat.history.worked,
    packages/ui/src/v4/ConversationTurnGroup.tsx:413)
```

## Historical Characterization

The protocol layer (`workspace/hooks/trustGrant`, hookInvocation row schema, projection) all works by design; **the projection layer never deleted this data type**—the `hookInvocation` row is a path reserved for future hook UI adaptation. That version of hook execution-status UI at the time (`HookInvocationRow.tsx` / `ToolHookInvocationGroup.tsx` / `hookInvocationPresentation.ts`, etc.) existed only on the `origin/feat/desktop-hook-execution-status` branch (not approved in review), with no Renderer consumer. The problem was: projection kept producing `hookInvocation` rows, UI had no rendering branch (rows invisible), but the grouping layer's `isAssistantWorkRow` allowlist was not synchronized—the three together caused invisible rows to still participate in work counting and segmentation, producing content-free "Handled" segments. Both successfully executed hooks and hooks blocked by the soft gate trigger this (not only blocked).

## Current Fix Status

```text
HookInvocationRow
  ├─ does not enter assistant work / flow items / "Handled" collapse
  └─ ConversationTurnRenderUnit.hookInvocations
       -> ConversationHookDetailsAction
       -> turn footer Anchor + read-only details Popover
```

- `conversationTurnWorkSegments.ts` and `conversationTurnFlowItems.ts` now exclude `hookInvocation`, so it no longer participates in work counting or generates empty collapse segments.
- `ConversationHookDetailsAction` has become the Renderer consumer: it shows the turn footer Anchor only when a client-visible execution with `didExecute=true` exists.
- Admission-only `HookRunBlocked` is not shown as "has run"; actual started executions still retain a safe summary, and desktop/web reuse the same Renderer path.
- Focused tests cover hook-only turns with no empty work, work statistics in mixed turns, Hook actions in terminal states without body text, and the details Popover.

See the current fact spec in `docs/chat/conversation-hook-turn-summary.md`. The historical `session-hooks:<sessionId>` synthetic turn is prohibited; startup/resume SessionStart is assigned to the next authoritative real product turn.
