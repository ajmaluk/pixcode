## Core Principles

- Before adding or changing behavior, update the corresponding spec first; create the directory when it does not exist. Define the product rules, state owner, interfaces, and acceptance scenarios first, then implement the code.
- Follow the currently checked-out source code, `package.json`, and architecture policy. Instructions should retain only the features, commands, and files the current repository provides; when removing a feature, clean up references in instructions and skills at the same time.
- When locating a problem, investigate the cause first unless a code change was explicitly requested. Combine source code, logs, and runtime evidence to distinguish confirmed causes from hypotheses still to be verified.
- Preserve local changes unrelated to the task; do not restore removed modules or internal dependencies on your own.

## Commands & Repository Structure

Before starting work, run `node scripts/check-workspace-freshness.mjs` to check the baseline. The Node version follows `mise.toml`.

The following commands run from the repository root:

| Purpose                       | Command                                                                   |
| ----------------------------- | ------------------------------------------------------------------------- |
| Type check                    | `pnpm typecheck`                                                          |
| Lint                          | `pnpm lint` / `pnpm lint:fix`                                             |
| Format check                  | `pnpm fmt:check`                                                          |
| Desktop development           | `pnpm dev:desktop`                                                        |
| Web development               | `pnpm dev:web`                                                            |
| Pre-push checks               | `pnpm verify:pre-push` (workspace, Lint, schema, and architecture checks) |
| Architecture check            | `pnpm architecture:check --changed`                                       |
| Module reading pack           | `pnpm architecture:context <module-id>`                                   |
| Unused dependencies & exports | `pnpm knip`                                                               |
| Export reference query        | `pnpm dep:refs --list-exports <file>`                                     |

App business unit tests are retired; do not add or restore App business unit test/spec files or `contract.test.ts`; CLI, CUA, E2E, browser acceptance, and engineering gate tests are retained. Engineering Vitest uses `pnpm test:engineering <file>`, pushes automatically run `pnpm test:engineering:affected --scope push`, and CLI/CUA use each package's own entry points, not full runs by default. See the [Test Spec](docs/testing/unit-test-quality.md) for scope and the [pre-push notes](docs/testing/pre-push-hook.md) for the push contract.

Test entry points follow the target package's current `package.json` and actual test files; do not assume a unified unit-test or E2E command exists.

- `packages/desktop`: Electron main, host, renderer.
- `packages/web`, `packages/server`: Web client and server.
- `packages/ui`: shared React components, hooks, and Zustand store.
- `packages/services`: business services; `packages/rpc`: RPC framework.
- `packages/shared`: shared protocols and types; `packages/client`: Agent client SDK.
- `apps/pixcode-cli`: Agent CLI and runtime.
- `CONTEXT.md`: plugin store domain glossary; read before changing related UI.
- `DESIGN.md`: UI design spec; read before changing UI.

## Implementation & Verification

- Code changes use `.agents/skills/architecture-governance/SKILL.md`; run the architecture check first, then read the target module's controlled context.
- Avoid duplicate state and multiple write paths. Make the sole owner, interfaces, dependency direction, event order, and idempotency boundaries explicit; do not use timeouts to mask synchronization problems.
- For App behavior changes, update the spec first and settle the E2E, browser acceptance, or repeatable runtime scenario; for interaction changes, maintain E2E before changing the implementation. For engineering tooling and CLI/CUA, add their regression tests first. Actually run the necessary verification, and state truthfully when something was not run or the environment is limited.
- When fixing a bug, use concise English comments to explain the cause and the basis for the fix. When a design flaw is found, align with the user first instead of continually adding fallback branches.
- English only: comments, log messages, error strings, script output, test names and descriptions, specs, and documentation are written in English throughout the repository. Localized strings belong only in locale resources, localized matching patterns, and test fixtures; CJK elsewhere is a defect.
- PR descriptions must explain the background, design intent, and before/after behavior; when they include a bugfix, explain item by item the trigger scenario, root-cause evidence, fix mechanism, and regression verification, linking existing ticket URLs where possible. Mark unconfirmed root causes or introducing commits truthfully; do not infer attribution from module or timing proximity.
- For designs involving state, timing, remote, or asynchronous synchronization, show the owner and event order with a diagram.
- `pnpm typecheck` and `pnpm lint` must be run and their real results reported; do not report existing failures as passes.
- After changing React components or hooks, `pnpm lint` (Oxlint) must be run to check `react/exhaustive-deps` and `react/rules-of-hooks`. Review the missing, extra, and unstable dependency and call-site diagnostics added by or related to this change; do not ignore them merely because they are warnings or the exit code is 0, and do not mechanically complete whole-object dependencies or disable rules. Files ignored by the root configuration require a targeted scan per [React Hooks Checks](docs/testing/react-hooks-lint.md); rendering problems still require runtime verification.
- Use asynchronous file and network IO; cross-package imports use public entry points and follow the existing path aliases.
- UI must not call Repo directly, Service must not reference Runtime concrete implementations, implementation details must not be imported across domains, and circular dependencies are prohibited.

