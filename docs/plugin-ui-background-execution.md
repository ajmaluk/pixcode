# MCP Page Retention and Background Execution

## Problems and Boundaries

Previously all MCP pages refused reclamation and maintained background frames, with ordinary plugins occupying memory and CPU long-term. Now only resources explicitly declaring retention keep background execution, with undeclared resources restoring original reclamation policies. Declared pages are also constrained by window budgets and idle deadlines. Protocol handshake completion and session stops do not mean editor-internal work completes; real business activity and empty polling must be distinguished.

## Lifecycle

### Connection Barriers for First Open and Session Recovery

Plugin panels can cold-open simultaneously with historical projections; established subscriptions do not mean session runtimes are ready. `mcp/uiOpenInstance` first awaits that session's `SessionLifecycleController.ensureReady()`: recovering existing conversations when unloaded, sharing the same in-flight result while recovering, without concurrent opens recovering repeatedly. Initialization failures, nonexistent conversations, or resource-release failures propagate original errors without issuing page credentials.

Session recovery completion does not equal target MCP connection. Next, await that server's existing connection tasks to complete, then read connection identities and issue page credentials. Waiting is held by MCP adapters / pools, without waiting for other servers, reconnecting, or adding polling, delays, or automatic retry counts in the UI.

```text
Open App → session owner.ensureReady → await target MCP existing connecting
                            ├─ connected → validate session / lease / connection identity → create page
                            └─ failed / owner released or replaced → reject creation
```

Synchronous identity validation for existing pages does not wait or reconnect. Connection failures still show errors and retain reload entries. When sessions close or replace, leases release, or connections change during waiting, old requests must not issue credentials to new owners. Web / mobile / remote unsupported fallbacks and continuous / replayable boundaries remain unchanged.

Regression `PLM-UI-SESSION-READY`: after persistent sessions release, real Electron panels and historical subscriptions reopen simultaneously; pause recovery with response gates on reverse runtime preferences requests, asserting pages remain preparing without guests; after release, running resumes without reload, with only one recovery, one resource read, and one instance. CLI regressions additionally cover concurrent opens sharing recovery results, recovery failures creating no instances, and existing invalid credentials still rejecting immediately.

This scenario was manually confirmed and promoted on 2026-10-30. The formal entry is `packages/desktop/test/e2e/plugins/runtime/plugin-ui-session-ready.test.ts`, reusing the same assertions from controlled Electron fixtures and running standalone through `--session-ready-only`; default plugin globs and existing desktop CI both collect it. Providers use this case's synthetic responses and isolated data directories, without accessing real accounts or upstream services. Formal entries reuse WDIO-built Agents, avoiding repeated builds exhausting case budgets; standalone scripts still build from source by default. Exit codes and `session-ready-results.json` must simultaneously prove this scenario executed successfully, without treating build-only, zero-collection, or other-mode passes as success. Only after Linux Docker single-case passes can it join the `plugins-verified` preset.

Regression `PLM-UI-CONNECTION-READY`: real Electron pages remain preparing while MCP initialize is blocked by control gates; after release, they run without clicking reload, creating only one instance. Adapter / pool / protocol unit tests cover failures, concurrent waiting, and owner invalidation. Entries continue using `--managed-only`.

## Page Declarations and Reclamation (2026-10-22)

Only MCP UI pages use this policy; ordinary Browser and Gen UI remain unchanged. Page resources request background retention through `resources/read` HTML content items' `_meta.ui.backgroundRetention: true`; undeclared, false, or illegal values do not request. Following resource metadata read rules, tool metadata cannot grant retention. Declarations return to renderers with Host registration and Main handles, without depending on plugin names or session execution states.

```text
Successful UI results / manual opens → sole page owner → read page resource declarations → create guest
                                                ├─ Undeclared: hide and throttle → offscreen 5 minutes and not busy → reclaim
                                                └─ Declared true: background executable → exceeds 4 and idle 30 minutes → reclaim
Task deletion / reload / runtime invalidation / window close ───────────────────────────────→ forced release
```

