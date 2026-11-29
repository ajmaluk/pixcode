# Windows CUA Operation Indicator Repair Spec

## Status

Accepted (2026-09-14)

## Goal

Windows top banners (`PixCode Operating the computer` / `PixCode is controlling your computer`) stay visible while models use
Computer Use and **close under all circumstances**.

Indicators remain desktop-main-side (`windowsCuaOperationIndicator.ts`, the 2026-08-04 existing implementation),
repairing only the judgment path segment broken by SDK refactoring.

This spec changes none of: model-visible tool surfaces, SDK shapes, broker protocols, Helper lifecycles or process models,
or macOS PiP behavior. pixcode-cua producers have **zero changes**, so no pin bumps are needed.

## Why it currently fails

`bootstrap/src/pixcode-protocol/computer-use-operation-event.ts` regex-extracts SDK call names from
`mcp__node_repl__js` `input.code`, comparing against action vocabularies
(tracker `CUA_SDK_ACTIONS`). After node_repl refactoring no real call form matches:

| Actual model writing (SKILL.md)                         | Regex result                                                 |
| ------------------------------------------------------- | ------------------------------------------------------------ |
| `agent.computerUse.getApp("Notes")`                     | `getApp` (outside action sets; facade methods are camelCase) |
| `app.click(42)` / `app.typeText(…)` / `app.pressKey(…)` | No match (variable name is `app`)                            |
| `agent.computerUse.computer.left_click({…})`            | No match (`.` after `computer`, not `(`)                     |

The only matching form, `agent.computerUse.left_click(…)`, exists in neither SDKs nor documentation, only in
`bootstrap/tests/computer-use-operation-event.test.ts` fixtures — that test was long **falsely green**.

Layered granularity defects: one cell contains multiple actions while agents see only one tool call, so
`AUTO_HIDE_MS = 10_000` never renews inside single cells; cells exceeding 10 seconds extinguish banners while computers remain
under operation.

## Design: one boolean fact

Judgment converges to one sentence — **whether this cell uses Computer Use** — without caring which actions it performs.

```
bootstrap  mapComputerUseOperationEvent
  └─ tool-scheduled: code.includes("setupComputerUseRuntime") → { computerUse: true }
        │  sideband (existing channel, no new kinds)
        ▼
services   cuaOperationTurnTracker
  └─ record facts at scheduling → fulfill at tool-started → reporter
        │  existing host→main channel
        ▼
desktop    windowsCuaOperationIndicator (existing implementation, fallback limit only)
```

### Why the anchor is `setupComputerUseRuntime`

It is the bootstrap statement models **must copy verbatim**, architecturally enforced rather than a soft documentation requirement: every node_repl cell
is a fresh Worker with SDK bindings never crossing cells, so model-facing documentation states "The first executable statement of
every CUA cell must be this bootstrap, and the bootstrap and the actions must be in the
**same** cell" (`pixcode-cua-plugin/docs/computer-use.md:25`, `skills/computer-use/SKILL.md`).
Every CUA-using cell necessarily contains that statement.

It also carries regression protection: `pixcode-cua-plugin/tests/skill-sync.node-test.mjs` pins the
`setupComputerUseRuntime({ globals: globalThis })` pattern in SKILL.md, reddening if bootstrap statements rewrite. Old regexes lacked exactly that layer — anchored on things evolving with SDK action surfaces,
pinned by nobody.

Browser Use (`agent.browsers.*`) lacks that bootstrap and never matches.

### Why facts hang only on `tool-scheduled`

`ToolCallStartedPayload` has no `input` field (`contracts/src/events/session.events.ts:633`),
so model source is unavailable at start, making "is CUA" judgeable only at scheduling.

Overlays still light only at `tool-started`: scheduling-to-execution gaps may stall on permission approvals, when nobody operates
computers yet. Trackers therefore store facts at scheduling into `computerUseScheduledCalls` (keyed by
`turnKey\0toolCallId`), fulfilled and consumed by `tool-started`.

