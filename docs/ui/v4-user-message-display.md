# V4 User Message Display

V4 conversion `userInput` Row, continue with authority. `text` And attachments are data sources, reading bubbles is responsible for restoring old versions `UserMessage` is the semantic of the presentation. Displays the status of local UI in renderer, without writing to review snapshot, without changing the listtop continuous or mobile replayable link.

## Texts and Structured References

- In the text, mention markdown is returned to skill, session, file/directory(b) The labels of subagent and command; Internal path or session target is not displayed directly.
- Send-entry confirmed goal control query start in read-only text `/goal` / `/target` Render as with Goal icon but not with `/` It's... `goal` / `target` Labels; Text with the same name that degrades to normal prompt remains as it is.
- Always use original for copying and editing (composer edits) `userInput.text`, cannot copy or backfill flattening displays.
- Attachments, Web integration subject and review selection chip are located outside the folding area of the body, and remain fully visible when the text is collected.

## Long Text Collapse

- The user body default maximum visible height is `120px`; Do not display mask and control buttons when the actual contents are not spilled.
- `scrollHeight > 121px` enters the active state. Use the bottom to remove the state and show the extension button in the bottom of the bubble.
- Expand body height to complete measured `scrollHeight`, button switch to close; Click Again to Restore `120px`.
- High Transition To `300ms`, while complying `prefers-reduced-motion`.
- Reset text changes to collect the state and remeasure to avoid the re-use of virtual time lines and then follow the spread of the previous message.
- Use `ResizeObserver` Overwrite window width, font and mention/file icon layout changes; The measurements are passed. `requestAnimationFrame` Merge, unmounting must clean up observer and RAF.
- Desktopends use the same folding syntax as mobile phones for remote control. Touch screen-end buttons are general dots, not dependent on the hover.