- Undeclared pages restore continuous offscreen five minutes and existing capacity reclamation, with hidden containers using `display:none` and no capturer activity requests. Before capability handshakes, temporarily provide non-interactive non-zero carrier surfaces for Electron first guest mounts; immediately after handshakes, lay out by visible anchors/hidden policies, without guaranteeing offscreen rAF-dependent internal work continues.
- Declared pages during retention use non-zero-size inert background surfaces and target guest capturers; maintain only those pages, without setting whole-window `backgroundThrottling:false`. Hidden/minimized windows also count as background.
- Each window counts only created, retention-declared, currently invisible MCP pages. When exceeding 4, reclaim pages inactive for at least 30 minutes and not busy, least-recently-active first, until 4 remain or no qualified candidates exist. 4 is a soft threshold; recently active, visible, or working pages do not force-close for this threshold. 30-task / 64-live-page admission caps remain. Capacity pressure cannot skip declared pages' 30-minute protection; reject new creation without qualified candidates.
- `PluginUiBackgroundRetention` is the sole owner of MCP retention times and timers; window-level capacity still belongs to `PluginUiPageManager`. Gen UI does not join retention queues or change its five-minute/capacity behavior.
- No reclamation while visible; leaving visible states refreshes activity times. New model tool calls/results, App-provided tool executions, and sampling refresh activity times; repeated projections of the same results do not refresh. Pages' autonomous resources/read, tools/call (possibly long polling), heartbeats, drawing, and size notifications do not refresh activity times; in-flight calls still protect through original busy and Agent atomic `onlyIfIdle` adjudication. User interactions inside pages are covered by visible-period protection. When long polling actually delivers business tasks, results can declare `_meta["pixcode/activity"]: true`; hosts renew before clearing call busy. Empty polling does not declare. Craft single business operations already have 120-second caps, with delivery renewals covering execution periods and avoiding gaps where polling just ended but pages have not started computing being treated as expired idle.
- Re-evaluate when deadlines arrive, visibility/business activity/busy-idle changes, or pages increase/decrease. Use one earliest-expiry timer without fixed polling. Reclaim serially, rereading current counts and candidates after each async completion; deleted instances must not revive.
- Reclamation follows `tryRecycle → dispose → guest / feed / lease release`, not memory freezing. Retain host-received widgetState, creating new guests and re-handshaking on reopen; uncommitted in-memory edit states are lost. Task deletion/task capacity eviction still clears whole task owners and widgetState by original rules. When Agents reject reclamation, retain original pages; reopening during adjudication waits, with the same owners rebuilding after release completes. Recovery intent reads existing display anchors, without depending on old guests' visible states. Window recovery likewise rebuilds reclaimed current pages by anchors.
- Successful results can still create without card mounts; identical logical keys share admission Promises, with background results not stealing display focus. Reclaimed pages encountering new actual tool results can rebuild, while repeated results do not rebuild. Historical hydration does not batch-create.
- Web / mobile / remote still create no local sandboxes; declarations do not change continuous / replayable boundaries.

## Regression Contract

Verify with real Electron, production page owners, Agents, and controlled MCP pages explicitly declaring retention:

| Scenario                                                     | Required assertions                                                                                                                |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Switching away from conversations before tool results arrive | Created by real Agent results without tool cards or conversation subscriptions; background work completes, returning reuses guests |
| No-anchor / hidden-tab cold start                            | Multi-frame initialization after handshakes while sessions idle, page sizes non-zero                                               |
| Session idle / stopped turns                                 | Page-internal rAF work still completes, without new model turns or host tool calls                                                 |
| Window minimized                                             | Background operations complete; guest identities and edit states unchanged after display recovery                                  |
| Offscreen deadlines / capacity pressure                      | Declared pages protected by 4/30 rules, undeclared pages reclaimed in five minutes                                                 |
| Native isolation                                             | Do not wake bypass guests without activity requests; wrong owners / old initIds rejected                                           |
| Hide and recover                                             | Background surfaces receive no mouse input, inline scrolling does not drift, normal display after recovery                         |
| Deletion / runtime invalidation                              | Activity, guests, and leases release, late events do not revive                                                                    |
| Web / remote                                                 | Create no local sandboxes or extra subscriptions                                                                                   |

Entries: `node packages/desktop/scripts/mcp-apps-host-e2e.mjs --background-only`; existing lifecycle and fallbacks use `--managed-only`. Real plugin verification directly uses PhotoCraft declaring background retention: `PIXCODE_PHOTOCRAFT_SERVER=/path/to/photocraft/dist/server.mjs node packages/desktop/scripts/mcp-apps-host-e2e.mjs --photocraft-background-only`. macOS Electron verified: hosts minimize before first plugin creation, background initialization and editing, retention across offscreen deadlines, and recovery screenshot `photocraft-restored.png`. Test-shell white backgrounds are not plugin success evidence and must combine with actual command results and recovery screenshots; this fixture does not cover store installation paths.

Regression `PLM-UI-RETENTION`: default/false/illegal declarations, five-minute destruction and widgetState rebuilds; declared pages under/equal to 4 retained past timeouts, 30-minute boundaries after the 5th joins, oldest-first, busy protection, activity extensions, polling without renewal, deletion/re-visibility during async reclamation. Pure-clock tests cover policies, with `--managed-only` real Electron verifying declaration passing, default destruction, reopening, and five-page overage reclamation. Ordinary Browser / Gen UI unchanged.