Missing scheduling events (e.g. dropped for missing `turnId`) never activate — failure direction is **not lighting**, never random lighting.

## Close paths

Display has one entry; closing has six, any one ending matters:

| Trigger                               | Location                                      |
| ------------------------------------- | --------------------------------------------- |
| `turn-completed` / `turn-failed`      | tracker `clearTurn` → reporter `active:false` |
| `session-closed`                      | tracker `clearSession`                        |
| New turns displacing old turns        | tracker `retireTurn` + `clearSession`         |
| Workspace close / runtime unavailable | `clearWorkspaceKey` / `clearSource`           |
| App exit                              | `dispose()` destroys windows                  |
| All above defaulting                  | `AUTO_HIDE_MS` fallback timers                |

Fallback limits adjust from `10_000` to `30_000`. Rationale: facts now report per cell, later cells in one turn refresh
timers, but single cells themselves can run long, with 10 seconds extinguishing overlays mid-operation; 30 seconds preserves the
"closes even if nobody closes it" bottom line.

Reporter and boundary-callback exceptions are swallowed with warn logs only (`report` / `notifyBoundary`): display side paths must never
truncate main session event paths. Conversely, exceptions on **display** paths leave overlays unlit, while **hide**-
path exceptions still end through fallback timers.

### Abandoned instant hiding

Old implementations recognized `stop_computer_control` action names, hiding immediately when models proactively stopped control. Boolean facts yield no action
names, eliminating that shortcut: overlays linger until turn terminal states or 30-second fallbacks if models keep working after stopping control. That is
the price of freeing whole paths from action vocabularies, with bounded upper limits.

## Deleted dead code

- `nodeReplComputerUseAction` regexes and their three fictional-form fixtures
- Tracker: `CUA_SDK_ACTIONS`, `NON_OPERATING_ACTIONS`, `OFFICIAL_CUA_TOOL_PREFIXES`,
  `STOP_ACTION`, `resolveOfficialCuaAction`, `scheduledToolNameByCall`,
  `scheduledOperationActionByCall`
- Protocol: `operationAction` fields on `tool-scheduled` / `tool-started`

`mcp__computer-use__*` prefix branches delete in the same batch: `pixcode-cua-plugin` registers no MCP servers
(`package.json`: execution is provided by the shared node_repl host), old configurations drop at bootstrap
with re-registration prohibited (`2026-08-24-cua-node-repl-sdk-migration-spec.md`,
`cua-dev-mcp-runtime-assets.md`), and trackers feed only from live sidebands
(`pixcodeAgentService.ts:1910`), unreachable by historical transcript read-only parsing.

**Consumers verified** (2026-09-14): `PixCodeComputerUseOperationEvent` and
`pixcodeComputerUseOperationEventSchema` references appear in only three places — `packages/shared` (definitions and their
tests), `packages/services/src/pixcode-agent/{pixcodeAgentService,cuaOperationTurnTracker}.ts`
and their tests, and `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/computer-use-operation-event.ts`.
UI, desktop main, web, and other packages have no references, so `operationAction` has no consumers outside this path.

`toolName` / `toolCallId` remain: trackers need `toolCallId` for scheduling/start pairing.

## Acceptance

1. Bootstrap unit tests: fixtures use **real** SKILL.md bootstrap statements; pure Browser Use, bootstrap-less ordinary
   cells, and non-node_repl tools carrying same-name text all miss; `tool-started` never carries those facts.
2. Protocol unit tests: `computerUse` accepts only `true` (`false` and action names reject); `tool-started` carrying
   `computerUse` rejects under strict schemas.
3. Tracker unit tests: scheduling alone never activates; node_repl cells without `computerUse` never activate; `tool-started` missing scheduling facts
   never activates; multiple cells in one turn renew sequentially; turn terminal / `session-closed` /
   new-turn displacement / `clearWorkspaceKey` / `clearAll` five clear paths each hold; reporter throws
   never affect event handling.
