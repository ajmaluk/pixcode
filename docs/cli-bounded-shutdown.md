# PixCode CLI Bounded Shutdown Specification

> Status: accepted, 2026-07-22.

Protocol CLI lifecycles are defined by the [Agent Server spec](../apps/pixcode-cli/docs/design/v2/pixcode-protocol-agent-server.md#protocol-process-life-cycle): deadlines start from the first EOF/signal/fatal error and cover startup and in-flight requests, without depending on `run()` returning to start the watchdog. Existing rules for one-shot commands and plugin-host remain below unchanged.

## Feature/change summary

| Field              | Decision                                                                                                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Change             | Fix one-shot CLIs being kept alive permanently after model completion by inherited pipes, dangling Browser closes, or other adapter handles                                                                  |
| User-visible entry | `pixcode --prompt`, `--target`, and TUI exit; Desktop/remote hosts reuse the same session cleanup invariants                                                                                                 |
| State owner        | Execution adapter holds command process groups and stdio; managed CDP adapter holds Chromium; session facade orchestrates teardown; CLI entry holds only the final exit boundary                             |
| Success criteria   | Normal cleanup first; when any external close never settles, PixCode CLI still ends within a fixed cap, without waiting for orphan processes to die naturally                                                |
| Out of scope       | Pure-Node cross-platform guarantees to kill arbitrary third-party processes already `setsid`/daemonized and detached from original process groups; changing desktop continuous / mobile replayable semantics |

## Clarification log

| Question                                                   | User input / field evidence                                                                                             | Fixed boundary                                                                                                                                                           |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Is fixing only inherited pipes enough                      | Still reproduced after separately packaging `fix(cli): clean up inherited subprocess pipes`                             | Shutdown must cover execution, browser, MCP, and CLI entry, without treating pipe fixes as global teardown                                                               |
| Should direct `process.exit()` be the main fix             | Teardown logs can complete, but the Node event loop may still be kept alive by unknown handles                          | First perform bounded cleanup of all known resources; only force-exit via watchdog when `run()` has returned and the event loop remains alive                            |
| Does `run()` returning always mean the process should exit | After `__pixcode-plugin-host` MCP `server.connect()` completes, `main()` returns, but stdio service should keep running | The watchdog belongs only to one-shot CLIs; plugin-host lifecycle is held by MCP stdio/parent process and does not enter the one-shot exit policy                        |
| Must arbitrary daemons be killed                           | After POSIX new sessions / Windows reparenting, parent PIDs or original PGIDs no longer suffice for addressing          | Best-effort kill same-group descendants; when ownership is lost, destroy local pipes and guarantee CLI exit, with OS-level absolute containment as a separate capability |

## Boundary decisions

| Boundary                 | Decision                                                                                                                                                                                                               | Prohibited behavior                                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| root shell `exit`        | Means only that the direct child process ended, not that execution pipes/descendants completed                                                                                                                         | Must not remove background executions from active ownership immediately while pipes lack EOF                                      |
| foreground pipe drain    | Wait at most a finite drain; then clean up the process group and destroy local read streams                                                                                                                            | Must not block prompts with unbounded `await closePromise`                                                                        |
| background session close | Even if the group leader already exited, continue sending TERM/KILL to the original process group; finally destroy pipes                                                                                               | Must not skip cancel because `exited === true`                                                                                    |
| runtime admission        | Teardown's first beat closes background notification/model wake admission                                                                                                                                              | Must not let execution cancel terminal events open new model turns during database shutdown                                       |
| resource teardown        | Browser session, Execution, MCP, and Node REPL broker each tolerate faults with deadlines; one failure must not skip other resources                                                                                   | Must not serially `await` a never-settling close and stop permanently                                                             |
| managed Chromium         | Context, browser, and late launch all use bounded closes; the CLI adapter still handles best-effort reclamation                                                                                                        | Must not let dangling `context.close()` or `browser.close()` block execution cleanup                                              |
| CLI entry                | After one-shot command `run()` returns, set an unref watchdog; when the event loop drains naturally it does not trigger, otherwise force-exit preserving the existing exit code                                        | Must not `process.exit()` early while model responses/stdio output remain incomplete                                              |
| plugin-host entry        | After `__pixcode-plugin-host` successfully starts the MCP server, stdio/parent process decides survival and shutdown without registering the one-shot CLI watchdog; initialization failures still force-exit boundedly | Must not treat valid MCP server stdio handles as leaks, nor let handles left by failed plugins keep the process alive permanently |

## Domain scope and high-risk cross-products

The main domain is architecture/process boundary, background Bash lifecycle, managed Browser lifecycle, and CLI release.

| Cross-product                                           | Risk                                                                                                        | Handling                                                                              |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| background Bash × root exited × inherited stdout/stderr | `close` events depend on grandchild EOF, keeping the CLI alive permanently                                  | accepted: retain ownership, kill group, destroy streams                               |
| detached descendant × lost PGID                         | Third-party services remain alive and original pipes lack EOF                                               | accepted: local release + CLI watchdog; process reclamation promises only best-effort |
| BrowserContext close × WS/SSE pages                     | Playwright close may never resolve                                                                          | accepted: per-operation deadlines, continue execution/MCP cleanup                     |
| normal prompt × unknown active handle                   | All known teardown ended but the event loop is non-empty                                                    | accepted: entry watchdog                                                              |
| plugin-host × MCP stdio active handle                   | After `server.connect()` returns, stdio handles are service-survival conditions, not one-shot command leaks | accepted: skip CLI exit watchdog, exit naturally after parent closes stdin            |
| desktop/mobile/remote delivery × cleanup                | Mistakenly expanding host cleanup into conversation replay rules                                            | pruned: do not change protocol, snapshot, queue, clientMode, or deliveryKind          |

## State sequence

```text
model terminal
  -> runtime.beginShutdown()          # seal new notification/model wake
  -> [browser session | execution | MCP | REPL broker] bounded cleanup
       | timeout/error on one stage
       +---------------------------------> other stages still run
  -> session store close
  -> CLI-owned browser runtime bounded close
  -> run() returns exitCode
  -> process role
       | one-shot CLI  -> unref exit watchdog
       |                  | event loop empty -> natural exit
       |                  + handles remain   -> process.exit(existing exitCode)
       + plugin-host   -> MCP stdio owns lifetime -> parent closes stdin / signal exits
```

## Candidate combinations and pruning

| Case       | Setup / action                                                          | Assertions                                                                                         | Classification / evidence                                         |
| ---------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| CLI-SD-001 | Foreground wrapper exits, grandchild inherits pipe                      | After finite drain, grandchild group is cleaned; streams destroyed; result closed                  | accepted; real-process integration                                |
| CLI-SD-002 | Background wrapper exits, grandchild inherits pipe, then session close  | Task still running before close; cancelled/killed after close, CLI not kept alive by pipe          | accepted; real-process integration                                |
| CLI-SD-003 | Grandchild creates a new session/process group and keeps holding pipe   | Local pipe finally destroyed, close bounded; no claim to necessarily kill escaped processes        | accepted; real-process integration + finally fixture cleanup      |
| CLI-SD-004 | BrowserContext `close()` never settles                                  | Browser close still attempted; Execution/MCP cleanup still executes                                | accepted; adapter/session focused test                            |
| CLI-SD-005 | `browser.close()` or app `close()` never settles                        | Prompt/TUI cleanup returns; entry watchdog force-exits with original exit code                     | accepted; CLI focused test                                        |
| CLI-SD-006 | All closes normal, event loop drains naturally                          | Watchdog is unref and does not artificially delay normal exit                                      | accepted; CLI focused test                                        |
| CLI-SD-007 | Windows process tree                                                    | `taskkill /T /F` best-effort, pipe fallback and watchdog identical                                 | accepted pairwise; current macOS cannot verify taskkill on-device |
| CLI-SD-008 | Mobile replayable / remote identity full permutations                   | Cleanup does not read or change delivery/workspace state                                           | pruned; host-side invariant                                       |
| CLI-SD-009 | Plugin-host `main()` returns after MCP connect, parent keeps stdin open | Host remains alive beyond the one-shot watchdog deadline; exits normally after parent closes stdin | accepted; real CLI subprocess integration + SEA smoke             |
| CLI-SD-010 | Plugin-host initialization holds stdin then throws                      | Failure exit code retained, bounded force-exit via watchdog                                        | accepted; real CLI subprocess integration                         |

## Coverage matrix / E2E handoff

- Conversation background catalog: `BG40`, focused adapter/runtime coverage, no new GUI E2E.
- Browser Use matrix: `BCP-212` / `HCDP-013`, covering dangling closes and subsequent cleanup.
- The CLI layer centers on real subprocess integration and Node focused tests; plugin-host must cover "remains alive with stdin held beyond the watchdog deadline, exits after stdin closes"; GUI E2E cannot provide stronger evidence than process PID/pipe handles.
- Linux/Windows await CI for corresponding process-tree on-device tests; macOS locally verifies POSIX PGID, detached escape, and final bounded exit.
