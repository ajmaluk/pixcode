#Agent directive

Here is the TypeScript Node.js Coding Agent CLI, supporting major models and operating systems. Generic task boundaries, spec, validation, and commit conditions follow [root AGENTS.md](../../AGENTS.md); this file supplements CLI-specific rules. The Node version is subject to the warehouse [mise.toml](../../mise.toml).

## Work specifications (most important)

- CLI spec is located in `apps/pixcode-cli/docs/design/v2/`; new features and behavior changes are updated first, bugfixes and pure refactorings are judged according to the root rules. The code and document paths without `apps/pixcode-cli/` below are relative to this directory.
- Before changing any tool (add, delete, schema, permissions, execution, prompt, adapter, event, UI/V4 projection, etc.), you must read and update `docs/design/v2/tool/00-tool-change-chain.md` and check according to the end-to-end link.
- Secondly, the test case is very important to prove whether the results are as expected.
- Functional documentation is updated to the final behavior, and existing specs are reused; bugfixes are left with regression evidence, and non-obvious root causes and anti-regression constraints are left with Chinese comments at repair points.
- Agent-friendly project, keep logs or interfaces so that the agent can completely take over the operation
- Prioritize long-distance tasks: The core agent loop is designed by default for complex tasks that can run continuously, without requiring tool calls for hard stops. Resource and security boundaries should be borne by clear conditions such as token/context limit automatic compaction, user cancellation, permission denial, tool timeout, output truncation, provider retry upper limit, etc.
- The default limit for a single source file is 800 lines. Confirmed stock over-limit files are accurately registered as row number alarms from the root `.oxlintrc.json`; do not mechanically split them to meet the number of rows, and reconstruct them only when there is real benefit from the separation of responsibilities. Other inspections are still strictly enforced.
- Constants such as strings and numbers should be extracted as named variables or constants, and literals should not be scattered directly in the business logic to facilitate modification and unified maintenance in one place.
- When modifying the database structure, the CLI leader must be synchronized and the migration carefully designed.
- Keyboard operations are given priority, and the core logic can be operated by keyboard. Mouse operation is a gain ability

## Tool specifications

- Before interacting with the operating system, you need to consider supporting windows, mac, and linux at the same time
- Keep the default publishing path to the standard Node.js CLI packaging method.
- The project's own environment variables are uniformly named with the `PIXCODE_` prefix, but do not add environment variables casually; before adding, you must first define the purpose, priority, error behavior and test coverage in the spec of `docs/design/v2`. Ability that can be expressed with configuration files, CLI parameters or session configuration, it is preferable not to make it an environment variable.

## Cross-platform compatibility principle

- All functions need to be designed for Windows, macOS, and Linux by default; do not just implement them according to the system behavior of the current development machine.
- Path processing preferentially uses Node.js standard library `path`, `url`, `fs` and other cross-platform APIs, and does not hand-write path separators, absolute path prefixes, newlines or temporary directory locations.
- Prefer using the parameter array form of `child_process.spawn` / `execFile` when running external commands to avoid relying on shell string concatenation, POSIX-specific syntax, pipes, redirections or built-in commands.
- When you need to call system commands, editors, shells, package managers or executable files, consider Windows `.cmd` / `.exe`, space paths, parameter escaping, environment variable case and shell differences.
- File system logic takes into account differences in case sensitivity, differences in permission models, differences in symbolic link support, differences in executable bits, differences in newlines, and path length limitations.
- Terminal interaction should be based on capability detection rather than assuming fixed terminal characteristics; color, TTY, Unicode, interactive input, window size and signal processing all need to have fallback routes for non-interaction or insufficient capabilities.
- When it comes to user directories, cache directories, configuration directories, temporary directories, and project directories, they should be obtained through clear cross-platform parsing logic and not hard-coded Unix-style directory structures.
- When adding capabilities related to system interaction, tests covering cross-platform differences should be supplemented or updated; for behaviors that cannot be verified in the current system, the remaining risks should be clearly stated in the implementation and description.

## Module boundaries and interface contracts

