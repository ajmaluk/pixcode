# `#` Cross Workspace Dialogue

## Feature Summary

| Field                 | Value                                                                                                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Change                | Composer. `#` Panel grouping the current session store all open or restored workspaces and limiting the visible candidates for each workspace to 20        |
| Change layer          | `option-source + presentation`                                                                                                                             |
| User-visible surfaces | `MentionPlugin` It's... `#` Sessions Panel                                                                                                                 |
| Existing docs         | `docs/ui/mention-panel-layout.md`,`docs/session-context-tool.md`                                                                                           |
| Existing code owners  | `sessionsMentionProvider`,`useWorkspaceSessionsIndexItems`, Tab Store, remote workspace service resolver                                                   |
| Out of scope          | `@` Dialogue candidate range, rewrite canonical statement, cross-host moving session, Agent/Agreement variation, stream/queue/snapshot/replayable Semantic |

## Product boundary

User Requirements `#` You can choose all the conversations in the workspace. This function defines "all workspaces " as workspaces in the current window mission area that have been opened or restarted and that share the same session storage data with the current user:

- `@` Although the current code is also reused, it is not the current product portal; It continues to search only for the current workspace.
- `#` Each workspace displays up to 20 candidates. Take 20 of the recently updated workspace when empty query; Query matches all history sessions, then press `workspaceKey` 20 before matching results, so older sessions can still be searched.
- This ceiling is limited to the result of the Enderer candidate, which remains unchanged. sessions-index , snapshot or durability protocols.

- Local Composer can select the current window-scoped Local Host All local workspace sessions. Multiple Local Agent Process share the same SQLite session DB, after selection Agent It works. `ReadSession` Press `sessionId` Read.
- Remote Composer You can choose the same `remoteSessionId` / Agent Many workspace sessions next to service ability.
- Local and remote Host, and two different remote Host do not share session DB. This round does not display another session of power, avoiding creating an invalid reference that can be selected but not readable.
- Disconnected remote workspace does not retreat to local service; Resume the corresponding remote attachment before re-election.
- Closes the workspace, which is not restored in the current window, and is not in the candidate range; This round does not add a permanent global workspace datalog.

```text
Composer trigger
        |
        +-- @ ----------------------------> Current workspace sessions-index (keep original behavior)
        |
        +-- #
             |
             v
Current composer workspace
        |
        v
Parse conversation storage authority
        |
        +-- Local Host / base service
        | └-- All local workspace sessions-index in the current window
        |
        +-- Remote Host / remoteSessionId
               └-- All workspace sessions-index under the same remote authority

Other Host / remote not connected
        └-- Pruning: no display, no fallback to base service

Aggregation results
  -> workspaceKey = workspaceIdentity?.trim() || workspacePath deduplication scope
  -> session id deduplication
  ->Current workspace takes priority
  -> The rest are based on the latest update time
  -> Full query matching
  -> Each workspaceKey can retain up to 20 entries
  -> Still insert [#Title](#sess_id)
```

## UI Surface Matrix

| User scene                           | Entry Component                           | Candidate Source                                                             | Local Status                         | Validation/Doors Ban                                                              | Submission of results            | Autoration / Endurance               | Multi-Eternity Boundary                             |
| ------------------------------------ | ----------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------- | -------------------------------- | ------------------------------------ | --------------------------------------------------- |
| Yes. `@` , and select the dialogue   | `MentionPlugin` Sessions                  | Current Workspace sessions-index(Presentation)                               | Lexical trigger/query/selected index | Continue the existing doorblock                                                   | Insert Original Session Markdown | Current host 's SQLite session store | This round is the same.                             |
| Yes. `#` , and select the dialogue   | `MentionPlugin` Single groups of sessions | The same thing that happens when you work at the same place. sessions-index  | Ibid.                                | Remote workspace has to be analyzed `remoteSessionId` Corresponding service       | Ibid.                            | Ibid.                                | Desktop/Web/Mobile - Shared projecter; No change    |
| Search for cross-workspace dialogues | `MentionPanel`                            | Title, session id, workspacePath, workspaceIdentity, model/provider keywords | query                                | We'll match the history, then press it. `workspaceKey` Up to 20 reservations each | Ibid.                            | No new permanence                    | Workspace label compatible Windows/macOS/Linux Path |

## Sharing of realization and difference behaviour

- `@` and `#` Keep sharing one. `useSessionsMentionProvider`, the workspace scope policy is introduced visibly by the trigger; `@` Use `current-workspace`,`#` Use `same-authority-workspaces`, does not extend unconditionally in provider.
- `useWorkspaceSessionsIndexItems` Keep pressing. `endpointKey + workspaceKey` Quote count subscriptions; Releases this consumer quote after the panel is closed, without prejudice to subscriptions to the sidebar.
- Can not open message `description` Displays the last name of the workspace; No new layout, colour or font is required.
- The current workspace candidate is ahead of other workspaces; Each cluster continues to be ranked according to recent activities.
- `#` 20 caps after query matches `workspaceKey` Independent counting, not globalizing the merger results `slice(0, 20)`; Otherwise, the current workspace will squeeze out the other workspaces. `@` Do not apply this restriction to maintain current workspace behaviour.
- ♪ Canonical interpretation, historical analysis and `ReadSession` It's... `sessionId` Enter to keep only session id without adding workspace fields.

## Impact relations