## UI & Platform Boundaries

- Follow `DESIGN.md`, reuse existing components, and account for desktop and mobile Web layout, interaction, themes, and internationalization.
- Components access services through `packages/ui/src/hooks/`; platform operations go through `IPlatformService` (`packages/shared/src/platform.ts`), not direct `window.pixcode` calls.
- Handle Desktop, Web, local, and remote environment differences through dependency injection, accounting for Windows, macOS, and Linux.
- Zustand state lives in `packages/ui/src/store/`. Broadcast-synced fields such as theme and language need loop prevention; local UI state must not be mistaken for server facts.
- Hook files containing JSX use `.tsx`.

## Processes, Protocols & Remote Control

- The Desktop app communicates with the Agent over stdio. Protocol changes update `packages/shared/src/pixcode-protocol/index.ts` in sync, providing strict types and runtime validation.
- Main is responsible for windows, native operations, process scheduling, and message forwarding, and does not carry task/session business state.
- Each window uses one window-scoped Local Host; local workspaces share that Host. Remote workspaces are managed by the connection registry inside the window; no separate Desktop Remote Host is built.
- Mobile remote control connects to the desktop's existing Host attachment and reuses the session runtime; no separate Agent, Local Host, or remote session is started for mobile.
- Desktop's `desktop-continuous` realtime path and mobile's `web-remote-replayable` recovery path must be clearly distinguished. When changing stream, snapshot, queue, or reconnection, verify both semantics.
- External relays and Main do only authentication, pairing, heartbeat, forwarding, and attachment scheduling; they do not store business state such as task queues or snapshots.
- Accepted busy/running input is admitted serially by the CLI/runtime `CommandInbox`; the Renderer retains only unsubmitted drafts and pending optimistic overlays, and the Host owner/lease handles routing.
- Preserve owner/lease, cross-Host routing, and stale-run protection; boundary judgements must not be removed based on a single path.

## Workspace Identity

- `workspaceIdentity` is used for identity isolation; `workspacePath` is used for file operations, command cwd, Git, and path display.
- The identity key is uniformly `workspaceIdentity?.trim() || workspacePath`, applying to deduplication, binding, caching, queues, persistence, and request correlation.
- Remote paths pass `workspaceIdentity` and `remoteSessionId` end to end and must not match by path alone.
- New interfaces retain the local-path fallback; remote identity reuses the existing construction and parsing utilities, with no hand-written formats in business code.

## Logging

- UI uses `packages/ui/src/logger.ts`, not `console.log` or `window.pixcode?.log` directly.
- Agent/session/runtime-related service logs use `createServiceLogger(scope)` (`packages/services/src/logger/serviceLogger.ts`).
- `debug` is for high-frequency diagnostics such as raw protocol data, streaming chunks, and per-item tool updates, and is not persisted in production.
- `info` is for production-usable events such as process and session lifecycles, permission results, and one-time initialization.
- `warn` is for recoverable anomalies; `error` is for unrecoverable errors such as crashes, handshake failures, and authentication loss.
- Do not write credentials, real user data, or internal service addresses into logs, examples, or commits.
