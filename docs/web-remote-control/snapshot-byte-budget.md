# Web Remote Speedbytes Budget

## Objective

When a cell phone is opened on a big historical task remote, the front screen cannot be blocked by a single super-sized asistant message in full snapshot transfer and JSON Parsing on. The current realization is only the use of the fast-byte budget for the web remote-controlled scene, with the desktop end being fully restored.

## Achieved

- UI Remote Control First Screen Request Carry `messageLimit=10` and `byteBudget=200KB`.
- UI Remote Control Front Screen is not currently carried `toolLimit`. Tool calls to keep the full number of entries and only respond to byte budget cuts for swelling fields, avoiding sabotage of ansistant parts/tool is the original order.
- Service provider cuts tail history by message number, then calculates response JSON Volume.
- If the volume still exceeds the budget, you'll cut ansistant messages. `content` / `thought`, tools are called `input` / `output` / `raw`and `fileChanges` Lee. `beforeContent` / `afterContent`.
- `bodyRefs` Includes field names, full body Hash, full bytes, previews bytes and replayable `refId`.
- The tool returns to the tool object when it is cut by the tool `snapshotRefs`; The file will return to the file snapshot when the file is trimmed `contentRefs`.
- `toolSlice` / `getTaskSnapshotToolCallsSlice()` Retains the service capability, but the current cell phone screen is remote-controlled and does not automatically click the number of slices of the tool bar.
- `raw` Keep when cropping `toolCallId`,`kind`,`title`,`status`,`_meta.claudeCode.toolName`,`_meta.claudeCode.parentToolUseId` Small `backgroundAgent` , and so on, to avoid disrupting the relationship between father and son of the history toolbar.
- I saw it on the phone. `bodyRefs` Displays the Current Preview only and provides the Full Message view button.
- Call after clicking `getTaskSnapshotBody({ refId })` Fills the body of the full text, and the preview content of the local store is replaced by the Hash check.

## Current threshold

- The entire remote screen snapshot target budget: `200KB`. This is a responsive soft budget, with service providers cutting first the most expanding fields; If the remaining structural metadata themselves exceed the budget, the structure fields will not continue to be removed to force them below the budget.
- assistant `content` / `thought`: Preview ceiling is `min(32KB, max(2KB, floor(byteBudget / 3)))`.
- tool `input`: Over `1KB` Post-crop to `256B` Preview.
- tool `output`: Over `4KB` Post-crop to `512B` Preview.
- tool `raw`: Over `2KB` Post-crop to `256B` Sequenced preview while keeping the necessary associated metadata.
- fileChanges `beforeContent` / `afterContent`: Over `8KB` Post-crop to `4KB` Preview.

## Data integrity

- Crop only in responsive snapshot without writing back to local session JSON.
- `refId` Use the persistent message original subscript instead of cropping the post-array subscript, avoiding `messageLimit` The next patch is the wrong message.
- UI keeps previews and allows retrying if the rash does not match or the body does not exist.
- Runn temporary assistant message not generated `bodyRefs`, avoid creating references that cannot be retraced.
- `getTaskSnapshotRef({ refId })` Reread Local JSON, and returns the full value of the tool field or file contents after the check in the Hash to ensure that the cropping does not change the integrity of the data in a lasting way.
- If you re-engineer the tools with slices in the future, `getTaskSnapshotToolCallsSlice({ taskId, messageIndex, startToolIndex, limit })` Reverts the slices according to the original tool range; The current main path depends on a field-level cropping, and not on a tool page break to complete.

## Interactive constraints

- The copy button in the preview state will prompt " copy after loading the full message ", avoiding miscopying the preview text as the full text.
- The old history of "loading up earlier messages" and the single big news of "seeing the whole news" are two separate links: the former adds the number of messages and the latter adds the text. The number of tools called is currently not cut off on the front screen, so there is no independent " View More Tools Call " main path.
