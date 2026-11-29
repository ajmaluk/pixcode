# 09 — Back to square one after reconnecting or restarting

Status: done

** Father specification:** [Remote connection interaction and visual experience optimization](./01-remote-connection-ux-optimization.md)

** Blocked in:** [08 — Breakline experience reconnected to the ground](./08-disconnect-experience-and-in-place-reconnect.md). The placeholder and banner displayed before hanging back is provided by 08.

** Conduct to be delivered:**

- ** Reconnected**: back to the session that was watching before the break. If that session no longer exists, open a new task page for the project.
- ** After restarting application**: resume last activated item and session.
  - Remote items are only displayed as "interconnecting" before they are hung back.
  - If the hang-back is ultimately "unconnected" or "failed", stay on this page and display banners and do not automatically jump to local projects.
- ** Impact range**: These changes will only serve to sustain the desktop end (continuous) and replayable (replayable) of the end of the mobile phone will remain unchanged.

"Reconnection and Recovery" section of the corresponding father's specification, "Return to Back" section, and time-series.

Scope:

- **Who is responsible for the recovery objective**: return to the existing pagemarks to record the recovery target on a permanent basis, without adding an owner.
- ** Hang-up door**: Rules are not relaxed and no remote session content is rendered until completion.
- ** Before action is taken**: check first [Renderer Hangs back to a closed document](../../remote/desktop-remote-session-renderer-reattach.md), and then write timescale, owner, and event sequence [Navigation Specifications](../../remote/project-first-remote-navigation-spec.md).

Acceptance and acceptance criteria:

- [x] The navigation specification is written in the time chart, restore the target 's owner and event sequence, and is consistent with the hung-back-to-door document.
- [x] (a) Reconnect and return to the original session; Opens the new task page of the project when the original session does not exist. Need for page-marked permanentisation tests and E2E Overwrite.
- [x] Reactivate last activated remote items and sessions after restart; Hang back until finished only to render a bit. Need to hang back the test and overwrite E2E The cold start-up reconnection example.
- [x] Stay on the original page and display banners when you have failed to hang back and do not automatically jump to local items.
- [x] The return of desktop recovery and the replaying of mobile phones will allow for two recovery paths, and all existing tests for remote control of mobile phones will pass.
- [x] The following check was made locally:`pnpm typecheck`,`pnpm lint`,`pnpm architecture:check --changed`\* The present document was not edited before being sent to the United Nations translation services. E2E.

## Implementation and certification records (2026-09-28)

- The navigation resumes the project/activation position of TabStore and the existing pane selection of Layout. Retain the original remote focus of the cold start; In a post titled @Ambassah: #Feb14 #Face #Face #Face #Face pic.twitter.com/wppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppp Return to the new task page of the project when the original session no longer exists.
- Resume query only resumes with startup or attachment back to the border to read remote authority task-index; New Task ACK is written earlier than the index and does not participate in the deletion decision. RPC Error saving target, navigation/attachment replaces to cancel the old query. Repeats the intention to restore the selection, and the common directory selection maintains the original syntax.
- Pagemarks are permanent, side identity is isolated, pane is restored, queries are cancelled, mobile phones are disabled, new job index competition is back to green before red. The original Renderer test does not mount remote data layers before the checkback. The issue of a double-line review of local norms and specifications has been repaired and reviewed for adoption.
- `pnpm typecheck`,`pnpm lint`(0 error, 64 existing warnings)`pnpm architecture:check --changed`(0 violations), E2E Type check and two affected fixture check passed.
- Real. SSH Cold Start E2E PASS:`r3-server-rdux09-cold-20260928-03`, cover the in situ reconnection, complete Electron/Main/Host Reactivate the original B session, close the original page signer after automatic reconnection, and cancel the id session without remote content.
- Recovery of mixed projects E2E PASS:`r3-server-rdux09-mixed-20260928-01`, overwrite the original remote focus, active-first Completing, open set without loss/no repetition, siblings independently hang back with the original task.
- Relay + SSH E2E PASS:`r3-server-rdux09-mobile-20260928-01`, overwrite desktop continuous and replayable; Test page constructed from the current branch source code. Use All macOS Electron Zero, Linux Docker. SSH Target, cell phone is Chrome View, no physical cell phone or offline WAN Authentication.
- First Round SSH Blocked by online announcements, using video evidence to access the existing account number for both navigations; The second round has been initiated to expose the problem of the time series of the new job index, which has been tested for regression and followed by real. SSH PASS Validation fixes. Full measurement of initial co-conformation with construction was actively suspended due to memory pressure and eventually operated separately, without the suspension being counted as approved.
- E2E Keep it. manual-review/pending, no manual correction or Docker CI access.

- Complete single-scale final running: `PIXCODE_TEST_POOL=forks pnpm test:unit --maxWorkers=2 --reporter=dot` 2,031 files / 18,683 were adopted, 2 files / 14 jumped by configuration, 3 files / 25 failed. 22 old mocks due to layout tests missing new readable selector/resolver Interface, completed, 24 layouts asserted pass; Another 3 are from the unmodified updater test (excess and subsequent calls abnormally) and 256 MiB slow upload independent process tests. Final test string recheck for all failed documents and this change: 7 files / 217 are all passed without modification of the updateer or upload realization/test. The full initial exit code was not described as adopted; Only test doubles were subsequently replaced and the full volume was not repeated.
- Validation, failure and diff self-inspection are completed; Submitted locally at the current branch as per the implementing agreement, not forwarded.
