# ChatLoading Running Turn Boundary

## Background

`ChatLoading` expresses that the main conversation's current turn is still executing. The assistant having already output body text, reasoning, ordinary tools, or Agent/SubAgent cards does not mean this turn has ended. As long as the last main turn is still running with no user-waiting or maintenance-state blocker, it shows immediately; new projection events only update this turn's content and do not reset or delay loading.

## State and timing

```text
latest main turn enters running
              |
              v
       blocker currently active?
              |
              +---- yes: AskUserQuestion / permission / compact / goalVerifier
              |                         |
              |                         +---- hide ChatLoading
              |                                      |
              |                                      +---- blocker resolved
              |                                                   |
              |                                                   +---- show immediately if still running
              |
              +---- no
                                        |
                                        +---- show ChatLoading immediately
              |
              v
 success / failure / cancelled / stopped
              |
              v
         hide ChatLoading
```

## Rules

- Judge only the last render turn; residual running rows in historical turns do not show `ChatLoading`.
- When a turn has a `turnHeader`, `turnHeader.state` is the authoritative running/terminal fact; a terminal header cannot be pushed back to running by residual or late running work rows in the same turn.
- Only when compatibility with old projections missing `turnHeader` applies may running be derived as a fallback from work rows; tools/subagents with `backgrounded=true` are background-only work and do not participate in that fallback.
- `ChatLoading` visually renders only the loading animation, showing no "thinking" or other visible copy; its accessible name uses generic "loading" semantics.
- When the last main turn is `running` with no blocker, show `ChatLoading` immediately, without waiting for a quiet window.
- Assistant text, reasoning, ordinary tools, Explore, Agent/SubAgent, and their descendant tools do not terminate loading; when a new projection revision arrives, current loading visibility is kept.
- When the current snapshot has an ordinary permission pending interaction, or a userInput pending interaction with `toolName="AskUserQuestion"`, hide `ChatLoading`. The permission dialog/question box already expresses "waiting for the user" and should not simultaneously show "thinking".
- `toolCall.status="pendingApproval"` is the row-level fallback for windows where the interaction projection is temporarily missing, recovering, or out of order, and likewise hides `ChatLoading`.
- After an interaction resolves, if the last main turn is still `running`, restore `ChatLoading` immediately.
- If `control.activeWorks` contains `compact` or `goalVerifier`, hide `ChatLoading`; both already have independent timeline/status feedback.
- `primaryTurn`, `foregroundSubagent`, `goalContinuation`, and `turnSteer` are not active-work blockers and show immediately while running.
- After the main turn enters a terminal state such as success, failure, cancellation, or stop, hide `ChatLoading`.
- When a background task is still running but the main turn is already idle, do not show `ChatLoading`. Background tasks are expressed by the background control UI and cannot keep the main chat area in loading forever.
- Ordinary assistant turns and structured background-result turns use the same running lifecycle rules.

## Layout and scroll timing

The running last turn cannot continue carrying `ChatLoading` as an absolutely positioned virtual row. Historical turns stay virtualized, and the last running turn renders as a normal-document-flow live tail:

```text
timeline scroll viewport
├─ virtual history spacer
│  └─ completed / historical turn (absolute + measured)
├─ running live tail (normal flow)
│  ├─ streaming assistant / tool rows
│  └─ ChatLoading reserved slot
└─ sticky composer dock
```

- When a projection revision arrives, the timeline's layout effect first performs one synchronous scroll-to-bottom; but subtrees such as Markdown and code blocks may finish real height measurement only after the parent effect, so the revision commit cannot be assumed to include final heights.
- The live tail's `ResizeObserver` is the final anchor point for real height changes: its callback both caches the height needed for terminal switching and, while still `following=true`, synchronously scrolls to the bottom again before paint. When the user has already scrolled up, or an up-scroll exists that no scroll event has yet recorded, it only caches height and does not seize scroll control.
- During eligible running, the reserved slot and loading animation are visible in sync; projection revisions do not change slot height.
- After running ends, that turn returns to the historical virtual list; terminal states do not show `ChatLoading`.

## Decisions and pruning

| Candidate state                                                    | Decision                           | Reason                                                                                          |
| ------------------------------------------------------------------ | ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| running + primary/foreground subagent/goal continuation/turn steer | accepted (show immediately)        | The current main turn is still advancing; loading follows the running fact directly             |
| Any projection revision arriving during running                    | accepted (keep current visibility) | Projection content updates do not change the main turn's running fact                           |
| permission / AskUserQuestion / pendingApproval                     | pruned                             | The UI is waiting for user action and does not express "thinking"                               |
| active work containing compact / goalVerifier                      | pruned                             | Dedicated maintenance/verification status feedback already exists                               |
| terminal turn or background-only work                              | pruned                             | The main turn has ended; background facts cannot sustain chat loading                           |
| desktop continuous / web remote replayable                         | accepted (same UI rules)           | Consumes only the same V4 snapshot converged by each delivery path; recovery protocol unchanged |

## Multi-end boundaries

This rule only modifies the UI's display projection of V4 turn `isRunning`; it does not modify the PixCode Protocol, snapshot, stream mirror, queue, owner, or runtime state:

- Desktop still uses `desktop-continuous` direct realtime.
- Mobile remote control still uses `web-remote-replayable` snapshot / gap recovery.
- Both ends consume the same turn running/terminal, `control.activeWorks`, and `pendingInteractions` projections, deciding whether to show `ChatLoading` directly from the current main turn state and blockers after recovery.
- Background tools/subagents may keep updating through the background control UI, status panels, and independent result turns; those updates must not resurrect an already-terminal main turn to running or thereby restore the bottom `ChatLoading`.
