# Slash Command Leading Dunhao Alias

## Background

Under the Chinese input method, the user wants to enter first in the chat input box `/` When slash command is called up, the Chineseton may be called. `,`. If you just put... `,` The inclusion of a slash command match expands the command to resolve the boundary and can easily affect normal Chinese point entry.

## Objective

- Handle first characters lost by hand only in chat input boxes `,`.
- ♪ When ♪ `,` Replace the first character of the full input box immediately with ASCII `/`.
- Reuse existing after replacement `/` slash code panel, filter, document insert and send resolution logic.
- Do not replace the doton in the body with a global replacement, and do not process paste or prefilling of the application.

## Boundary

- Handle Browser Only `beforeinput` Lee. `inputType === "insertText"` and `data === ","` True input.
- Cursor does not replace at the beginning of the entire editor, e.g. `Hello,` Keep it as it is.
- Paste `,goal`, historical drafts are restored, external prefills are not replaced.
- Matching and execution of slash code is still only a recognition standard `/`, this function is only corrected once before entering into the editor.

## Compatibility

- Logical in `packages/ui` , the desktop end, the local Web and the cell phone remotely override the same input component.
- Do Not Modify `@pixcode/protocol`, without prejudice to ant, session, continuous/replayable Word stream or remote control.

## Receiving and Inspection

- Empty input frame loses `,` , the input becomes `/` And naturally, slash code panel.
- Cursor has been lost at the beginning of existing content `,` , the first character is corrected to `/`.
- The cursor is not lost when the whole text begins `,` Won't be replaced.
- Paste or Program Writing `,goal` Won't be replaced.
- Original `/` The slash code remained unchanged.
