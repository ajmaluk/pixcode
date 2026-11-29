# CLI Headless CDP Browser Backend Specification

> Status: Implemented.
>
> Date: 2026-07-13.
>
> Upper specifications: `2026-07-10-browser-use-spec.md`,
> `2026-07-13-node-repl-mcp-runtime-spec.md`.

## 1. Feature Summary

The PixCode CLI on Linux server machines needs to run PixCode's own Browser Use directly, rather than depending on
Desktop IAB, `agent-browser`, or a graphical built-in browser. Through explicit parameters, the CLI creates and hosts an
independent Chromium, exposing it as a real `cdp` backend discoverable by the existing browser-client:

```text
model
  -> mcp__node_repl__js
  -> browser-use plugin scripts/browser-client.mjs
  -> authenticated Node REPL browser broker
  -> BrowserControlPort
  -> managed CDP backend
  -> headless Chromium
```

`headless` is a launch/display mode of the `cdp` backend, not a new backend family. In the future, when the CLI
launches headed Chromium, the descriptor remains `type: "cdp"`; IAB, even though it also uses CDP internally, keeps `type: "iab"` because its UI,
ownership, and lifecycle semantics differ.

## 2. Clarification Record and Fixed Boundaries

| Question                                   | User confirmation      | Fixed boundary                                                                                                                                                                    |
| ------------------------------------------ | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CLI self-launch or connect to external CDP | Adopt recommended plan | P0 uses CLI managed launch; attach-cdp left for later                                                                                                                             |
| Launch by default                          | Adopt recommended plan | Must explicitly pass `--browser-use=headless`                                                                                                                                     |
| Browser profile                            | Adopt recommended plan | Each CLI process uses a temporary profile, no cross-process login-state recovery; login state can be injected via read-only snapshots, see `2026-11-17-cli-browser-state-spec.md` |
| Effective entry points                     | Adopt recommended plan | `--prompt`, `--target`, and TUI; PixCode app-server excluded                                                                                                                      |
| Browser distribution                       | Adopt recommended plan | P0 does not download/bundle browsers; explicit path first, then installed Chromium                                                                                                |

## 3. CLI Contract

New global parameters:

```text
--browser-use=headless
--browser-executable=<absolute path>
```

Example:

```bash
pixcode --browser-use=headless \
  --browser-executable=/usr/bin/chromium \
  --prompt "Open http://127.0.0.1:4173 and test the login flow"
```

Rules:

- `--browser-use` P0 accepts only `headless`; unknown values fail at the CLI parameter boundary.
- `--browser-executable` may be used only together with `--browser-use=headless`.
- Explicit paths must resolve to absolute paths and be executable files; on path errors, no App/session is created.
- Without an explicit path, the adapter looks up installed Chrome/Chromium per platform, plus Chromium already existing in the Playwright cache;
  P0 does not download browsers over the network.
- `--no-browser` keeps its OAuth login parameter semantics and cannot be reused as a Browser Use switch.
- `pixcode app-server` / `pixcode app-server --stdio` fail closed when using this parameter; no separate CLI browser runtime may be started for Desktop,
  Web Remote, or mobile shared-host chains.
- No new environment variables; future config-file entry points must first define precedence and source auditing.
- Login-state injection parameters `--browser-state` / `--no-browser-state` and default file rules: see `2026-11-17-cli-browser-state-spec.md`.

## 4. Descriptor and Capability

The descriptor may be returned only after Chromium launch and CDP handshake complete:

```ts
{
  id: `cdp:${runtimeId}`,
  generation,
  type: "cdp",
  name: "PixCode Headless Chromium",
  capabilities: {
    browser: [{ id: "viewport", description: "..." }],
    tab: []
  },
  metadata: {
    provider: "pixcode-cli",
    launchMode: "managed",
    headless: "true"
  }
}
```

`metadata` must not contain executable paths, temporary profile paths, CDP endpoints, tokens, queries, or other sensitive values.
When startup fails, the browser has crashed and not yet recovered, or the handshake is incomplete, `list()` must not return a stub descriptor.

P0 supports and exposes to the object graph:

- browser discovery/default/URL selection;
- tabs list/get/new/selected/close;
- goto/back/forward/reload, url/title/state;
- DOM snapshot, Playwright locator/action/wait/evaluate;
- screenshot, viewport;
- CUA keyboard/mouse/scroll/drag;
- Basic JavaScript dialogs.

P0 must hide unfinished capabilities through `apiSupportOverrides`:

- user history/claim;
- visibility;
- handoff/deliverable/finalize;
- file chooser/upload, download/media;
- clipboard, dev logs, raw CDP/pageAssets/content.

