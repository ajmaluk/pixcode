# Conversation Session Fault E2E Coverage Matrix

This article aligns the product fault cases in [conversation-session-environment-fault-catalog.md](./conversation-session-environment-fault-catalog.md) with the subsequent WDIO E2E coverage status one by one.

Core caliber: fault case must first have a product conclusion before a stable assertion can be written. `decision-needed` cannot be disguised as `covered`; `covered` must have independent setup/action/assert and automation evidence.

## Override status definition

| Status            | Meaning                                                                                       |
| ----------------- | --------------------------------------------------------------------------------------------- |
| `decision-needed` | Product expectations are not confirmed and stable assertions cannot be written                |
| `missing`         | The product expectation has been accepted, but there is no independent automation assertion   |
| `covered`         | Already covered by independent automation assertions                                          |
| `failing`         | There are automated probes, but the current implementation does not meet product expectations |
| `partial`         | Only weak assertions or covering adjacent semantics cannot be considered a complete proof     |
| `ignored`         | The product confirms that the current version is not covered                                  |
| `invalid`         | The product confirms that the combination was cut off by the prefix rule                      |

## Fault test abbreviation

The fault spec can be registered in the form of `manual-review/pending` before the official directory; pending is still counted as `missing` and cannot be counted as `covered`.

| Abbreviation | Spec                                                                                                           |
| ------------ | -------------------------------------------------------------------------------------------------------------- |
| NQ           | `packages/desktop/test/e2e/conversation-session/queue/conversation-session-turn-error-queue-preserved.test.ts` |

## Current statistics

| Scope                          | Quantity |
| ------------------------------ | -------: |
| product fault rows             |       40 |
| decision-needed                |       36 |
| missing accepted faults        |        4 |
| covered                        |        0 |
| failing probes                 |        0 |
| partial                        |        1 |
| ignored                        |        0 |
| invalid                        |        0 |
| automation abbreviations       |        1 |
| cited automation abbreviations |        1 |
| specs with test declarations   |        1 |
| specs with skip/only           |        0 |

## N. Model/API request failure

| ID  | Coverage Status | Automation | Notes                                                                                                                                                                                                                                                |
| --- | --------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| N01 | decision-needed |            | Main model request returns 401/403                                                                                                                                                                                                                   |
| N02 | decision-needed |            | provider is not configured or API Key is missing                                                                                                                                                                                                     |
| N03 | decision-needed |            | Master model request returns 429                                                                                                                                                                                                                     |
| N04 | decision-needed |            | Main model request returns 502/503                                                                                                                                                                                                                   |
| N05 | partial         | NQ         | Both formal isolation and default playback pass: retain queue after 500, pause automatic consumption, and resume after explicit continuation; provider message/code and error card have not been independently asserted, excluding complete coverage |
| N06 | decision-needed |            | DNS/connection refused, response header not obtained                                                                                                                                                                                                 |
| N07 | decision-needed |            | Request timeout, no response header for a long time                                                                                                                                                                                                  |
| N08 | decision-needed |            | 200 but the response is not a valid model JSON/SSE                                                                                                                                                                                                   |
| N09 | decision-needed |            | title/sidecar request failed                                                                                                                                                                                                                         |

## S. SSE streaming failure

| ID  | Coverage Status | Automation | Notes                                                                                                                            |
| --- | --------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------- |
| S01 | decision-needed |            | Response headers returned but no SSE event post-disconnect                                                                       |
| S02 | decision-needed |            | `message_start` / thinking stall has pending diagnostic; only the current facts are used, regardless of covered                  |
| S03 | decision-needed |            | stall after text delta has pending diagnostic; partial final product semantics still need to be confirmed                        |
| S04 | decision-needed |            | SSE event JSON malformed                                                                                                         |
| S05 | decision-needed |            | provider sends error event in SSE                                                                                                |
| S06 | decision-needed |            | The six types of cutoffs have real idle-timeout/recovery diagnostic; the final UI/exhaustion semantics are still to be confirmed |
| S07 | decision-needed |            | provider continues to send late SSE event after stop                                                                             |

