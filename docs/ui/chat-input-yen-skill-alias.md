# Chat Input Yen Skill Alias

## Background

Chat input box `$` Trigger the skillment. In the Chinese and Japanese input environments, users may be easier to enter `¥` Or full angle. `￥`, could not call up the skill panel.

## Objective

- Users enter in chat input box `¥` or `￥` ♪ When they're as ♪ `$` . The trigger aliases call up the skill panel.
- Alias only affect trigger recognition semantics, not rewriting user hand-written characters before entering the editor `$`.
- Reuse existing candidate after selection `$` Skill mention token inserts and sends resolution logic.
- The behaviour is consistent with the desktop end, local Web and remote mobile phone input box.

## Boundary

- Trigger Ripper Identification `¥` / `￥`, and put them together. `$` Skill trigger branch.
- Do not add separate `¥` Trigger type, no new standalone panel, no changes `$` Candidate sources.
- Do not modify the protocol and angent resolution layer; Could not initialise Bonobo `$skill` Semantics.

## Compatibility

- Logical in `packages/ui` , the desktop end, local Web and cell phone remote override the same input component and panel logic.
- Not involved. `@pixcode/protocol`, without prejudice, continuous/replayable Real-time stream, remote snapshot or task command queue.
- `$` The original input, matching, filtering and input-insert behaviour remains unchanged.

## Receiving and Inspection

- Input `¥` Then, press `$` Query skill panel opens the skill panel.
- Input `￥code` Then, press `$code` Filter the skill candidate.
- I am not sure if I am going to be able to do this. `¥code` / `￥code` Replaced with existing skillment token, markdown `$skill`.
- I won't lose at the user. `¥` And the moment the editor's content is changed to `$`.
- Original `,` At the beginning of the full text, combine as `/` The conduct remains unchanged.
