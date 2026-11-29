# Edit Redeal with Fork without the current model of Composer

Status: needs-triage

2026-10-17 Batch E2E Recording during transfer. As requested by users, this round is maintained only E2E, business logic is not changed.

- Specifications:[N03/N04](../../conversation-session-case-catalog.md).
- Revert: Finish a flash reply, switch to pro, edit redeal or fork; The request and the sub-meeting are still in the flash and the specification requires the current selection. Similar examples of the history of tools have been reproduced.
- GEN:[SessionPane](../../../packages/ui/src/v4/SessionPane.tsx) It's... `handleEdit/handleFork` The current model selection is not passed, using the original session configuration.
- Return:[General history](../../../packages/desktop/test/e2e/conversation-session/models/manual-review/pending/conversation-session-model-switch-edit-fork.test.ts),[Tool History](../../../packages/desktop/test/e2e/conversation-session/models/manual-review/pending/conversation-session-model-switch-tool-edit-fork.test.ts). The reservation fails.
- Evidence:`packages/desktop/.e2e-artifacts/pending-promotion-recheck-final-1-8-20261016-02001f1247/` Same as `1-10`, with real requests and failed videos.

Acceptance and acceptance: two entry points with the current selection, model, think slot and Provider (a) The declaration of identity is adopted; No rewriting of the expected old model.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-910-pending-20261019` Use flash instead of pro when history edits again. Tool History `extra-a-911` The tool detects and edits the same returns flash; This document, the Fork sub-section, stops in advance of the configuration of the model, asserts that the request for Fork has not been fulfilled and that it cannot be counted as the current round of Fork independently.