### Confirmed recovery of sub-boundary evidence

| ID     | Coverage Status | Automation        | Notes                                                                                                                                                                                                                                        |
| ------ | --------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S02-R1 | partial         | Core focused unit | reasoning-only retryable interruption/idle timeout has proven safe anchor point, new assistant message id and discard event; pending fault-stream E2E has been supplemented, but is still not counted in top-level fault coverage statistics |

See [conversation-session-sse-stall-e2e-diagnostic.md](./conversation-session-sse-stall-e2e-diagnostic.md) for assertions and evidence boundaries for pending diagnostics. It covers the real Desktop → Host → CLI → provider → V4 UI link, but does not register the fault automation abbreviation before the top-level product conclusion is confirmed, and it is still not included in the coverage.

## C. Compact fault alias

`C01-C03` is the environmental fault perspective alias of the primary path `F09/G11/G12`. They do not add additional unique product cases, but must be consistent with the decision status of the source case.

| ID  | Coverage Status | Automation | Notes                                                                                                                                                                         |
| --- | --------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C01 | missing         |            | F09: Both the streaming main leg and the non-stream fallback leg of manual compact failed (ruled: completed + failed marker + retry, stable assertion E2E to be supplemented) |
| C02 | missing         |            | G11: Automatic compact failed 3 times in a row (ruled: continue uncompressed execution + circuit breaker, pending stability assertion E2E)                                    |
| C03 | missing         |            | G12: Automatic compact is stopped (ruled: aligned with normal stop, pendingAction leaving timeline, stable assertion E2E to be filled)                                        |

## D. File system/storage failure

| ID  | Coverage Status | Automation | Notes                                                                                                                                                                                                             |
| --- | --------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D01 | decision-needed |            | session history written to ENOSPC                                                                                                                                                                                 |
| D02 | decision-needed |            | The disk is full when the tool is writing the workspace file; current fault injection is limited to parent directory creation, non-atomic writing or deletion, and the default atomic temp/rename is not injected |
| D03 | decision-needed |            | When saving provider settings app data permission denied                                                                                                                                                          |
| D04 | decision-needed |            | The session snapshot file is corrupted when starting recovery                                                                                                                                                     |
| D05 | decision-needed |            | Long-term streaming log/artifact writing failure                                                                                                                                                                  |

## L. App life cycle/process failure

| ID  | Coverage Status | Automation | Notes                                            |
| --- | --------------- | ---------- | ------------------------------------------------ |
| L01 | decision-needed |            | The user switches to another app or minimizes    |
| L02 | decision-needed |            | Close the current window without exiting the app |
| L03 | decision-needed |            | Exit the app and reopen it                       |
| L04 | decision-needed |            | renderer reload/crash                            |
| L05 | decision-needed |            | host process crash/restart                       |
| L06 | decision-needed |            | agent process crash/exit                         |
| L07 | decision-needed |            | system sleep/wake                                |
| L08 | decision-needed |            | app close/exit during compacting                 |

## W. Workspace / Tool external changes

| ID  | Coverage Status | Automation | Notes                                                              |
| --- | --------------- | ---------- | ------------------------------------------------------------------ |
| W01 | decision-needed |            | workspace directory was deleted or renamed                         |
| W02 | decision-needed |            | The target file in tool read/write was modified/deleted externally |
| W03 | decision-needed |            | git repo does not exist or dirty state changed                     |
| W04 | decision-needed |            | remote workspace SSH/WSL/Docker connection lost                    |
| W05 | decision-needed |            | User closes or switches session when permission request is pending |

## X. Cross-session fault isolation

| ID  | Coverage Status | Automation | Notes                                            |
| --- | --------------- | ---------- | ------------------------------------------------ |
| X01 | decision-needed |            | A running, B active, A main model request failed |
| X02 | decision-needed |            | A compacting, B active, A compact failed         |
| X03 | decision-needed |            | A error, B active, switch back to A              |
