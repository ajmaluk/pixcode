# Composer Skill Catalog Life Cycle

> Status: 2026-08-20 Achieved and returned through units/agreements. Linkage capacity: `capability.session-skill-catalog`,`surface.composer-slash-capability-picker`. Associated documents:[mention-panel-layout.md](./mention-panel-layout.md), [conversation-session-case-catalog.md](../conversation-session-case-catalog.md) S08.

## Feature Summary

| Field                 | Value                                                                                                             |
| --------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Change                | Composer. Skill Candidature changed from workspace level long-term snapshot to workspace/session Double directory |
| User-visible surfaces | `/` Skills grouping; Compatible entrance `$`,`¥`,`￥`                                                             |
| Change layer          | option-source / persistence / recovery                                                                            |
| Existing code owners  | `useSkills`,`SlashCommandPlugin`,`skillsMentionProvider`, CLI `AgentRuntime`                                      |
| Out of scope          | Settings Skill Manage directories; Skill Install/delete/deposit storage; Subagent/command catalog; Canonical form |

## Product syntax

Skill There are two kinds of candidates for management and dialogue:

```text
Settings/Installation/Delete/Start/Stop
  `-> workspace management directory (disk is rescanned for each explicit refresh)

Composer new draft
  |-> prewarm is not ready yet: skills/referenceCatalog(sessionId default)
  | `-> workspace current directory
  `-> prewarm P1 ready: skills/referenceCatalog(sessionId=P1)
       `-> Directory frozen during P1 AgentRuntime initialization
            `-> The first release is promoted to official Session S1 (using the same runtime)

Composer already has hot Session S1
  `-> skills/referenceCatalog(sessionId=S1)
       `-> S1 runtime frozen directory (no hot loading of new Skills)

S1 is cold resume / Agent runtime restart
  `-> New runtime rescans disk
       `-> Request the S1 directory after UI runtime revision changes
