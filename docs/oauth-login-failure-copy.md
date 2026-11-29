# OAuth Login Failure Copy and Failure-State Interaction

## Background

When OAuth login fails, the underlying service may return specific errors from the provider, network, token exchange, or business account state. The user-facing login entry only needs to give clear retryable feedback and should not display the underlying error text directly on the login page.

## Rules

- The OAuth failure copy displayed at the login entry is uniformly: `Login failed, please try again`.
- Root-level OAuth callback failures and OAuth failures initiated from the login entry both use the same shared copy.
- Specific error reasons are only written to the UI logger and do not enter the `oauthError` store or the visible `error` state of `useOAuth`.

## Failure-State Interaction (from 2026-09-07)

- The failure-state UI is a trio: warning Alert + "Log in again" (default, retries using the most recently failed channel) + "Cancel" (outline, styled consistently with the waiting-state cancel).
- During failure, the channel button list is not rendered (render condition `status === "idle" && !oauthError`). Previously, a failure triggered by the Root-level `oauthError` would reset the local state back to idle, causing the failure block and channel buttons to appear on the same screen with entangled state; the three failure entry points (init failure / polling failure / deep link callback failure) are unified into the same visual.
- "Cancel" aligns with the waiting-state cancel semantics: it ends this failure flow and returns to the channel list, and the login entry does not close; switching channels goes through "Cancel → channel list", while retrying the original channel goes through "Log in again". Previously, the failure state only had "Log in again" along the original channel, which easily failed repeatedly with no exit to switch channels.
- Before a new login is initiated (`startTrackedLogin`), residual `oauthError` in the store is uniformly cleared, avoiding the failure prompt and the new flow's waiting state appearing on the same screen (for example, closing the login entry after a failure and then automatically resuming login from the settings page).
- Retry, switching login method (API key), and other interactions remain unchanged.

## Compatibility

- Desktop and Web share the `packages/ui` login entry, so copy convergence is completed at the UI layer.
- The OAuth protocol, host process, relay, and session/task realtime links are not modified, and desktop `continuous` or mobile remote `replayable` semantics are not affected.