| Rank           | Relation                                                    | Reason                                                                                                                           |
| -------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| must-inspect   | `sessionsMentionProvider -> useWorkspaceSessionsIndexItems` | Only candidate scope tectonic points and real time aggregater own                                                                |
| must-inspect   | Tab Store + workspace service resolver                      | Provide all known workspaces and stop remote error path to base service                                                          |
| should-inspect | `collectSessionMentionItems`                                | Supported cross-workspace sorting, workspace label, search keywords and session heavy                                            |
| invariant-only | `mentionMarkdown -> ReadSession`                            | Canonical and run-by read the contract without change                                                                            |
| invariant-only | desktop continuous / web remote replayable                  | Expand low frequency only sessions-index Subscriptions to a collection, without aggregating between conversionstream or snapshot |
| evidence-only  | mention focused tests / sessions-index hook tests           | Certification of scope, sorting, segregation and unsubscription                                                                  |

## State Owners

| State / fact                   | Authority                                          | Mirrors / caches        | Evidence                                   |
| ------------------------------ | -------------------------------------------------- | ----------------------- | ------------------------------------------ |
| Current Window Workspace setup | window-scoped Tab Store                            | tab persistence restore | Look at the workspace tabs.                |
| remote workspace -> service    | `remoteSessionId` + remote workspace session store | identity/path lookup    | Different endpoint mark service call times |
| Organisation                   | Hosts sessions-index                               | shared registry store   | snapshot/delta Aggregation results         |
| Session context                | Current Agent Host's SQLite session store          | Hostmiror               | `ReadSession` Document and store achieved  |
| Workspace, quarantine, key     | `workspaceIdentity?.trim() \|\| workspacePath`     | scope/registry key      | Different path                             |

## Boundary Decisions

| Boundary               | Decision                                                   | Includes                                               | Excludes / prunes                        | Source                                       |
| ---------------------- | ---------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------- | -------------------------------------------- |
| Workspace              | Current window opened or restored workspace tabs           | Local tabs, connected remote tabs                      | Closed and unrecovered history workspace | User Request + Current Tab Store Information |
| Host authority         | Only one. Agent service/session store                      | local-local And remote endpoint                        | local-remote Different endpoint          | `ReadSession` +SQLite store structure        |
| Sort                   | Current Workspace Priority, the rest of the latest updates | Same title, different path                             | Reorder Global Relevance                 | Existing `collectSessionMentionItems`        |
| Presentation of budget | `#` Up to 20 workspaces per workspace                      | Empty query recently 20; query after matching first 20 | Global 20; Cut and search.               | 2026-08-05 User confirmation                 |
| canonical              | Keep '[#Title](#sess_id)`                                  | `#`(`@` I'm not going to change my behavior.           | workspace/endpoint Writement             | Existing runtime contract                    |
| delivery               | No change.                                                 | desktop continuous, mobile replayable                  | stream/snapshot/queue Modify             | Remote Control Fact Files                    |

## Candidate Companies and Crunches

| Candidate ID | State                                                    | Event                      | Expected effect                                                                         | Status   |
| ------------ | -------------------------------------------------------- | -------------------------- | --------------------------------------------------------------------------------------- | -------- |
| CWM01        | Local draft, window has a workspace A/B                  | Enter in A `#`             | A/B Sessions appear, A priority                                                         | accepted |
| CWM02        | Remote Draft, same job space A/B                         | Enter in A `#`             | A/B Sessions appear from remote service                                                 | accepted |
| CWM03        | Local exists with remote workspace                       | Enter in local `#`         | Local order session only, remote base service                                           | accepted |
| CWM04        | Both of them exist simultaneously.                       | Enter in remote A `#`      | Only a valid session, B does not enter the invalid candidate                            | accepted |
| CWM05        | remote tab not restored service                          | Open `#`                   | Do not subscribe to local host; Reassembly after restore connection                     | accepted |
| CWM06        | Panel is not enabled                                     | Normal                     | Do not presubscribe to additional sessions-index                                        | accepted |
| CWM07        | Local draft, window has a workspace A/B                  | Enter in A `@`             | Subscription A, B, no entry only `@` Dialogue cluster                                   | accepted |
| CWM08        | Workspace with authority A/B More than 20 sessions each  | Enter empty Query in A `#` | A/B Each of them will keep only the latest 20, so that A cannot squeeze B.              | accepted |
| CWM09        | Workspace B's hit session is not in the last 20 articles | Enter in A `#` & Search    | First match the entire history of B, then display up to 20 entries in B's match results | accepted |

Cutters: theme, locale, task case, model/provider, continuous flow and replayable recovery without candidate scope as Cartesian; They don't change workspace ability. As a representative of the existing shared components, responder, theme and keyboard interactive coverage continue to be undertaken.

## Receiving and Inspection

- Local Workspace A Open `#` , you can search for and select local workspace B sessions; Open `@` Shows only aces on time.
- Currently, the workspace session is still in front of other workspaces, and the candidate line displays the name of the workspace.
- `#` Show up to 20 recent articles for each workspace at empty query; The search can still find historical sessions that are not in the last 20, and the match results for each workspace are still no more than 20. Restrictions may not be miswritten as general rule 20.
- The same path is different. `workspaceIdentity` No string scope; Windows and Unix paths can all display the last workspace name.
- Remote candidate only subscribes to the corresponding return service; No connection or other endpoint does not return to base host.
- Insert original session statement Markdown after selection; Do not modify protocol, Agent Runtime, queue, sstream or snapshot.
- Do not add panels when they are not enabled sessions-index Subscriptions.

## Test Handover

- Focused hook test: only `#` Local A/B Convergence,`@` current-only, remote with authority aggregating, cutting across authority, disabled.
- Now workspace priority, other workspaces, recent updates, workspace label/keywords.
- pure/provider test: empty query press `workspaceKey` Take the most recent 20 articles each; Qury matches the full history and takes 20 each; `@` Do not apply a workspace cap.
- This round does not add a new projecter play E2E: Scope is the low frequency index combination of renderer, canonical and official E2E covered; Case catalog / covermatrix registration focused over, not pretend to be a host context transferer.
