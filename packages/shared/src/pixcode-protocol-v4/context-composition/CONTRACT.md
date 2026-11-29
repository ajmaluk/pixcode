# context-composition

Let the consumer outside the App (the first one is the extension process) read "how much each part accounts for in the current model request": category, item name and size, without giving the text. See `apps/pixcode-cli/docs/design/v2/model/context-composition.md` for the full specification.

This module consists of four parts:

- This directory `contract.ts`: Line format schema and pure functions (thin category → projection of donut thick category).
- CLI `core/src/runtime/context-composition/`: Classify pure functions, request composition status, draft preview.
- CLI `bootstrap/src/pixcode-protocol/context-composition/`: Revision tracker handling with `v4/conversation/contextComposition`.
- `packages/services/src/pixcode-agent/contextCompositionClient.ts`: App side query, change notification and model request indicator notification.

Invariants:

- A decomposition: the `contextUsageBreakdown` of the ring comes from the same classification as the query result, and the coarse category is only obtained by the projection of `contextCompositionUsageSource`; the 7-value enumeration of the ring does not expand.
- Only name and size are given: the entry name can be up to 200 characters, and each category can have up to 50 entries. Categories with a value of 0 are not returned.
- The only owner of the revision number is the CLI protocol layer tracker; multiple changes in the same session and the same event loop are merged into one notification without a timer.
- Rehearsals have no side effects: no logging, no history writing, no requests, no drafts turning into persistent sessions.
- existing-only: Query does not cold start CLI for session or restore session; method-not-found of old CLI is treated as `null` on App side.
- Evolution: The line format is strict; adding new fields or categories will cause the old App to fail to parse, and new methods or capabilities must be created.
