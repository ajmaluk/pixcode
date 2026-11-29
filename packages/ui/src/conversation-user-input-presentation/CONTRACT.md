# User message text combination

The module exposes the existing `v4/ConversationUserInputBubble.tsx` entry and combines the user text, channel mention, attachment prompt and endnote into the same display bubble.
The formal message and ready state reuse the same component; the caller holds the message, attachment, and line status, and the component does not create a copy, nor send or enqueue.

`contract.ts` deduces input types from the actual component to avoid another copy of handwritten props drifting. The image file preview context is only passed to text rendering, and the reading and invalidation rules are owned by `image-preview-editor`.
Bubbles are not displayed when there is no text and no endnotes. Loading, queuing, etc. line status is displayed by the outer message line.

Relies on the existing text component of `ui`, the channel message type of `shared`, and the context type exposed by the image preview module.
No changes to desktop continuous or mobile replayable links, nor access to runtime or persistence.

Behavior based on: [Shared Image Preview Specification](../../../../docs/ui/shared-image-preview-dialog.md).
