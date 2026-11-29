# CUA permission error passthrough and recovery contract

- Date: 2026-08-25
- Status: implemented, awaiting MR review
- Related: producer `pixcode-cua` !576, consumer PixCode !2315

## Decision

PixCode no longer consumes or generates `CUA_PERMISSION_REQUIRED`. CUA Helper/Broker failures enter the model and ToolCallRow as ordinary MCP
tool errors; after reading the accurate error, the model itself decides whether to call the read-only `request_access`, reactivate the
app, or re-observe. Ordinary errors themselves still have no UI side effects; only a live `request_access` structured permission snapshot that has passed official-CUA authority validation can trigger the independent Host confirmation flow.

## Root cause

```text
permission_denied
  -> producer guesses it is macOS TCC
  -> MCP structuredContent flattened to text
  -> Renderer includes("CUA_PERMISSION_REQUIRED")
  -> automatically requests Accessibility + Screen Recording
```

`permission_denied` simultaneously carries different failures: TCC, foreground policy, Windows UIPI, Linux input, invalid native
capabilities, and more. Continuing to subdivide and cross-check across layers would introduce a new state machine yet still could not prove a real permission gap from a generic error code.
Deleting automatic classification is therefore more reliable than continuing to narrow the classification.

## New path

```text
Helper/Broker original error
        |
        v
ordinary MCP error + original message + delivery evidence
        |
        +--> ordinary ToolCallRow / continuous / cold replay
        |
        v
model chooses request_access / activate / re-observe / stop

official live request_access typed metadata
        |
        v
desktop-continuous local Host rechecks fresh status
        |
        v
PixCode confirmation -> existing permission onboarding
```

## Invariants

- The producer does not return `CUA_PERMISSION_REQUIRED`, and the consumer does not scan for that string.
- The Renderer does not automatically open a confirmation dialog, system settings, or permission onboarding because of a tool error.
- The settings page and Composer status entries remain. Beyond that, a local macOS `desktop-continuous` official
  `request_access` live result with a definite permission gap may first show the PixCode confirmation dialog; system settings must not open before user confirmation.
- `request_access` stays read-only; it does not prompt for system permissions and does not create a new Helper.
- `request_access` text parsing serves only Tool Card display and cannot become a behavior trigger. Triggering must come from
  producer namespaced `_meta`, official authority, and a strict runtime schema.
- When `action_sent=true` or `request_delivery_state=possibly_sent`, the original action must not be replayed automatically.
- `broker_unavailable` continues to use `CUA_NOT_READY`, because it expresses transport readiness and retry safety and
  does not belong to permission inference.
- Desktop continuous and mobile replayable display the same ordinary failure facts; live permission observation
  exists only on local desktop continuous, and mobile does not receive that event or start an independent Helper.
- Old strings in historical transcripts are displayed only as ordinary text and cannot re-trigger side effects.
- After authorization returns, only the Helper is restored and permissions refreshed; no task command, continuation, or automatic tool replay is sent.

## Coverage

- Producer unit + stdio MCP: both TCC-shaped and non-TCC `permission_denied` are returned unchanged.
- Producer fault: `possibly_sent` is preserved and dispatch is not repeated.
- Consumer unit: Root/ToolCallRow carry no permission gate, and old error text has no side effects.
- Consumer live observation: only official `request_access` legal metadata triggers; third-party same-name tools,
  malformed metadata, and snapshot/recovery/mobile/remote all have no side effects.
- Conversation replay: failed ToolCallRow, subsequent assistant content, and cold restore are consistent.
- Package: a new package with the same semver but a different buildId replaces the old Helper.
- Real model: Kimi K3 is used throughout, and the app's final state is verified by an independent oracle.

Current deterministic replay artifact:
`packages/desktop/.e2e-artifacts/desktop-e2e-20260824-194204-941`. That artifact proves an ordinary MCP error containing historical
`CUA_PERMISSION_REQUIRED` text generates only one failed tool row, live/cold restore
are consistent, and no automatic permission dialog appears; it does not replace the Kimi K3 real-model gate.
