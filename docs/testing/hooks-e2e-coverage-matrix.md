# Hooks E2E Coverage Matrix

## Feature Summary

| Field                 | Value                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| Change                | Make 7 existing Hooks events a fully configured, implementable, observable, reversible life cycle      |
| User-visible surfaces | Settings > Hooks; conversation runtime; plugin hook read-only source                                   |
| Existing docs         | `docs/hooks-runtime-contract.md`,`docs/hooks-implementation-analysis.md`,`docs/plugin-hooks-compat.md` |
| Existing owners       | Agent HookRunner/configured runner; HooksService; HooksSection; plugin protocol                        |
| Out of scope          | New events; prompt/agent/http;`if`,`once`,`asyncRewake`; Legacy Implicit Execution                     |

## Clarification Log

| Round | Question                                                                          | User answer                                                                                                       | Boundary fixed                                             | Follow-up needed |
| ----- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ---------------- |
| 1     | Whether to extend the current period to all hook event types                      | "Only seven existing hooks are currently supported"                                                               | Only 7 existing events are covered                         | no               |
| 1     | Whether to validate and add the whole on an event-by-incident basis E2E lifecycle | "Ensure that these seven hooks are functional, tested and added an e2e case lifetime test to the whole of Hooks." | 7 Focus case + 1 window-level combination                  | no               |
| 0     | How to set pages and sources                                                      | Implementation as per confirmed programme                                                                         | `.pixcode` Editable, plugin-read-only, high-profile import | no               |

## Domain Scope

| Domain                   | Include?            | Reason                                                                            | Primary sources                                                 |
| ------------------------ | ------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Agent runtime/config     | yes                 | Determines whether Hook is actually implemented and affected turn/tool            | `apps/pixcode-cli/packages/{contracts,core,adapters,bootstrap}` |
| Permission/tool          | yes                 | 4 tool events cross-check, permission, success/failure                            | `apps/pixcode-cli/packages/core/src/tool/executor`              |
| Conversation/session     | yes                 | SessionStart, UserPromptSubmit, Stop in turn Lifecycle                            | `apps/pixcode-cli/packages/core/src/runtime`                    |
| Settings UI/source       | yes                 | User needs configuration `.pixcode` & View plugin hooks                           | `packages/{services,ui}`                                        |
| Mobile remote/replayable | representative only | Hook is sharing Agent Runtime execution, no change stream/snapshot/queue Semantic | Invariant                                                       |

## State Owners

| State / fact                           | Authority                                   | Mirrors / caches         | Evidence                                       |
| -------------------------------------- | ------------------------------------------- | ------------------------ | ---------------------------------------------- |
| Hook Configuration for Current Session | Agent runtime snapshot                      | Settings UI File View    | runtime Hook events, Hook trace file           |
| `.pixcode` Hook Configuration          | user config file; Project Show Only Editors | hooksStore               | Documentation round-trip, service/runtime test |
| Plugin Hook Effective Status           | Agent plugin resolver                       | pluginManagementStore    | `plugins/list` payload, runtime trace          |
| Hook Implementation Results            | HookRunner + event-specific consumer        | session event projection | tool result/model request/trace file           |

## Dimensions And Pruning

| Dimension      | Values                     | Decision                                                                    | Reason                                                             |
| -------------- | -------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Event          | 7 existing events          | accepted all                                                                | Users specifically request to be available on a case-by-case basis |
| Hook source    | user/project/plugin/legacy | user+plugin runtime; project/legacy Not implemented                         | To prevent workspace from being carried out in silence at will.    |
| Hook type      | process/command            | accepted                                                                    | Current Runtime                                                    |
| Execution mode | process/command sync/async | E2E Argv, Shell and fire-and-forget Path                                    | Executor capability must have a window level of evidence.          |
| Client         | desktop/mobile Web         | E2E Representative desktop-continuous; Share UI for response/type testing   | Do not change the mobile replayable business status                |
| Platform       | macOS/Linux/Windows        | argv/shell A single measure by Export Port; macOS Run with Linux Docker E2E | Still can't prove that Windows                                     |
| Provider       | case-local DeepSeek replay | accepted representative                                                     | Hook semantics have nothing to do with provider                    |

Crop:

