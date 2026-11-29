# Desktop Logout Confirmation And Restart

## Background

Desktop logout changes the global authentication context. Existing PixCode Agent sessions, running tasks, and background toolchains all depend on the current provider token and derived Start/Coding Plan keys. To avoid old sessions continuing to hold invalid context after logout, desktop logout needs to interrupt current runs and restart the App after user confirmation.

## Design

- The UI continues to use unified `ConfirmDialogHost` and does not add a dialog component.
- Root's `handleLogout` first queries the running-session count maintained by the desktop main process before executing `oauthService.logout()`.
- If running agent sessions are detected, confirmation copy displays the specific count; if none are detected, the copy still states that the App will restart.
- "Disconnect and restart" is the main action completing the logout flow, and the confirmation button uses unified ConfirmDialog's default primary button; running-session risk is explained only through title and description and is not downgraded to a warning/danger button.
- When the user cancels, telemetry, logout, and restart are not triggered.
- After user confirmation, OAuth, provider family domain, and display state are cleaned in the original order, then an App restart is requested through a desktop command.
- Desktop enters a "logging out" blocking state before the logout flow exposes a login entry, until the App restarts: that is, after OAuth logout and settings writes succeed and before opening the login page and clearing the user. During this period Root renders only the startup screen (`RootStartupLoading`) and does not render the login page, login button, or workspace. Reason: OAuth flow is stored only in the current Host memory; a login initiated before restart is lost when the Host exits, and after browser authorization completes the new process can only report `OAuth state mismatch or expired`.
- Do not enter the blocking state at confirmation time: the blocking state unmounts the workspace, and if steps after confirmation and before clearing the user (read settings, OAuth logout, write settings) fail, the UI must remain as-is without losing UI state stored only in memory (such as a closed career guide).
- If any step inside the blocking state fails (refresh, clearing webview storage, or the restart command itself), immediately exit the blocking state and display the login entry (the user has been cleared at that point), with the error still thrown upward normally; do not use a timeout to lift blocking.
- Web / mobile remote do not enter the blocking state and display the login entry directly after logout.

```text
User confirms logout
  read settings -> oauth.logout -> write settings        <- failure: keep original UI
  └─ [Desktop] enter logging-out blocking state (startup screen, no login entry)
       open login page / setUser(null) -> refreshProviderState
       -> ClearCodingPlanWebviewStorage -> RelaunchApp -> new process
       failure -> exit blocking state -> login entry
```

## Boundaries

- The running-session count comes from the main process's existing host running task statistics and is used only for desktop confirmation copy; session/task business state is not sunk into main.
- Web / mobile remote do not use this restart command; Web fallback returns 0 running sessions and remains no-op.
- The restart command first goes through existing app quit preparation, ensuring host processes and agent subprocesses are still cleaned through the desktop exit path.
