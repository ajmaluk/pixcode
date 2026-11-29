# Candidate pane position

Application to input box `@`,`$`,`#`,`/` Triggered candidate panel (shared) `MentionPanel`).

## Rule

- Lists are only automatically located when the Selected Identity changes. Identity consists of three parts: trigger and query, selected serial number, and the row key of this option.
  - Moves the selected item by top-down key: Positioning, ensuring that the selected item is visible.
  - Re-entry keyword: the selected entry returns to the first entry, the list returns to the beginning.
  - The pre-group load is complete and the first item is replaced by the first of the new group: locate the first item and show its grouping title.
- Candidate data refreshed but the identity of the selected item remains unchanged (e.g., the change in the background task status triggers) `state:projects`): Do not change the scroll position. The user turns the wheel over to the middle and then updates it and stops there.
- (a) Document and task group updates in the same query continue to display the previous successful result and replace the new result as a whole; Do not pick up position during refreshing. Displays the place where you load the first load, change the query, and leave the place on the load after an error.

## Receiving and Inspection

`packages/desktop/test/e2e/ui-shell/composer/chat-input-mention-navigation.test.ts` "Keeps the world class position when candidates recresh" for example:

1. Place 40 prefix files, enter `@prefix` Get a long list.
2. Real roller to the middle; Use it. `.pixcodeignore` Remove the last file (discrepancies before refreshing results), broadcast through Host `state:projects`.
3. Until the list is missing this entry (proves that the new results have been replaced), it is asserted that the rolling position is unchanged and that it is not loaded.
4. If you press 15 times, each selection is in the eye.
5. Scrolls back to the middle and adds input, and the list returns to the beginning and the first item is visible.
6. Change to only input `@`, the first group headings and the first item of the group are loaded in the window when the group is completed.

## Background

Feedback ZCT-2122356778527907840(3.18.2): The list after the wheel has been turned to the middle is drawn back to the beginning. There's two roots: the panel once. `virtualRows` Roll back the selected entry in exchange for reference; Documentation, task grouping in `state:projects` First emptys the refreshing to load the position, and the list collapses to height.
