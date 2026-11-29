# Image preview editing

The original bytes of the image are read-only; the transform and annotation history are uniquely held by the current preview. When there are modifications, closing or cutting the image must be confirmed first, and then destroyed after explicitly giving up or successfully adding it.
Asynchronously export a natural-size PNG after saving the captured focused Composer receiver; the receiver must reject the old receiver after releasing the scope.
`registerImageComposerTarget` is registered by Composer's attachment hook, and still uses the existing `addAttachmentFiles` as the only enqueuing path.
The editor does not hold an upload queue, does not send messages, and does not call the main process. Scaling, selection, and annotation are all done in natural pixel coordinates.
Image editing does not provide an eraser; the save button is located in a separate area below the toolbar, and the distance is maintained on both desktop and mobile phones.
`lostpointercapture(buttons=0)`, which is reached first after letting go, shares the one-time submission path with `pointerup`; the draft is still discarded when the capture is actually canceled or held down.
See [spec](../../../../docs/ui/shared-image-preview-dialog.md) for details.

## Preview entrance and platform actions

This module also has reading hooks, reference buttons, original image downloads and clipboard copies for image file references.
These entries are temporarily retained in the original paths of `hooks`, `lib` and `v4` and are registered by the exact root of the policy; other UIs in these directories are not taken over.
The sharing dialog is still responsible for gallery display, and the user message body composition belongs to `conversation-user-input-presentation`.

- `useImageFilePreview` only reads images through the fileService of the current ServiceProvider and does not create a host by itself.
  Workspace, remote session, target path or service changes, and turning off preview will invalidate old requests.
- `copyPreviewImage` and `imagePreviewDownload` are presentation layer browser operations, not pure domain calculations.
  Original image copying and downloading does not include unsaved annotations; reading is subject to size restrictions, and copying is subject to browser clipboard and CORS permissions.
- The platform capability type comes from `shared`; the open method reuses the public entry of `ui-file-menu`.
  The local copy is only based on the actual saving path returned by the platform, and the local path will not be generated when the web download starts.
- Gallery, download, and file references do not change task/session, upload queue, or continuous/replayable boundaries.

`onNavigationGuardChange` registers the exit request entry with the gallery; the busy status of dirty, pending actions, export and original image addition is held by the editor. The gallery only forwards close/cut intents. Disable background shortcut keys during confirmation; refuse to leave during export/original image addition, and retain content upon failure.