- Interaction between modules must be done through explicit, limited, and stable interfaces.
- Each module should be independently understandable, testable, and replaceable, and provide strict type declarations, interface definitions, or schema declarations to the outside world.
- Modules are not directly coupled to each other, but schedule each other through standardized contracts. The caller should not rely on the called module's internal implementation, directory structure, implicit global state, or undeclared conventions.
- The contract exposed by the module should clearly describe capabilities, inputs, outputs, error forms, state changes, and side effects.
- When data crosses process, storage, network, plug-in, tool call, or LLM boundaries, prefer using runtime-verifiable schema descriptions rather than just TypeScript types.
- When adding new interactions between modules, the interface contract should be completed first, and then the specific logic can be implemented.

## External I/O boundary convergence

- All external side effects must be uniformly observable, approved, canceled, retried, queued, audited and tested. Business logic only expresses intentions and does not directly touch the external world.
- All external I/O must be converged into an explicit infrastructure layer or adapter, including network requests, file system reads and writes, subprocess calls, environment variable reads, terminal input and output, caches, databases, system clipboard, and external service access.
- Except for the entry layer, infrastructure layer and adapter, business modules must not directly call underlying I/O APIs such as `fetch`, `http`, `fs`, `child_process`, `process.env`, etc., but should rely on the interfaces, services or adapters defined within the project.
- The I/O adapter must provide a stable type declaration or schema to the outside world, clarifying input, output, error type, timeout, cancellation, retry semantics, idempotence and side effect scope.
- Network access should be completed through a unified request portal to facilitate centralized management of timeouts, retries, backoffs, authentication, proxies, custom certificates, current limiting, logs, auditing and error normalization.
- File reading and writing should be completed through a unified file system entrance to facilitate centralized management of atomic writes, concurrency control, temporary files, queue writes, permission errors, path normalization and cross-platform differences.
- Subprocess execution should be completed through a unified execution entrance to facilitate centralized management of sandbox, permission approval, environment variables, timeout, cancellation, output truncation, streaming output and exit code normalization.
- When I/O operations require asynchronousization, queuing, retrying, degradation, or auditing, they should be handled at the I/O boundary layer and these mechanisms should not be scattered into business logic.

## Tools and Side Effects Contract

- Each tool should declare clear `inputSchema`, `outputSchema`, whether it is read-only, whether it is destructive, whether it is concurrency safe, maximum output size, timeout, cancellation semantics and permission requirements.
- The side effect scope of tool should be declared explicitly, such as `none`, `workspace`, `git`, `network`, `system`. Permission systems, sandboxes, and approval processes should read these claims and not rely on callpoint ad hoc guessing.
- Tools with side effects should try to declare idempotence and recoverable strategies to facilitate subsequent implementation of retry, rollback, queue execution and failure recovery.
- Large tool results should not be directly injected into the model context; they should be placed on disk or entered into artifact/storage, and only summaries, previews, and traceable references should be returned.
- External extensions such as MCP, plugin, subagent, etc. must be accessed through capability declaration, schema verification, namespace isolation and permission closure, and should not directly obtain internal module implementation capabilities.

## Sessions, Configuration and Observability