- Do not make all seven events with the Tool, Mode, provider, theme, locale as Cartesian.
- E2E Node recorder: `process` Covers events of seven, `command` Sync / Step on Shell and fire-and-forget Paths; Do not expand to a duplicate group of 7 events x 3 execution mode.
- `PreToolUse` and `PermissionRequest` Use of successful tools requiring approval; `PostToolUseFailure` Use the tool to determine failure.
- Plugin display and legacy import is evidenced by the settings page/service funded tests; Whole... E2E Focus on the runtime closed ring.
- Web Reuse Same HooksSection and Agent Runtime, no new independent runtime, no change `desktop-continuous` / `web-remote-replayable` Boundary.

## Accepted Cases

| Case ID  | Setup                                                                                          | Action                                                 | Assertions                                                                                                                                                | Evidence                                                     | Status  |
| -------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------- |
| HK-01    | SessionStart process hook                                                                      | Create new session and start it                        | hook, run it once only; source/stdin/context Correct.                                                                                                     | `hooks-seven-events.test.ts`,`runtime-hooks.test.ts`         | covered |
| HK-02    | UserPromptSubmit process hook                                                                  | Commit Prompt                                          | Prompt field is correct; block/context Entry into force                                                                                                   | `hooks-seven-events.test.ts`,`runtime-hooks.test.ts`         | covered |
| HK-03    | PreToolUse process hook                                                                        | Model Call Tool                                        | matcher, updatedInput/deny/context Entry into force; Deny Early Return Still Save Contact                                                                 | `hooks-seven-events.test.ts`,`tool-executor-trace.test.ts`   | covered |
| HK-04    | PermissionRequest process hook                                                                 | ask permission tool                                    | hook allow/deny/modify Replace Broker                                                                                                                     | `hooks-seven-events.test.ts`,`tool-executor-trace.test.ts`   | covered |
| HK-05    | PostToolUse process hook                                                                       | Tool Success                                           | `tool_response` is the complete output; Contact to enter the next request                                                                                 | `hooks-seven-events.test.ts`,`tool-executor-trace.test.ts`   | covered |
| HK-06    | PostToolUseFailure process hook                                                                | Tool Drop Wrong                                        | string error/is_interrupt; effective                                                                                                                      | `hooks-seven-events.test.ts`                                 | covered |
| HK-07    | Stop process hook                                                                              | The end of the final inspection is nearing completion. | transcript/last Message correct; block removable with maximum of 3 consecutive times                                                                      | `hooks-seven-events.test.ts`,`runtime-hooks.test.ts`         | covered |
| HK-LC-01 | Separating user configuration 7 events protocol fixes change, approval, success, failure chain | Start from UI and wait for final marker                | 7 Events, three modes of implementation, compatibility stdin, Pre/Permission Two-tier input changes, allow, successful/failed contact and eventually idle | desktop UI + runtime file + isolated/default replay requests | covered |
| HK-EF-01 | PreToolUse, enter in degrees, and return illegal updatedInput Request MissionRequest Danny     | Provider Triggers Three Times                          | Handler was not executed; Each precontext that fails earlier is attached to the batch; PermissionReQuest only triggers in ask path                        | desktop runtime file + provider-visible tool results         | covered |
| HK-ST-01 | Stop block; fixture provides only initial and three rerun responses                            | Stop cap marker                                        | Stop executes 4 but only 3 runs; No. 4 context not to enter new requests; Final response and idle correct                                                 | request count + trace + desktop UI                           | covered |
| HK-UP-01 | Synchronise process block and step                                                             | Sending protocol block marker                          | Synchronization of block end before model; Stepcommand Start/complete but output does not change current boundary                                         | zero main request + trace + desktop UI                       | covered |

Supplementary to the border of return:

- `command async:true` Immediate return, neglect of background decision-making and termination of execution and recording of caller cancellation `outcome: "cancelled"`.
- `PermissionRequest` Validate deny and allow + separately `updatedInput`/`updatedPermissions` Map.
- Runtime hooks are empty after plugin visible closes; Plugin Details remain in `plugins/list`, to set the page to read only to display the closed state.

## Full-chain Hooks Suite

Official spec:

`packages/desktop/test/e2e/conversation-session/hooks/conversation-session-hooks-lifecycle.test.ts`

Case-local artifacts:

