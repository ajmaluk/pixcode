# My feedback list loads state

## Background

Clicking on " My Feedback " in the feedback window will cut to the sheet list page and immediately call the feedback service to load the current user ' s worksheet. When the contents area is empty during the initials of the list, the original interface will remain blank and the user cannot judge whether the request is being requested or is not recorded.

## Behaviour

- When you enter "My Feedback ", the central content area displays a loading status as long as the list for the first time requests no return and there is no currently a cache.
- Load status already used `common.loading` Internationalized and rotated icons are displayed in the list content area without affecting the window title, the return button, the closed button and the bottom operating button.
- If the list contains content that is refreshed by the user, continue to use the current list at the bottom of the list and avoid blocking existing worksheets.
- The request is followed by a blank, list or error hint in the existing logic.

## Non-target

- Do not modify the behaviour of submitting feedback, uploading screenshots/ logs, uploading tips and worksheet details.
- No new feedback interface or cache policy.
