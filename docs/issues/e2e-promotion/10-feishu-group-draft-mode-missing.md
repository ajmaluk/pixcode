# Flying Book Group Draft cannot set permission mode

Status: needs-triage

2026-10-17 Turning back and release confirmation. Only business deficiencies are recorded in accordance with user requirements and business performance is not modified.

- Example:`packages/desktop/test/e2e/bots/channels/manual-review/pending/feishu-group-runtime.test.ts`.
- Recurring: sent by authorized group members `/new` Send again `/mode yolo`, and then send a normal assignment.
- Actual: Command reply "No pattern found."; Saved `draftOptions` Nothing. `mode`, the new task permission mode is `build` Expected `yolo`.
- GEN:`packages/services/src/bots/botsService.ts` It's... `listDraftConfigOptions` Only return `thought_level`; Group draft `mode.set` Still parses the mode from this list, so no valid mode can be found. The fixed mode of private conversation does not apply to this group entrance.
- Operation evidence:`pending-promotion-repair-boundary-final-1-2-20261016-02001f1247` Medium `E2E_GROUP_MODE_RESULT` Logs and subsequent claims of competence for the real task.
- Specifications:[Flying Book Group Collaboration](../../bots-feishu-group-collaboration.md). Retaining the true command and the true mission assertion does not circumvent errors by writing the draft directly.

```mermaid
flowchart LR
  A[group /new] --> B[group /mode yolo]
  B --> C [Draft configuration list only has thinking gear]
  C --> D[reply pattern not found]
  D --> E[New tasks use the default build]
```

(a) Receiving and inspection: the legal model of the draft group order to keep the selected mode and use it for the next task; Illegal patterns continue to be rejected, and private conversations about fixed patterns of boundaries remain unchanged.

## 2026-10-20 Rerun Evidence (staging 52cd1bc1d3)

`pending-resume-52cd-extra-a-900-pending-20261019` It's... `E2E_GROUP_MODE_RESULT` Record again. `/mode yolo` Reply "Model not found. "The draft does not have a mode; The next real task is to build, which was supposed to be yolo. The reservation failed and the draft was not directly rewritten.
