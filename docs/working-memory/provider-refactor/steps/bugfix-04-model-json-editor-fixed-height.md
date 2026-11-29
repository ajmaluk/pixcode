# Bugfix 04: Model JSON editor fixed altitude

> State: Finished

## The Problem

In Model configuration dialogues, level Option Spec and Reasoning Mapping are used to reason using multiple lines of JSON text. The `Textarea` default is `field-sizing-content`, so Personal values are empty, and when Effective JSON is displayed as a placeholder, the input box automatically increases with multiple rows of placeholders. Longer Mapping will increase the overall size of the dialog and make JSON look like plain text scattered across the page.

## Targeted behavior

- The three JSON configurations continue to use native editable `Textarea` without introducing a second set of JSON states or editor dependencies;
- JSON text boxes use a unified fixed height, without changing the number of rows in the value or placeholder;
- JSON rolls longitudinally inside the text box beyond the height, and the dialog itself is only responsible for rolling between fields;
- When Personal is empty, Effective JSON is displayed only as a placeholder, not as a personal overlay.
- Keep the same width of type, JSON tag, keyboard edit, theme and desktop/web sharing behavior.

## Roots and Repair

Root is not Config or Overlay, `JsonSlotEditor` settings only the minimum height and dragable resize, and does not cover the content of shared `Textarea` adaptive size.

Repair was completed within the visual boundaries of `JsonSlotEditor`: covered as `field-sizing-fixed`, with fixed height, close manual resize, and enabled rolling inside. The JSON analysis, Draft, Effective Preview or savemantics cannot be modified.

## Acceptance

- The long JSON value and long Effective placeholder do not change the text box height.
- The three JSON text boxes are aligned in height;
- The text box has a clear input boundary and can roll inside when content is overflowing.
- save and restoredefault behaviour remain unchanged;
- The UI single-test, typecheck and lint pass.

## Implementing the results

- `JsonSlotEditor` has been unified using fixed height and internal vertical rolling, long value/placeholder no longer high dialogues;
- Three JSON fieldcontinue replicates the same editor without changing the rare Personal Overlay, Effective placeholder or restoredefaultsemantics;
- The directional test specifies the assert `field-sizing-fixed`, fixed altitude and `resize-none`; the corresponding implementation submits as `39cb217ca3`.
