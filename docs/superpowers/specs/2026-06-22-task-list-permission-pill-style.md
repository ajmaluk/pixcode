# Task List Permission Pill Style

## Background

Normal TaskList is used for "waiting confirmation" status `Badge` Component Rendering. Default is `rounded-full` pill. Grouped task row using handwritten in the same state `span rounded-sm`, which leads to a difference of vision between the same task state and the different list view.

## Objective

- Grouped task row reused `Badge` Component.
- Keeps the successful color semantics and hides the behaviour.
- Do not change the logic of tab selection, drag, archive, status judgement.

## Compatibility constraints

- Desktop sidebar, global grouped task view, light/dark theme uses a consistent bill style.
- Only adjust the look of the UI label, not change PixCode Message streaming.