Exposing unimplemented members that return `NotImplemented` is not allowed.

## 5. Ownership, Isolation, and Lifecycle

The state owner is the CLI adapter, not Agent core, MCP child, relay, or desktop main:

| State                  | owner               | Lifecycle                                                  |
| ---------------------- | ------------------- | ---------------------------------------------------------- |
| Chromium process       | managed CDP adapter | Current CLI/TUI app runtime                                |
| BrowserContext         | managed CDP adapter | One isolated context per PixCode session                   |
| target/tab registry    | managed CDP adapter | `workspaceKey + sessionId` scope                           |
| request/cancel ledger  | managed CDP adapter | request/turn, controlled by AbortSignal                    |
| Browser/Tab JS binding | Node REPL kernel    | kernel generation; backend generation validated separately |

Behavior:

- The first `list()` performs launch + handshake; the backend is discoverable only after success.
- The same TUI process may reuse the Chromium process, but different sessions use different BrowserContexts and tabs are not mutually visible.
- Turn end cancels only that turn's pending requests; tabs persist until session/app close.
- `tab.close()` closes only the target tab.
- `closeSession()` closes that session's pages/context; when no contexts remain, it closes the managed Chromium.
- Browser crash/relaunch must increment `generation`; old Browser/Tab bindings return stale/unavailable.
- CLI process exit does not promise tab recovery; temporary profiles must be cleaned up.
- P0 accepts no external CDP endpoints, so the adapter always owns and is responsible for closing the Chromium it launched.

When a CLI local session has no `workspaceIdentity`, it continues using the `workspacePath` fallback; this feature does not modify
Desktop/Web Remote workspace identity, clientMode, or deliveryKind routing.

## 6. I/O, Security, and Error Contract

- Chromium launch, temporary directories, and CDP sockets all live in the adapter; core depends only on `BrowserControlPort`.
- Use `child_process.spawn(executable, args)`; never assemble commands through a shell.
- Default to native `--headless=new`; `DISPLAY` or Xvfb not required.
- Do not add `--no-sandbox` by default; CI should use a non-root user. P0 provides no CLI parameter to bypass the sandbox.
- CDP uses a Chromium-auto-assigned loopback endpoint and does not bind public addresses; endpoints do not enter logs/metadata.
- Navigation continues reusing the http/https/about:blank allowlist, prohibiting file/data/javascript and other about URLs.
- The adapter must propagate AbortSignal. When cancellation occurs after an action was issued but the result cannot be proven, return
  `sideEffect: "uncertain"`; queued-phase cancellation returns `cancelled/none`.
- Errors use stable classifications: `backend_unavailable`, `navigation_blocked`, `timeout`, `cancelled`,
  `capability_unsupported`, `execution_error`. Underlying spawn/CDP errors retain their cause, but user messages must not leak
  endpoints, profile paths, or sensitive page content.
- When the browser-use plugin is disabled, no browser broker is injected and Chromium is not launched; generic node_repl remains available.

## 7. Packaging Contract

- The default release path remains the standard Node.js CLI bundle; the headless adapter must launch system Chromium from that entry point.
- The public browser command runtime may depend on the pinned Playwright injected script, but must not depend on
  `agent-browser` or require users to start separate test services.
- The ordinary Node bundle resolves the injected script from installed dependencies; SEA must embed the same pinned source as a read-only asset
  and must not fetch it over the network at runtime.
- When the injected runtime asset cannot be found, the `cdp` backend is undiscoverable and returns an actionable error; it must not degrade to a semantically different
  DOM selector implementation.

## 8. State Space and Pruning

Main domains: permission/tool/MCP, architecture/process boundary, desktop lifecycle, CLI packaging.

| Candidate | Combination                                | Classification    | Reason                                                                                                                                   |
| --------- | ------------------------------------------ | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| HCDP-001  | prompt + explicit headless + real Chromium | accepted          | Linux automation main path                                                                                                               |
| HCDP-002  | TUI multi-session + headless               | accepted          | context/tab isolation high risk                                                                                                          |
| HCDP-003  | app-server + headless                      | pruned/rejected   | Violates shared-host ownership                                                                                                           |
| HCDP-004  | plugin disabled + headless                 | accepted          | Must fail closed without starting processes                                                                                              |
| HCDP-005  | missing executable                         | accepted          | Must leave no processes or fake descriptors                                                                                              |
| HCDP-006  | external attach CDP                        | pruned            | P0 does not own external browser lifecycles                                                                                              |
| HCDP-007  | persistent profile                         | pruned            | P0 prioritizes CI reproducibility; login-state reuse changed to read-only snapshot injection, see `2026-11-17-cli-browser-state-spec.md` |
| HCDP-008  | Linux × real CDP × no DISPLAY              | accepted          | User target environment                                                                                                                  |
| HCDP-009  | macOS/Windows path resolution              | accepted pairwise | Cross-platform resolution, real-device risk listed separately                                                                            |
| HCDP-010  | mobile/web remote self-built headless      | pruned            | Continue depending on the existing shared host                                                                                           |

