# Code Comment Viewer

The code view panel supports the addition of local content to the line range to serve as an interactive entry to the context capability of the follow-up dialogue.

## Interactive Scope

- Displays the addition of a command button when you have a row number bar.
- Shows the light tooltip on the right side of the button when the desktop-end hoover / focus adds the commission button, prompting to support click or drag; The end of the cell phone does not depend on the hover, clicking still goes directly into the comment input.
- Click on the button to add a comment for a single line; Press and drag other lines to choose the continuous range.
- (a) Opens the input box for the session at the end of the range after unzipped drag; The document text is unfilled, and the direct submission only uses the code range as the context of the session.
- When submitted, the document preview is shown at the end of the corresponding range; Deleting the preview does not modify the source file.
- After submitting, the session will be displayed as a aggregation chip at the top of the chat input box, in the same form as the normal attachment.
- Synchronizes the local preview in code viewer when removing the session chip from the chat input box.
- Adds a session from another item to the current dialogue box; The attachment will keep the source. `workspacePath` / `workspaceIdentity` and complete file path.
- When you close a file tab and open the same workspace+ file path, you will restore the unsubmitted/removed submission preview from the preview store in the renderer.

## Achieving borders

- The current phase completes the interactive, local previews in the code viewer, and the display of the command attachments to the top and user message.
- Could not close temporary folder:%s
- (a) Comment preview is kept only during the current renderer life cycle; Do not restore after refreshing the window or restarting the application.
- Resume when sending prompt `codeCommentContext` , and then click the PHP tool, and then click the PHP tool. Cross-project decision using the workspace information for preview clean-up without using the current workspace filter.
- Adding a command button to continue using `@pierre/diffs` Built-in `onGutterUtilityClick`, tooltip only passes through Shadow DOM Internal unsafeCSS and `title` / `aria-label` Enhance, do not switch to custom `renderGutterUtility`, avoid stalling the multi-line range.

## Layout Description

The normal code line uses the line numbers and code columns of the parent grid. The input box/preview needs to be fixed in a visual area at a lateral scroll and therefore uses the inside grid of sticky; Internal grid content bar starts by reading the left alignment of the real code cell in parent grid, avoiding the error caused by changes in the number of line numbers.
