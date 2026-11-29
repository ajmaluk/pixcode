# Whiteboard

The right shared pane adds a `Whiteboard` tab, using the same side pane tabs as Browser, Review, and Treemapping.

## Behavior

- When a new whiteboard is created, it is isolated by the current workspace, with the workspace key using `workspaceIdentity?.trim() || workspacePath`.
- The default name is generated according to the current language, for example `Whiteboard 1`, and does not repeat within the same workspace.
- Whiteboard content is saved as stroke data, including tool, color, thickness, and points; closing the tab does not delete the whiteboard.
- The chat input `@` panel displays the current workspace's whiteboards. Only when the user selects a whiteboard are the current strokes exported as PNG and added to the composer as an existing `image` attachment.
- The whiteboard pane toolbar provides an "Add to conversation" button; clicking it exports the current whiteboard as PNG and adds it to the current chat input attachment area. The button only initiates an in-UI event, while the real export, attachment limit validation, draft, and focus restoration are still handled uniformly by the composer.

## Boundaries

- The whiteboard is a UI-layer capability and does not add Agent runtime, relay, main process, or server state.
- Image sending reuses the existing `PixCodePromptAttachment.kind === "image"` path; when the Agent does not support images, existing error handling is followed.
- Web remote control and desktop both use the same composer attachment flow, without changing the task stream boundaries of desktop continuous and web remote replayable.