## 9. Acceptance Cases

| Case     | Setup / action                      | Assertions                                                                                          | Evidence                            |
| -------- | ----------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------- |
| HCDP-001 | Explicit headless, first list       | Launches once; returns one real `cdp` descriptor                                                    | adapter integration + real Chrome   |
| HCDP-002 | plugin disabled                     | No broker, no Chromium process, node_repl available                                                 | bootstrap/CLI integration           |
| HCDP-003 | executable missing/non-executable   | CLI fails explicitly; no session, no zombie, no descriptor                                          | CLI unit + process probe            |
| HCDP-004 | Real model script calls Browser Use | MCP js -> browser-client -> broker -> port -> Chromium fully established                            | CLI E2E artifact                    |
| HCDP-005 | Local HTTP fixture                  | navigate, DOM, locator, click/fill, screenshot correct                                              | real Chromium E2E                   |
| HCDP-006 | No DISPLAY                          | native headless succeeds, Xvfb not started                                                          | Linux container E2E                 |
| HCDP-007 | turn end / session close            | turn retains tabs; close cleans context/process/temp profile                                        | integration + process evidence      |
| HCDP-008 | cancel/timeout                      | No late cross-requests; side-effect uncertainty correct                                             | adapter unit/integration            |
| HCDP-009 | browser crash/restart               | generation increments; old bindings stale                                                           | adapter integration                 |
| HCDP-010 | unsupported API                     | Members hidden from object graph and docs                                                           | manifest contract                   |
| HCDP-011 | URL scheme                          | http/https/about:blank allowed, other schemes rejected                                              | runtime unit + real smoke           |
| HCDP-012 | Node bundle / SEA                   | injected asset resolvable, startup smoke succeeds                                                   | build contract + startup smoke      |
| HCDP-013 | context/browser close never settles | Every close has a deadline; Browser failure does not block Execution/MCP; CLI finally exits bounded | adapter + session/CLI focused tests |

Real E2E must go through `mcp__node_repl__js` and the plugin browser-client; directly calling the adapter proves only the
adapter, insufficient to prove PixCode Browser Use.

Local real browser chain:

```bash
pnpm --dir apps/pixcode-cli test:browser-headless
```

Linux, non-root, no `DISPLAY`/Xvfb container acceptance:

```bash
pnpm --dir apps/pixcode-cli test:browser-headless:linux
```

## 10. Non-Goals

- Do not use or wrap `agent-browser`.
- Do not add a `headless` backend family.
- Do not download, update, or bundle Chromium in P0.
- No support for persistent user profiles, external CDP attach, extensions, or user-tab claim. For login-state reuse see
  `2026-11-17-cli-browser-state-spec.md`.
- Do not modify Desktop IAB, mobile replayable, or remote workspace shared-host business semantics.

## 11. Implementation and Verification Record

- CLI prompt, target, and TUI hand the managed `BrowserControlPort` to the existing
  `createPixCodeApp` via dependency injection; app-server rejects at the parameter boundary.
- The adapter manages tabs, generation, cancellation, and close with one Chromium process + one BrowserContext per session;
  snapshot refs are held by the adapter as ElementHandles, not exposed to the page `globalThis`.
- context, browser, and late launch cleanup all perform bounded waits; when a single Playwright close hangs, other
  session resource cleanup continues, and the CLI final watchdog prevents unknown handles from keeping the process alive forever.
- The ordinary Node bundle lazily resolves pinned `playwright-core@1.59.1`; the SEA collector embeds 465 hashed assets from the same package
  and unpacks them in the user cache after verification.
- Automation covers 12 adapter lifecycle/concurrency/cancel/timeout/generation/security cases, CLI parameters and prompt/TUI wiring, core
  manifest capability hiding, and the SEA asset contract.
- Real E2E passed on macOS after deleting `DISPLAY`: MCP `js` -> browser-client -> authenticated broker ->
  BrowserControlPort -> headless Chromium, verifying DOM snapshot, locator fill/click, state reads, and screenshot.
- Host SEA completed real build, injection, ad-hoc sign, and `--version` smoke. The Linux Docker harness is on disk; the current
  development machine Docker daemon is not started, so Linux container real runs are left for CI/server machines.
