# Secondary-confirmation dialog primary button specification

## Background

Secondary-confirmation dialogs protect the operation the user is about to perform. Previously, different features rendered the confirm button as primary, warning, or destructive, so a button that all meant "confirm and continue" changed color between dialogs.

## Specification

- The confirm button of a secondary-confirmation dialog uniformly uses the primary button style.
- The cancel button continues to use the secondary button style, keeping the action hierarchy clear.
- Risk semantics such as delete, stop, leave, and refresh-an-expired-link are expressed through the title, description, and button text, no longer distinguished by the confirm button's color.
- `ConfirmDialogRequest` provides no button color or variant configuration, and callers must not override the confirm button style through the dialog request.
- A confirmation dialog that uses `AlertDialogAction` independently should also keep its confirm button as the primary button, unless a later design specification explicitly introduces a new confirm-button semantic level.

## Current impact surface

- The confirm button of the global `ConfirmDialogHost`.
- The independent `AlertDialogAction` used by each feature's own confirmation dialog.
