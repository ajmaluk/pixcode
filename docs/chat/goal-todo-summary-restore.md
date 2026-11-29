# Goal Todo summary restore and flicker fix

Recorded: 2026-06-10

## Background

After a historical goal task is restored and a new message is sent, the summary panel may briefly display the current 5 todos as more than 20 historical todos. Field logs show that at restore time the session store's current todos were still 5, but after the new message was sent, the snapshot-merge stage produced a local streaming assistant with `goalIteration=none`, and the ordinary todo summary flattened all `session` todoGroups into one list.

## State sources

- `session_target` is the goal's authoritative persistent state.
- `todo` is the authoritative persistent state of the current session's short-term todo list; `TodoWrite` replaces that list wholesale.
- `todoGroups` is not independent persistent state; it is projected at snapshot-read time from historical messages, the current todos, the current goal target, and the verification timeline.

The UI therefore must not treat multiple `session` todoGroups as an accumulated result of "the current todo list".

## Design

The summary panel's ordinary todo fallback shows only the newest `session` todoGroup:

- When a live/runtime `plan` exists, `plan` continues to take display precedence.
- Without a `plan`, the newest `source: "session"` group is chosen from `todoGroups`.
- All session groups are no longer expanded with `flatMap`, avoiding inflation into an accumulated list when historical TodoWrites temporarily lose their goal-target change or restore boundary.

Snapshot metadata backfill must support index misalignment caused by UI-only timeline messages:

- When the current message and the snapshot message share index and role, backfill continues along the original path.
- If the current list contains UI-only messages such as synthetic timeline entries, alignment follows the visible order of non-timeline messages.
- Backfill still fills only display metadata and more complete snapshot fields; it does not change the replayable/continuous transport boundary.

## Boundaries

- The `todo` / `session_target` table structures are not modified.
- No protocol fields are added.
- Goal iteration grouping results are not persisted.
- Desktop `desktop-continuous` continues to keep the direct streaming main path.
- Phone `web-remote-replayable` is still restored by snapshot/gap semantics and does not bypass the replayable boundary.
