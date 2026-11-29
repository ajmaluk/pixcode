# Treemapping

Treemapping is the map of the current wheel tool call file activity on the right side of Side Pane. It's from the active message of the current task `toolCalls` Derivative data, do not consume Git Pane, Git status or Git diff.

## Data and fields of action

- Side Pane `+` menu opens the current wheel.
- Assistant message/Treemapping button to the right opens the wheel snapshot.
- v1 for single rounds only; No cross-cycle accumulation.
- V1 Yes. `bash/shell/exec` Consumption only structured `changes` / path / diff mettadata, without guessing paths from a normal stdout or complex command string.

## Visual rules

- The directory is a neutral embedded frame, with only tiers, aggregate diff and directories views; Reference Subtree Aggregation of Directory Area `diffCount`.
- The file is a leaf frame: green new, yellow modified, red deleted, blue viewed only.
- File size is mainly from `diffCount = added + removed`.
- No diff changes use the minimum change weight, only see the smaller weights used.
- The deletion of a document would preserve a red historical leaf, even if the true document no longer existed.

## Activity consolidation

The same document shows only one box in the cycle and the flow of events is kept in the details area. Status priority is:

1. deleted
2. created
3. modified
4. viewed

A new and changed version still shows green and adds diff; View changes to display by changing colour and keep the views.
