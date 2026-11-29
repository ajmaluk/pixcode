# Private-Chat Bound Task Continuous Relay

## Behavior and Boundaries

After a Feishu/Lark, Telegram, or WeChat iLink private chat binds a task, AI output produced by IM, desktop, and mobile input is all relayed back to the currently bound user. The channel replyMode is reused, and desktop input body text is not additionally forwarded. Approvals/questions keep the source authorization of the original input; a resident subscription does not expand permissions.

Completion, failure, or stopping of a round only cleans up that round's state and does not release the binding subscription. Switching task, workspace, user, or bot identity, or disabling/deleting, invalidates the old target; network requests already sent cannot be recalled. On enable, startup, and connected-workspace recovery, subsequent events are subscribed without replaying history and without proactively connecting to the remote for recovery.

The background checks existing remote connections every 10 seconds and restores available subscriptions without proactively reconnecting; established subscriptions still use continuous real-time events.

The same workspaceIdentity (local fallback workspacePath) and task share one Bot continuous event source; each receiving target is processed independently and serially, and a failure must not block other targets. Automated tasks match the round by the Host-dispatched runId, still use the terminal summary, merge with ordinary relay to the same target, and are not sent twice. Input admission and execution state remain with the existing task owner, with no new accepted queue; the desktop continuous and mobile replayable boundaries are unchanged.

```mermaid
sequenceDiagram
  participant UI as Desktop/Mobile/IM
  participant Task as task owner
  participant Bots as BotsService
  participant IM as Channel
  UI->>Task: Existing input command
  Task->>Bots: bot-channel-continuous output event
  Bots->>Bots: Validate current binding, reset/finalize per run
  Bots->>IM: Send the reply for the corresponding target
  Note over Bots,IM: Round end keeps the subscription; after rebinding the old target must not keep sending
```

## WeChat and Failure Handling

After inbound authorization passes, the latest context_token is saved to CredentialService per bot account and user; sending reads the latest value, supporting reuse after restart without assuming a fixed validity period. The token must not be output in logs or getBotStates. When credentials are missing or the platform rejects, the existing deliveryError shows the failure and guidance to send a message in WeChat again, while the task output is retained. Updating the token only restores subsequent sending and does not automatically resend old replies.

The current process retains the most recent failed reply for each bot, and the user can explicitly resend the full body as text; the UI indicates it may duplicate content already received. It is invalidated after rebinding, and a process restart does not retain the pending-retry body. Unknown results must not be automatically resent, avoiding duplicate messages. Send rate limits and business errors must be retained; HTTP success must not be equated with platform delivery success.

## Acceptance

- Three channels: after the IM first round completes, desktop and mobile each get one reply for two consecutive rounds, with no previous-round body or card contamination.
- When multiple targets share a task, only one underlying subscription is established, and each target independently receives replies; one target's failure does not affect another.
- An automated task to the same target sends only the terminal summary without duplication; subsequent ordinary input resumes the configured replyMode.
- Switching task or workspace, unbinding, disabling, and deleting block late output; re-enabling restores the subscription. Different workspaceIdentity values with the same path do not cross-wire.
- Restart restores valid bindings without resending history; a remote disconnect does not proactively connect, and recovery happens after reconnect.
- WeChat latest-token replacement, restart reads, user/bot isolation, and visible failure when missing or invalid; unauthorized input cannot overwrite the token.
- Feishu's two streaming-card rounds are independent of each other; Telegram rejections, rate limits, and format-fallback failures must not report success.
- Permissions and questions triggered from desktop/mobile must not gain operable IM authorization entry points because of the private-chat subscription.

## Evidence

2026-09-17:

- Service/provider/UI: `botsService.privateSync.test.ts` covers continuous multi-round, multiple targets, automated-task runId isolation, WeChat credential updates and service-restart reads, rebinding, explicit failure retry, and mirror batch; run together with other Bot regressions and UI retry interactions: 28 files, 432 cases passed.
- Desktop runner: the `BOT-E2E-PS-01` three-channel controlled-stream case passed (artifact `desktop-e2e-20260917035142993-p91509-fab905c1e30482ae`), proving service → HTTP and synthetic desktop/mobile input sources without impersonating real mobile/CLI input. Automated-task delivery and Feishu streaming-card cases were rerun in sync, with all 3 specs passing.
- Root typecheck, E2E typecheck, and architecture checks passed; lint 0 errors, 48 pre-existing warnings.
- Real-component browser preview: 390px/1280px, PixCode dark/light themes, Chinese/English; the button hides after success and is operable again after failure, with no horizontal overflow and no console errors. The CLI agent-browser was not installed, so the built-in browser was used.
- Real IM accounts, WeChat with long-term no inbound messages, Windows/Linux, real mobile devices, and remote reconnection have not yet been tested for real; the new E2E remains pending and is not promoted or added to CI.
