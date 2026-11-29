# AsskUserQuestion Showcasing pop-up window for moving-end questions

## Background

AskUserQuestion / exclusionary panel head to keep close to text that used to cut off a single line and to go to the bottom of the top of the panel. This method allows you to look at the whole content at the end of the desktop, but moving Web remote control does not have the hold, and the user will feel directly that the " problem shows incompleteness ".

There is a further problem of inadequate visual height on the moving end: long questions and multiple options will take up a large part of the screen, and when users need to view the context temporarily, they cannot close the blocking window only by submitting or ignoring it.

## Programme

- Panel problem area adopted `<tag> <question>` Order: Tag in front, question immediately behind.
- Desktopside questions do not cut off single lines, and the entire text file must be displayed automatically in a different line.
- Move long question default limit to 4 rows and provide the "Room up problem/ close up problem" button; This is an extension that allows full reading of the topic.
- The mobile end window provides the "Folding problem window / Expand problem window" button. Only the compact summary line, question number and extension button will be kept after folding, and options and bottom actions will be hidden, allowing users to view the context.
- The overall fold affects only the current client UI status, does not respond, does not cancel, does not modify AsskUserQuestion requests; Users restart and continue to use the original options and drafts.
- Question File Use `leading-6`, ensures sufficient line spacing after long problem change; The answer to the question remains compact.
- The question text remains original `title`, as a supplement to desktop-end copy/hover, but not as the only complete reading path.
- Long Header can still be displayed at the top with a hard-line Badge to avoid squeezing over the page control.
- The option file is displayed in natural reading order: the title is in front and the description follows. The file area does not use flex layout to avoid the title and description being dispersed to a location that does not fit the reading order.
- This capacity does not change the AsskUserQuestion protocol, answer content, task stream or remote replayable/desktop Continuous syntax.

## Receiving and Inspection

- Long questions can be read in full without having to have a full view on the end of the desktop; The mobile end can be read in its entirety through the Enlarged Question.
- tag with question in order, Question not used `truncate`.
- Question Use `leading-6`, the option title and option description are not affected by the question line spacing adjustment.
- Turn page controls are not squeezed by long questions.
- option title and description are displayed in the same text stream, and the description follows the title and lines automatically.
- The mobile side can fold the entire bullet window and re-open it in the folded summary without affecting the task stream or the draft answer.
- SSR Visible text and text with complete questions in output `title` Properties, avoid subsequent return.
