# Error Banner Dismissal (current facts)

The dismissal state of a conversation error banner is pane-local UI state; it does not belong to the CLI projection and is not written to the workspace Zustand bucket.

- The fingerprint is composed of the session, error code, time, and message.
- The current pane keeps only the most recent ~20 dismissed fingerprints, preventing the same error from reappearing repeatedly in this view.
- After switching or rebuilding the pane, an authoritative error that still exists may be shown again; dismissing the banner does not clear the CLI error state.
- A new error fingerprint is shown normally when it arrives.

Implementation entry point: `packages/ui/src/v4/SessionPane.tsx`.