```

Thus, the term "already dialogue without updating" is limited to the same life cycle as the current runtime. CLI Cold reume will rebuild runtime and re-execut context/Skill Discovery, UI has to re-examine with the new runtime ability, and cannot permanently repeat the old Promise or renderer cache.

Visible input of one that is not in the frozen directory Skill Is the name possible to be Agent Dynamic load. Continue. CLI `Skill` (a) The established rules of the tool; Picker displays only candidates for the current declaration without using this tool to expand or tighten the permissions.

## UI Surface Matrix

| User scenario                    | UI entry            | Option source                                                         | Display owner             | Authority                                                    | Mode boundary                                                                                 | Must remain isolated from                                            |
| -------------------------------- | ------------------- | --------------------------------------------------------------------- | ------------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| New Draft Selection Skill        | `/`,`$`/Yen aliases | Not when you're not ready. `sessionId`; Get ready. `prewarmSessionId` | request-scoped React hook | Workspace Current Directory or Current Draft Prewarm Runtime | local/SSH/WSL/Docker All target, workspace. Agent; Mobile reuse shared-host                   | Could not close temporary folder:%s Session Contents; Settings state |
| Existing Session Selection Skill | Ibid.               | With protocol tape `sessionId`                                        | request-scoped React hook | Session Runtime Frozen Directory                             | desktop continuous/mobile Replayable affects delivery only, without changing directory syntax | No heat loading due to disk addition or Settings refreshing          |
| runtime restart/cold resume      | Ibid.               | Runtime restart and reissue the same session Quest                    | hook runtime revision     | New runtime directory                                        | Remote attachment                                                                             | Do not show old runtime late results                                 |
| Skill Management                 | Settings            | `skillsService.list()`                                                | Settings Local state      | Workspace Disk                                               | Use existing target workspace service                                                         | Do not change to a session directory, not subject to review Cache    |

## Shared And Divergent Behavior

| Concern   | Shared                                                        | Deliberately different                                                                    |
| --------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Picker    | `/` and `$`/Yen shares Skill Catalog and Map                  | `/` Still with commands/Subagents Grouping;`$` Show only Skills                           |
| Canonical | It's still written. Skill Markdown/canonical text             | Directory changes do not change sending, edit, queue, retry, fork                         |
| Discovery | Workspace and session by CLI Skill Discovery rules generation | Workspace to retrieve the current disk at each query; Session read runtime frozen results |
| Recovery  | local/remote Both press request status delay                  | Disktop continuous share renderer caches with mobile replayable                           |

## State Owners And Commit Sinks

| State/fact              | Draft/display owner  | Authoritative owner                                | Query/commit                                                       | Persistence/cache                                                              |
| ----------------------- | -------------------- | -------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| workspace Skill catalog | Picker hook          | workspace Agent filesystem/config/plugin discovery | When prewarm is not ready `skills/referenceCatalog` None sessionId | Request only, no lasting cache                                                 |
| Session Skill catalog   | Picker hook          | `AgentRuntime.skillLoadOutcome`                    | Formal `sessionId` or draft `prewarmSessionId`                     | Freezing within resident runtime; cold resume/New Draft Prewarm Reconstruction |
| Skill Manage Directory  | Settings local state | `ISkillsService` + File/config                     | `skillsService.list/setEnabled/...`                                | Existing files and configurations                                              |
| Skill mention           | Lexical draft        | conversation user input                            | existing send command                                              | session transcript canonical text                                              |

## Must-Preserve Invariants

- `workspaceKey = workspaceIdentity?.trim() || workspacePath` Only workspace identity segregation; `workspacePath` Continue for use Skill File found.
- At least include... workspaceKey, remoteSessionId Official sessionId/prewarmSessionId/draft, runtime review and request serial numbers; Spope changed the front frame emptyed, the old result failed.
- Session Query does not find a session when the protocol is wrong, and worksspace absence is forbidden.
- Settings Refreshing, Installing, Delete and Decommissioning only invalidates unupgraded draft runtime and does not hot update already available Session.
- `/` and `$`/Yen catalogues do not maintain two directories; Select results to continue with existing canonical Skill mention.
- ♪ Relay and desktop Main ♪ Skill Catalog, only workspace Agent Queries; This change will not change. `desktop-continuous` / `web-remote-replayable` The syntax of conversion stream.

## Feature Relationships

| Rank           | From                  | Edge           | To                                 | Why inspect it                                                                 | Evidence                                     |
| -------------- | --------------------- | -------------- | ---------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------- |
| must-inspect   | session Skill catalog | renders-in     | `/` and `$` Skill Picker           | Both entrances must be shared.                                                 | `SlashCommandPlugin`,`skillsMentionProvider` |
| must-inspect   | session Skill catalog | served-by      | `skills/referenceCatalog`          | Prevention UI/CLI Double scan to create directory fork                         | protocol schema/handler/service tests        |
| must-inspect   | session Skill catalog | state-owned-by | `AgentRuntime.skillLoadOutcome`    | Hot. Session Factual sources frozen                                            | core runtime test                            |
| conditional    | session Skill catalog | recovers-via   | runtime restart/cold resume        | The new runtime must be rechecked and the old results must not be filled back. | hook runtime restart test                    |
| invariant-only | session Skill catalog | constrained-by | workspace/remote delivery boundary | Local and remote must hit the target. Agent                                    | workspaceIdentity/remoteSessionId assertions |

## Codegraph Evidence

| Seed                        | Query                                                | Direct callers/key path                                             | Depth | Interpretation                                               |
| --------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------- | ----- | ------------------------------------------------------------ |
| `useSkills`                 | codegraph explore unavailable; focused `rg` fallback | `SlashCommandPlugin`,`useSkillsMentionProvider`                     | 2     | The current two Picker portals share workspace levels store  |
| `skillLoadOutcome`          | focused `rg` fallback                                | `ensureContextInitialized` Writing, Context builder/Skill Tool Read | 2     | Natural freeze directory already exists for resident runtime |
| `usePluginReferenceCatalog` | focused `rg` fallback                                | Plugin mention provider → Agent protocol                            | 2     | Authenticated workspace/session Reference Achievement        |

## Graph Drift And Delta

Existing feature graph only declared slash Skill No, sirface, no. Session Skill Catalog's state owner and protocol service. This achieves new `capability.session-skill-catalog`,`state.session-skill-catalog`, `service.skill-reference-catalog` And with Composer, conservation runtime, workspace/delivery The semantic side of the baseary.

## Boundary Decisions And Accepted Cases

| Boundary    | Decision                                                                         | Includes                                                    | Excludes/prunes                                  | Source                           |
| ----------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------ | -------------------------------- |
| Hot Update  | resident Session Do Not Update                                                   | Add Manual File, Settings Change Old Session Keep Directory | Do Not Document Watcher                          | User Confirm + CLI context guard |
| New Task    | Create new prewarm runtime and read the workspace current directory before ready | Manually added `SKILL.md`                                   | Do not use previous task Session/runtime catalog | User confirmation                |
| cold resume | Re-sweep with new runtime                                                        | app/Agent Restart, resudent action                          | No permanent permanence of the old directory     | Current CLI Resume Achieved      |
| Management  | Keep workspace real-time directory                                               | Settings All Manage Actions                                 | No session key                                   | User confirmation                |

| Case ID | Setup                                                         | Action                             | Assertions                                                                                                               | Evidence              | Status   |
| ------- | ------------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------- | -------- |
| S08-A   | New Draft/prewarm Add Manually Before Create Skill            | Open `/` and `$`                   | New at both entrances. Skill; Now, prewarm ready, former authority = workspace, and then that's what's going on. Session | UI + protocol         | accepted |
| S08-B   | S1 Add after initialization Skill                             | Open in S1 `/`, open new draft `/` | S1 does not appear; New Draft Display                                                                                    | UI + runtime/protocol | accepted |
| S08-C   | S1 runtime Before and after restarting disk directory changes | Reopen after restarting Picker     | Discard old results and show new runtime datalog                                                                         | UI + runtime event    | accepted |
| S08-D   | remote attachment/session Switch and old requests are late    | Switch                             | Clearing the initial frame; Only New workspace/session/runtime Result                                                    | UI + service params   | accepted |
| S08-E   | Draft from no prewarm to P1 ready                             | Keep/Reopen Picker                 | Request key to P1; taskId It's still full; Accept P1 runtime catalog only                                                | Composer + hook       | accepted |

## Verification

- Official Desktop E2E `conversation-session-v4-mention.test.ts` Write temporary in real workspace `.pixcode/skills/e2e-session-skill-catalog/SKILL.md`: Old Resident Session It's... `/`,`$` ♪ Don't even show up ♪ Skill; The same canonical entry after clicking on the new task `skill:` Candidates.
- latest passing artifact:`desktop-e2e-20260820-135214-127`. The VM represents the desktop local S08-A/B; Runtime restart, remote attachment, scope late result and prewarm key to continue forensics by fucused tests without impersonating unexecuted remote/restart combinations as Desktop E2E.

## Unresolved Questions

None. Whether Subagent and Common Catalog uses the same Session The life cycle is not part of this change and is audited separately.