- Coding agent CLI should treat session, message, tool call, permission, checkpoint, queue and pending status as first-class status objects, supporting recovery, fork, rollback and concurrent sessions.
- TUI is only responsible for input collection, layout rendering and temporary interactive states, such as cursor, input box, scroll position and current pop-up window selection; business states such as session, mode, model, tool, todo, permission, checkpoint, etc. must not be saved in the TUI layer, but must be stored by server/bootstrap/core/session and delivered through explicit interfaces or session events.
- The fold/expand indicators in TUI always use `+`/`-` (collapse as `+`, expand as `-`), do not use `v` and `>`.
- Confirmation, selection, input, progress, error recovery and other capabilities related to user interaction should be designed as stable interactive request/response interfaces or session events for TUI and PixCode Protocol V4 clients; different clients are only presentation and transmission adaptation layers, and the interaction process should not be written in a single front end.
- All task executions must carry a propagable `traceId`. `traceId` corresponds to the complete task chain of a top-level session by default. Sub-session, subagent, retry tasks, background queue tasks and asynchronous I/O created within the session should all belong to the same `traceId`.
- `traceId` is located above `sessionId`; `sessionId`, `turnId`, `messageId`, `toolCallId`, `spanId`, `parentSpanId`, etc. should be used as structured sub-identities under `traceId` to restore the complete call chain.
- All modules, services, adapters, tool runtimes, provider clients, I/O adapters and permission judgment logic should receive and continue to pass the unified execution context, and should not discard, overwrite or temporarily generate unrelated `traceId` midway.
- Any asynchronous task, tool call, external I/O, cross-module call or sub-session that cannot be associated with `traceId` is considered unobservable behavior and should be avoided.
- Providers, models, MCPs, storage, network proxies, and certificates should all be accessed through adapters; session-core should not hard-code specific vendors, transport protocols, or deployment environments.
- Configuration needs to have clear levels and priorities, such as system, user, project, session, CLI parameters and environment variables; security-related configurations should be able to trace their sources.
- Embrace the specifications of `.agents Protocol` and `AGENTS.md`; subsequent design, especially related capabilities such as configuration discovery, configuration reading, priority resolution, etc., need to be compatible with `.agents Protocol` by default.
- Retaining the debugging and observation entrance from the first version, covering model request, context composition, token/cost, tool call, I/O, permission judgment, retry, queue backlog and queue discarding.
- Logs, traces, and debug output should avoid leaking keys, tokens, private data, and complete user content; when highly sensitive information is required, you must explicitly enter the controlled debug path.

## Error handling takes precedence

- Errors are first-class design objects. When adding new features, priority must be given to failure paths, error attribution, propagation methods, and end-user prompts.
- The default is to let errors bubble up until they reach a layer that is actually capable of handling it. Do not let low-level modules swallow errors arbitrarily, continue execution after just printing logs, or convert errors into ordinary strings in advance.
- Catch errors only if they can be recovered, retried, downgraded, supplemented with context, transitioned to a user-actionable prompt, or at the CLI entry boundary.
- When throwing or wrapping errors, the original error cause should be retained and necessary context should be added to avoid losing the call chain and system error information.
- Users can perceive the deep state of the system; errors, waits, retries, permissions, models, tools and I/O states should be exposed up the call chain to user interfaces such as CLI/TUI while avoiding leakage of keys, privacy and complete original content.
- The underlying business module should not directly call `process.exit`, directly output errors to the terminal, or determine the final exit code; the CLI entry layer is responsible for uniformly formatting errors, outputting prompts, and setting exit codes.
- Do not rely on error text for process judgment; when it is necessary to distinguish error types, use stable error types, error codes or structured fields.
- Tests should cover critical failure paths, especially common CLI errors such as missing configurations, insufficient permissions, network failures, file system exceptions, illegal user input, and external command failures.

## Submission specification

- Create a separate commit for each feature level change.
- Don't mix unrelated features, refactorings, dependency updates, and formatting tweaks in the same commit.
- Keep submissions small enough to allow for independent review.
- When a feature change involves multiple files, submit these files together.
- If a task requires changes at multiple functional levels, split into separate commits in the order they should be reviewed.

## verify

The following command is executed from the root directory of the z-code warehouse; if it is already in `apps/pixcode-cli`, omit `--dir apps/pixcode-cli`.

- CLI code changes, in addition to the root verification matrix, run `pnpm --dir apps/pixcode-cli typecheck`, `pnpm --dir apps/pixcode-cli lint`, and tests of affected CLI packages and callers. Use the CLI's own package scripts / Turbo selection range, not the root `pnpm test:unit:affected` instead.
- When the scope of impact cannot be reliably determined, or when the CLI public configuration or test infrastructure is modified, run `pnpm --dir apps/pixcode-cli test`. It will not be run again after passing necessary checks; pure documents, environment blocking, and submission conditions all follow the root rules.