4. Indicator unit tests: fallback limits are 30 seconds, re-timed on every active.
5. Repository-wide `src` zero hits for `operationAction`, `CUA_SDK_ACTIONS`, `resolveOfficialCuaAction`;
   no tests assert inferring action names from model source anymore.
6. Windows real devices: multi-action CUA cells exceeding 10 seconds total keep banners lit throughout; Browser Use
   and ordinary node_repl cells never display; hide after turns end; copy follows app language switches.

## Rejected alternative: Helper-held windows

2026-09-14 once implemented "panels and trigger facts co-located in Helper processes" following macOS PiP structures: trigger points at
`dispatchRequest` (sole choke points for every broker method inside Helpers), turn scopes reusing
`pip_session_event`, windows via Electron `BrowserWindow`.

That scheme's fact sources were indeed more reliable than regexes — sitting at injection points themselves. Abandonment reasons were costs disproportionate to this goal:

- Windows Helpers start with `ELECTRON_RUN_AS_NODE=1`, lacking window APIs in that mode. Removing it costs
  3 extra Chromium subprocesses per Helper.
- New `indicator_set_presentation` required (copy only from hosts; Helpers have no i18n),
  protocol surfaces growing 43 to 44, requiring `CUA_BROKER_IPC_VERSION` bumps from 2 to 3 by agreement.
- New state machines and windows inside Helpers, delivered across two repositories with producer pin bumps.
- Both implementations must not coexist; desktop-main existing indicators require deletion after real-device acceptance.

PixCode-side fixes need one judgment repair with zero producer changes. Real defects hit and fixed during that scheme are retained separately:
`windowsCuaDevHelperHost.ts` hardcoded `ELECTRON_RUN_AS_NODE: "1"` **after** `...commandEnv`,
making `commandEnv` overrides impossible forever — the root cause of indicators never appearing in then real-device tests.

Measured data archived (Windows 11 / Electron 41.0.3), directly reusable if that scheme restarts:

| Validation item                                                         | Result                                                                          |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Helper ready / broker RPC / `stop()` exit under full Electron mode      | Integration tests 2 passed, exit 0                                              |
| `BrowserWindow` + `setAlwaysOnTop(_, "screen-saver")` + `screen` API    | All usable                                                                      |
| `helperReaper` `--socket <value>` matching                              | Exactly 1 process with that value in command lines; precise claiming unaffected |
| Chromium subprocesses (gpu/utility/renderer) after hard-killing Helpers | All 3 exit with parents, zero orphans                                           |

Also note: inverted `isReadOnlyBrokerMethod` must not serve as trigger criteria. That set serves **soft-timeout** judgments
(every side effect counts as action), with non-read-only sides mixing lease arbitration, focus-steal prevention, and `pip_session_event` — the latter
emitting once per `turn-started`, so inversion would keep banners permanently lit.

## Migration and history

- 2026-08-04 `2026-08-04-windows-cua-operation-indicator-design.md` established indicators and copy,
  implemented in desktop main.
- 2026-08-24 migration to node_repl + SDK agreed sidebands carry `operationAction` parsed from SDK call names,
  then implemented in flat `computerUse.<action>()` forms.
- 2026-09-13 `e2d7a9f2e9` reshaped SDKs into `getApp()` + bound objects + `computer.*` escape hatches,
  action names turning camelCase facades. Regexes and `CUA_SDK_ACTIONS` never synced, disabling indicators from then; with no
  typecheck coverage on that path (test directories outside `packages/services/tsconfig.json` `include`) and fictional
  call-form fixtures, CI stayed green throughout.
- 2026-09-14 attempted "producers publish action-level facts + MCP notifications return to agents" (pixcode-cua
  `4439fc8a`, rolled back by `c0ad9f81`). That scheme needed new cross-process channels, new protocol kinds, and trust boundaries;
  PiP structure review confirmed panels can co-locate with facts in Helpers, making that return path wholly unnecessary.
- 2026-09-14 Helper-held window schemes (above) implemented then rejected, with pixcode-cua-side changes wholly reset.