- Provider fixture: `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-hooks-lifecycle.json`
- Manifest: `packages/desktop/test/e2e/fixtures/cases/conversation-session/conversation-session-hooks-lifecycle.json`
- File fixture: WDIO Isolation. HOME It's the one who's going to be here. `~/.pixcode/cli/config.json` Write books; spec in default workspace write Node recorder/trace, restore user config after completion and remove workspace products.
- Timing:`fast-text`. Hook Run & File Claim Not Reliance SSE cadence.

Ben seite's setup/action/assert:

1. Setup: 7 incidents point to the same `process` recorder; SessionStart/UserPromptSubmit Also hang Sync and Step `command`. Reader adds readable content compatible with stdin, execuator, phase and transcript to the track.
2. Action: Run in turn full-chain, early-failure, Stop Cap and Prompt block four new sessions.
3. Assert:
   - Sets the page Hooks navigation to reach, and seven configured events are rendered into configuration lines.
   - All seven events in the process track; SessionStart/UserPromptSubmit/Stop One at a time.
   - Pre/Permission/Post (a) Sharing a chain of success with the same tool use; Two-tier modified final input into handler, PostTooluse complete `tool_response`.
   - The failed chain produces PostToolUseFaiIure, Error is a string, recoverytext into the next request.
   - Pre Deny, illegal. updatedInput I'm not sure if I'm going to be able to do this, but I'm not going to be able to do this.
   - Stop runs for up to three consecutive times; The fourth execution of Hook will not be initiated.
   - Synchronise command real shell execution; Output does not change the event that continues after the stepcomand is finished.
   - Each case eventually UI returns idle; The case that requires a model shows the final marker.

## Lifecycle Decision

- `manual-review/pending`: Not used. 7 Events and their effects have been clearly identified by the users and official deterministic replay case is prepared directly.
- `e2e:promote`: Not used; Case is not a live probe to be determined manually.
- `e2e:fixture:check`: Yes, I will.
- isolated case-local Replay: must run, prove non-dependent.
- Difault replay: Must run.
- Docker: First order of business. replay-isolated Certification; It's only available once. `e2e:docker:admit` Add conversion preset.
- End of door: `pnpm --filter @pixcode/desktop typecheck:e2e`,`pnpm typecheck`,`pnpm lint`.

## Verification Record

2026-07-13 full-chain suite:

- `e2e:fixture:check`\_: adopted, case-local The number of sixtures is 15.
- isolated case-local replay:4 cases / 4 passing; artifact `desktop-e2e-20260713-110936-723`.
- default replay:4 cases / 4 passing; artifact `desktop-e2e-20260713-111026-804`.
- Docker List replay-isolated: Linux/amd64 4 Cases / 4 pasing; artifact `desktop-e2e-20260713-111159-34015`.
- Focused core: 3 files / 64 testes, covering seven incident contracts, runtime stop caps, tool implementation track, Permission/updatedInput/Failure early.
- settings/service:2 files / 10 tests, overwrite save, start, workspace education, compatible import, plugin group presentation and command async/shell Go round and round.
- Static door ban: `typecheck:e2e` Root level `pnpm typecheck`,`pnpm lint` Adopted; Int is 0 error.

Here's an extension. full-chain Historical baseline, inaction HK-EF-01, HK-ST-01, HK-UP-01 Evidence of completion; Adds a new case to add independent replay record after it is achieved.

- `e2e:fixture:check`: Adopted.
- isolated case-local replay: pass, 1 case / 1 agreement group; artifact `desktop-e2e-20260710-061853-992`.
- default replay: auto parsing comon + through, manifest case-local fixture; artifact `desktop-e2e-20260710-061945-862`.
- Docker List replay-isolated\_: adopted, Linux/amd64 1 case / 1 passing; artifact `desktop-e2e-20260710-062035-75778`.
- Focused core: 4 files / 62 tests, covering 7 event parameterized contracts, matcher, disabled, stdout, async cancelled, PermissionRequest deny/modify, PreToolUse deny context and Stop run the limit.
- settings/service:4 files / 23 testes, covering permanence toggle, source authenticity, `statusMessage` Edit, Legacy Import and plugin read-only displays.
- Three times. WDIO Electron teardown appears after the test has been completed ContextId destroyed; The exit code is still 0, Hook Lifecycle asserts that it is all finished, and the warning is recorded as E2E Harness clean-up problem, not counting Hook failed.
