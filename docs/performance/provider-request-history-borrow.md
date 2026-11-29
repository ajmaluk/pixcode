# Provider Before requesting historical reading performance

## Background

Agent Runtime read the same number of times before sending each model step `MessageHistory`. When history is longer, if every single reading point passes, `toRuntimeEntries()` deep copy of all intesty, which distributes messages, links block and metadata objects over and over again; Provider program to make a full, deep copy and further zoom in on the sync CPU with GC costs.

This time, only historical readings and provider productions within Runtme are recorded, without changing the message order, microcompact results, carche control, durable format, protocol or UI behavior.

## Title contracts

`MessageHistory` Yes. Agent Runtme is the only authority in the history of information. Anentry is used as a non-variable value after writing history; Add entry, whole replace, or only modify entry if you need to change history copy-on-write, it's forbidden to modify the loan entry/message/content.

History offers three different life-cycle modes of reading:

| Reading Method                        | Cost                 | Scope of application                                                          | Contracts                                                                                                               |
| ------------------------------------- | -------------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `borrowReadOnlyRuntimeEntries()`      | O(1)                 | Sync, Instant Read Only                                                       | Directly back to the current authorities; Callers are not allowed to write, nor are they held across a different border |
| `[...borrowReadOnlyRuntimeEntries()]` | O(n) Pointer Copy    | Step-by-Step Task or Compact Border that requires a fixed assembly of members | (a) Fixed the members of the array at the time; entry still shares unchangeable references                              |
| `toRuntimeEntries()`                  | O(n) Content cloning | Need for variable independent copies or external defensive snapshots          | The caller can modify the return value without contaminating history                                                    |

Could not close temporary folder:%s Runtime can obtain authoritative arrays at each instant reading point by calling Borrow. ♪ Only clear-cut ♪ `await` Only once at that reading point do you have to keep the code of the boundary at the time of the movement.

## Organisation

```text
same model step

microcompact
  borrow current history A
  -> projection read only
  -> If cleaning tool result, replaceMessages with new entry/message

reminder judgment
  borrow current history B # Re-fetch, do not reuse A
  -> possibly addAttachment

final provider projection
  borrow current history C
  -> Only use [...C, update] to create the request array if there is memory update.
  -> reorder / system projection # Do not change the input entry
  -> render clone message # Unique content clone boundary for each projection
  -> media/cache-control/request
```

Backstage memory anent and active company gathers members as they continue to use the schedule as follow-up step, so they make light-scenes at the entrance. After the lightshot, even `MessageHistory` An application or replace does not change the selected intesty collection.

These two shallow snapshots only fix the boundaries of the members of the array, and they don't freeze deep. entry/message/content:

- Project Memory Extraction/Dream Could be consumed after the schedule with other turn, compact or rewind `providerEntries`. Lightshots of arrays during scheduling are responsible for excluding future additional messages and for the actual construction of the Memoory projecter request, which is then cloned by render message/content.
- Active Compact will continue to take different steps, such as petitioning, retrying and durability `activeEntries`. Self-determination, processer render and eventually `replaceMessages` Separate cloning of their own required data.
- Both links depend on the same non-variable constraint: entry enters `MessageHistory` And then it's forbidden to modify it. entry/message/content; Subsequent changes can only be made by append, by replacement or by modifying anentry copy-on-write Done. Violation of this restriction will allow the movement of the movement to be observed by a step-by-step snapshot.
- If there is a real need to allow historical in situ changes in the future, it is necessary to restore the element-level defensive cloning at the time of dispatch or to introduce an equivalent non-variable snapshot mechanism and not to continue with the current light-ray contract.

## Projection Copy Border

- attachment reorder, mid-conversation System protection and legacy reminder moves only re-reference or create composite entry, and cannot modify input entry.
- `renderProjectedEntryToModelMessage` Create an independent message for every actual request message/content Isolate after Media, cache-control And sequencing.
- returns read-only input directly if microcompact does not trigger; Triggers are followed by a shallow copy of the array and creates a new entry and a new message only for the cleaned tool result.
- `toRuntimeEntries()` Keep the original defensive deep-copy synonym, not as a regular reading-only inside Runtme. API Use.

## Complexity and Borders

After optimization, history reading itself is O(1), member snapshots across the differential boundary are copied with O(n) pointer, and the content cloning of O(n) remains essential. Microcompact checks and final requests require one render each, but do not repeat clones before each render; The same model step no longer reads the entire history of repeated cloning for each reminder.

This does not process token estimates, context usage stringing, SQLite cold recovery or `ModelRequest` (a) Event load; These costs need to be measured independently and cannot be inferred from the current change that they have disappeared.

## Authentication

- First, a single test locks the defensive line, protocol protection and non-polluting input behaviour.
- borrow API Read authoritative values again after a single check of append, replacement old borrow is no longer an authoritative array, and defensive clone can still be independently modified.
- copy-on-write Single-scale coverage only replaces references for cleared tool entry, and other entrys are shared.
- Targeted testing, `pnpm typecheck` and `pnpm lint` It must be adopted.
- Optimizing the time-consuming nature of pre- and post-transmittances using long history benchmarks; Benchmarks are used only as performance evidence and not as cross-machine hard-code product thresholds.
