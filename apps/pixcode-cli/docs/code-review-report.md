# pixcode-cli End-to-end in-depth Code Review report

> Scope of review: All 15 sub-packages under `/apps/pixcode-cli/packages`
> Review date: 2026-06-04
> Code size: ~96K lines of source code + ~49K lines of testing

---

## 1. Overall architecture assessment

### 1.1 Judgment of current architectural style

The project adopts the **layered Monorepo + Port/Adapter** architecture to achieve:

```
cli (entry) → bootstrap (arrangement) → core (business) → contracts (contract)
                                        ↕
                                    adapters (infrastructure)
```

Package dependencies (actual):

```
contracts ← core ← bootstrap ← cli
              ↑        ↑         ↑
           shared-types  adapters ← bootstrap
              ↑
           tui ← cli
           i18n ← bootstrap, cli, tui
```

**DDD tendency**: The contracts package defines the Port interface, core relies on the interface rather than the implementation, and adapters provide specific implementations. However, the actual implementation has seriously deviated from this intention, and there are a lot of structural problems within core.

### 1.2 Top 5 major structural problems (sorted by severity)

| # | Problem | Severity | Impact |
|---|------|----------|------|
| 1 | **AgentRuntime God Object**: 1 class carries 90+ methods, 40+ status fields, installed through prototype monkey patching | P0 | Any modification has chain risks and cannot be tested independently |
| 2 | **Mixin via `this: AgentRuntimeInternal` mode**: 30+ method files are all bound to the same huge interface, forming a "fake split" | P0 | The files are split but the responsibilities are not split, and all methods share all states |
| 3 | **Contracts and core type definitions are duplicated**: `PermissionDecisionResult`, `ToolScheduleItem`, etc. are defined in two places, and the fields are inconsistent | P0 | The hidden danger of runtime type mismatch |
| 4 | **deps.ts centralized re-export**: 209 lines of re-export file, allowing each methods file to access any dependency | P1 | Implicit coupling, unable to see the true dependency boundary |
| 5 | **shared-types The bag is almost empty**: only 35 OK,4 type, with contracts Overlapping responsibilities | P2 | Cognitive load, new developers don’t know which one to put |

### 1.3 Recommended target architecture direction

Keep the Port/Adapter idea, but need to strictly implement it:

1. **Core is internally split into independent sub-modules**: agent-loop, compact, tool-execution, and session-lifecycle each have independent states and interfaces
2. **Eliminate God Object**: AgentRuntime is split into multiple collaborative services and interact through explicit interfaces
3. **contracts becomes the only type authority**: delete duplicate definitions in core/runtime/types.ts, and all runtime types are classified into contracts
4. **deps.ts is split by sub-modules**: each sub-module only imports the Port it needs

---

## 2. Module level Review

### 2.1 @pixcode/core (36K lines of source code)

#### 2.1.1 Module positioning

- **Responsibilities**: Agent cycle orchestration, tool scheduling, context construction, compact strategy, permission decision-making
- **Current Actual Responsibilities**: All of the above + Session persistence + Event reduction + Message serialization + MCP management + Memory management + Workflow scheduling + Subagent orchestration + Retry strategy + Diagnostic logging
- **Deviations and Consequences**: The core package has become a universal layer that "does everything". Methods are added here for any needs, resulting in a very high risk of single-point modification.

#### 2.1.2 Dependency and call chain

- Dependencies: `@pixcode/contracts`, `@pixcode/shared-types`, `cheerio`, `diff`
- Depends on: `@pixcode/bootstrap`, `@pixcode/tui`, `@pixcode/cli`
- **Unreasonable dependence**: core directly `import cheerio` to do HTML parsing (webfetch handler), this is an infrastructure concern and should be moved to adapters

#### 2.1.3 Question List

##### P0-1: AgentRuntime God Object — Class 1 90+ Methods

- **Evidence**: `agent-runtime.ts` defines classes with 40+ private fields, `internal.ts` defines interfaces with 40+ fields, `internal-methods.ts` + `internal-turn-methods.ts` together define 90+ methods, `methods/index.ts` installs all methods through `proto.xxx = xxx`
- **Risk**: Any method modification may affect the shared state; submodules cannot be instantiated independently for testing; new functions can only continue to add methods
- **Recommendation**: Split into independent services such as `TurnOrchestrator`, `CompactManager`, `PersistenceService`, `ToolDispatcher`, `ContextManager`, etc.

##### P0-2: Mixin via `this: AgentRuntimeInternal` — Fake split

- **Evidence**: All function signatures in `methods/*.ts` files are `export function xxx(this: AgentRuntimeInternal, ...)`, injected into the prototype through `installAgentRuntimeMethods`. 30+ files appear to be independent, but actually share the same state
- **Risk**: File splitting gives the illusion of "decoupling", and the actual degree of coupling is no different from that of a single entity; implicit dependencies on shared fields between methods
- **Recommendation**: Encapsulate each set of methods into an independent class/module and receive explicit dependency injection

##### P0-3: Duplicate type definitions — `PermissionDecisionResult` etc.

- **evidence**:
  - `runtime/types.ts:266` defines `interface PermissionDecisionResult { allowed, reason, modifiedInput, permissionUpdates }`
  - `permission/service.ts:37` defines `interface PermissionDecisionResult { decision, allowed, reason, modifiedInput, escalated, mode, ruleId, riskLevel, sideEffectScope }`
  - The two fields are completely different! The version of `runtime/types.ts` has only 4 fields, and the version of `permission/service.ts` has 9 fields
  - Similarly, `ToolScheduleItem` has a copy in `agent/turn-state.ts:126` and `tool/scheduler.ts:18`, with different fields (the former does not have toolName, the latter does)
- **Risk**: Silent data loss may occur due to type mismatch at runtime
- **Suggestion**: Unify to `@pixcode/contracts` and delete duplicate definitions in core

##### P1-1: `deps.ts` centralized re-export — implicit coupling

- **Evidence**: `runtime/deps.ts` has 209 lines, re-exports 50+ values ​​and 80+ types from `@pixcode/contracts`, as well as from other modules of itself
- **Risk**: When importing each methods file `import { ... } from "../deps.js"`, you cannot see the true source and do not know what you depend on.
- **Recommendation**: Each submodule directly imports the types it needs from contracts and deletes the global deps.ts

##### P1-2: `modelAdapter?: any` — Escape the type system

- **Evidence**: `agent-runtime.ts:120` declares `private modelAdapter?: any; // AiSdkModelAdapter - avoid circular dep`
- **Risk**: Loss of type safety, the compiler cannot check whether the call is correct
- **Recommendation**: Define the `ModelPort` interface (already exists but not used) in contracts and use `ModelPort` instead of `any`

##### P1-3: context-usage method should not be AgentRuntime method

- **Evidence**: `estimatedMetric`, `estimatedMetricFromKnown`, and `sumMetrics` in `context-usage.ts` are all pure calculation functions, bound through `this: AgentRuntimeInternal`, but do not actually use any instance state
- **Risk**: False coupling, inability to independently test, increased God Object size
- **Suggestion**: Extract as an independent module `@pixcode/core/src/context/usage-metrics.ts` and export it as a pure function

##### P1-4: The workflow module has too many responsibilities in the core

- **Evidence**: The `workflow/` directory contains `lifecycle.ts` (590 lines), `expert/` (10+ files), `scheduler/` (8+ files), a total of about 5000 lines of code
- **Risk**: workflow itself is an independent subsystem and should not be embedded in core
- **Suggestion**: Consider splitting into `@pixcode/workflow` independent package and interact with core through Port

##### P2-1: File exceeds 400 line limit

- **Evidence**: The following files exceed the 400-line limit specified by the project AGENTS.md:
  - `workflow/lifecycle.ts`: line 590
  - `subagent/runner.ts`: line 557
  - `permission/service.ts`: line 453
  - `runtime/types.ts`: line 431
  - `runtime/helpers/model-errors.ts`: line 422
  - `runtime/helpers/turn-errors.ts`: line 408
  - `agent/session-history-hydrator.ts`: line 403
  - All runtime/methods/*.ts files (23) average 300 lines, but many are close to 400
- **Suggestion**: Split according to project specifications

#### 2.1.4 Refactoring suggestions

**Phase 1 — Extract pure computational modules (can be executed immediately)**

```
core/src/context/
  usage-metrics.ts ← extract estimatedMetric/sumMetrics from runtime/methods/context-usage.ts
  token-estimator.ts ← extract estimateTokens/estimateMessageTokens from compact/index.ts
```

**Phase 2 — Split AgentRuntime for collaboration services**

```typescript
//Target structure (illustration)
class TurnOrchestrator {
  constructor(
    private contextManager: ContextManager,
    private toolDispatcher: ToolDispatcher,
    private compactManager: CompactManager,
    private persistence: PersistenceService,
  ) {}
}

class CompactManager {
  constructor(
    private messageHistory: MessageHistory,
    private modelPort: ModelPort,
    private persistence: PersistenceService,
  ) {}
  // autoCompactIfNeeded, compactActiveConversation, etc.
}

class PersistenceService {
  constructor(
    private sessionStore: SessionStorePort,
    private eventStore: SessionEventStorePort,
  ) {}
  // persistUserPrompt, persistAssistantMessage, etc.
}
```

**Phase 3 — Migrate methods to corresponding services**

Each existing function in `methods/*.ts` is migrated to the corresponding service's method of the same name, keeping the function signature unchanged (only `this: AgentRuntimeInternal` is removed and replaced with explicit dependency parameters).

---

### 2.2 @pixcode/contracts (11K lines of source code)

#### 2.2.1 Module positioning

- **Responsibilities**: Define all interface contracts, Port definitions, event schema, and tool schema shared across packages
- **Current actual responsibilities**: above + workflow script DSL + goal formatting function + compact boundary parsing function + model catalog constant
- **Deviations and Consequences**: contracts contain business logic functions (such as `formatGoalCompletionVerificationPrompt`, `formatTodoStateForModel`), violating the principle of "no logic in the contract layer"

#### 2.2.2 Dependency and call chain

- Dependencies: `zod`, `zod-to-json-schema`
- Depends on: almost all other packages
- **reasonable**: no circular dependencies, dependencies in the correct direction

#### 2.2.3 Question list

##### P0-4: contracts contain business logic functions

- **evidence**:
  - `contracts/src/memory/index.ts` exports `formatGoalCompletionVerificationPrompt`, `formatGoalCompletionVerificationFailurePrompt`, `escapeGoalPromptText` and other formatting functions
  - `contracts/src/compact/index.ts` contains strategy functions such as `getAutoCompactThreshold` and `shouldAutoCompact`
  - `contracts/src/rewind/index.ts` contains decision functions such as `evaluateRewindTarget`
- **Risk**: Modification of contracts may affect all downstream; business logic mixed into the contract layer increases the cost of understanding
- **Recommendation**: Move the strategy/formatting function into the core corresponding module, and contracts only retain pure types and schema

##### P1-5: contracts package size is too large (11K lines)

- **Evidence**: 60+ source files, including complete tool schema definition, workflow script DSL, model catalog, etc.
- **Risk**: Compilation will slow down; changing the tool schema will cause the entire contracts to be recompiled
- **Suggestion**: Split the `tools/` directory into `@pixcode/tool-schemas` independent package, or use sub-path exports of the existing `@pixcode/contracts/tools` for logical isolation

##### P2-2: session-store.port.ts line 750

- **Evidence**: A single file defines all session storage interfaces, including message, session, todo, checkpoint, usage, etc.
- **Risk**: Does not comply with the 400-line specification; modifying any sub-interface affects the entire
- **Suggestion**: Split into `message-store.port.ts`, `session-meta.port.ts`, `todo-store.port.ts`, etc. by field

#### 2.2.4 Refactoring suggestions

```typescript
// contracts should be retained
export interface SessionStorePort { ... } // Port interface
export const WebFetchInputSchema = z.object()  // Zod schema
export type WebFetchInput = z.infer<> // Derived type

// contracts should be moved out
export function formatGoalCompletionVerificationPrompt()  // → core/context/
export function shouldAutoCompact()                        // → core/compact/policy.ts
export function evaluateRewindTarget()                     // → core/runtime/helpers/rewind.ts
```

---

### 2.3 @pixcode/adapters (23K lines of source code)

#### 2.3.1 Module positioning

- **Responsibilities**: Provide specific implementation for the Port defined in contracts
- **Current actual responsibilities**: Port implementation + model catalog management + model runner (including retry, streaming, diagnosis, etc.) + authentication OAuth + MCP connection + configuration merging + plug-in loading
- **Deviation and consequences**: model subdirectory (30+ files, ~8K lines) hosts too much runtime logic

#### 2.3.2 Dependency and call chain

- Dependencies: `@pixcode/contracts`, `ai`, `@ai-sdk/anthropic`, `@ai-sdk/openai`, `cheerio`, `jimp`, `proxy-agent`, `ripgrep`, `zod`
- Depends on: `@pixcode/bootstrap`, `@pixcode/cli`
- **Unreasonable**: adapters directly rely on `cheerio` (webfetch HTML parsing) and `jimp` (image processing). These are called by the tool handler in core through Port, but currently core directly imports cheerio

#### 2.3.3 Question list

##### P1-6: model/runner split too much — 30 files but highly coupled

- **Evidence**: `model/` is available under `runner.ts`, `runner-generate.ts`, `runner-stream.ts`, `runner-retry.ts`, `runner-runtime.ts`, `runner-status.ts`, `runner-debug.ts`, `runner-diagnostics.ts`, `runner-normalization.ts`, `runner-options.ts`, `runner-record.ts` and other 12 runner-* files
- **Risk**: Too fine a splitting granularity makes it difficult to track logic across files; runner.ts has only 200 lines but orchestrates 11 other files
- **Recommendation**: Merge into 3-4 cohesive modules: `runner-core.ts` (main loop), `runner-stream.ts` (stream processing), `runner-retry.ts` (retry strategy), `runner-normalization.ts` (input and output normalization)

##### P1-7: Authentication logic scattered

- **Evidence**: There are 8 files under `auth/`: `account-provider-oauth.ts`, `browser.ts`, `cli-oauth.ts`, `coding-plan-api-key.ts`, `credential-cipher.ts`, `localhost-callback.ts`, `shared-credentials.ts`, `index.ts`
- **Risk**: Each authentication method is implemented independently, without unified abstraction
- **Suggestion**: Define the `AuthProvider` interface, and each implementation follows a unified contract

##### P2-3: storage/session-store file level is too deep

- **Evidence**: 9 files under `storage/session-store/repositories/`, plus codecs, migration, etc., a total of 20+ files
- **Risk**: Simple SQLite storage is too fragmented
- **Suggestion**: Merge by aggregate root, such as `message-repository.ts` + `session-repository.ts` + `migration.ts`

---

### 2.4 @pixcode/bootstrap (11K lines of source code)

#### 2.4.1 Module positioning

- **Responsibilities**: Assemble core + adapters, provide application-level API, and orchestrate startup process
- **Current actual responsibilities**: Above + PixCode Protocol server + Custom command system + Workflow script runner + Model selection + Plug-in management + Session management
- **Deviations and Consequences**: script-workflow related code occupies 11 files (~3000 lines) and belongs to an independent subsystem

#### 2.4.2 Question list

##### P1-8: script-workflow subsystem embedded in bootstrap

- **Evidence**: `app/script-workflow-*.ts` has 11 files
- **Risk**: bootstrap assembly responsibilities mixed with workflow runtime logic
- **Suggestion**: Split into `@pixcode/workflow-runner` independent package

##### P1-9: pixcode-protocol subsystem embedding bootstrap

- **Evidence**: 13 files (~4000 lines) under `pixcode-protocol/`, containing the complete JSON-RPC server
- **Risk**: Coupling of protocol layer with bootstrap
- **Suggestion**: Split into `@pixcode/protocol-server` independent package

---

### 2.5 @pixcode/tui (7.3K lines of source code)

#### 2.5.1 Module positioning

- **Responsibilities**: Terminal UI rendering, user input processing, presentation layer status
- **Current actual responsibilities**: The above is basically reasonable, but `state.ts` carries too much display logic

#### 2.5.2 Question list

##### P1-10: tui depends on @pixcode/core — cross-layer calling

- **Evidence**: `"@pixcode/core": "workspace:*"` in `tui/package.json`
- **Risk**: The TUI layer should not directly depend on the business core layer, but should only rely on the types in contracts
- **Recommendation**: TUI interacts with the runtime through the interface in contracts and does not directly import core implementation

##### P2-4: app-*.ts naming confusion

- **Evidence**: 88 `app-*.ts` files, no hierarchical naming
- **Risk**: Difficulty locating code for specific functionality
- **Recommendation**: Create subdirectories according to functional areas: `components/`, `panels/`, `keyboard/`, `state/`

---

### 2.6 @pixcode/cli (6.8K lines of source code)

#### 2.6.1 Module positioning

- **Responsibilities**: CLI entry, parameter parsing, command routing
- **Current actual responsibilities**: above + TUI startup + runtime loading + command center + login process

#### 2.6.2 Question list

##### P1-11: There are too many tui-* files in the cli package

- **evidence**: `cli/src/` There is `tui-command.ts`,`tui-command-data.ts`,`tui-command-state.ts`,`tui-login-state.ts`,`tui-prompt-handler.ts`,`tui-runtime-loader.ts`,`tui-startup-locale.ts`,`tui-stderr.ts`,`tui-submit-metadata.ts`,`tui-workflow-panel.ts`,`tui-workspace-git.ts`,`tui-workspace-paths.ts` common 12 indivual tui-* document
- **RISK**: The CLI package takes on responsibilities that should be in the tui package
- **Suggestion**: Move the tui-* files into the `@pixcode/tui` package, the cli is only responsible for entry arrangement

##### P2-5: Test file is too large

- **Evidence**: `cli/tests/cli.unit.test.ts` line 4573
- **Risk**: Single file is too large, making test positioning difficult
- **Recommendation**: Split test files by functional areas

---

### 2.7 @pixcode/shared-types (35 lines of source code)

#### 2.7.1 Question List

##### P1-12: shared-types and contracts Overlapping responsibilities

- **Evidence**: `shared-types/src/index.ts` only defines a total of 5 types: `JsonValue`, `RunContext`, `GlobalLocale`, `GlobalOptions` and `RuntimeInfo`. Among them, `RuntimeInfo` also has `getRuntimeInfo` function in `environment.ts` of core
- **Risk**: New developers don’t know whether to put types in shared-types or contracts
- **Suggestion**: Merge shared-types into contracts, remove shared-types package

---

### 2.8 @pixcode/i18n (961 lines of source code)

#### 2.8.1 Module positioning

- Basically reasonable, only providing internationalized strings

##### P2-6: No test coverage

- **Evidence**: Only 75 lines of tests
- **Recommendation**: Supplement basic testing to ensure key integrity

---

### 2.9 Plug-in package

- `@pixcode/android-emulator-plugin`, `@pixcode/ios-simulator-plugin`, `@pixcode/document-skills-plugin`, `@pixcode/skill-creator-plugin`
- Basically reasonable, accessed through MCP protocol, decoupled from the main system
- **Problem**: No test coverage

---

## 3. Dead Code and Redundancy Project

### 3.1 Dead Code Candidate List

| Candidates | Position | Judgment Basis | Suggestions |
|------|------|----------|------|
| `PermissionDecisionResult` (runtime/types.ts) | `runtime/types.ts:266` | Duplicate with permission/service.ts definition, and has fewer fields (4 vs 9), the actual consumer uses the service.ts version | Delete the runtime/types.ts version |
| `ToolScheduleItem` (turn-state.ts) | `agent/turn-state.ts:126` | Duplicate definition with tool/scheduler.ts, with fewer fields (3 vs 8) | Remove turn-state.ts version |
| `core/src/output.ts` | `output.ts` | Export only `color`, `formatJson`, `supportsColor`, these are CLI layer concerns | Move to cli package or delete |
| `core/src/environment.ts` | `environment.ts` | Only export `getRuntimeInfo`, the return value type is the same as `RuntimeInfo` in shared-types | Move to bootstrap or delete |
| `PermissionDecisionResult` import in `AgentRuntime` declaration merge | `agent-runtime.ts:79` | The runtime/types.ts version is imported from deps, but the permission/service.ts version should actually be used | Use the contracts version uniformly |

### 3.2 Repeat logical map

| Duplicate logic | Position A | Position B | Difference | Recommended to keep |
|----------|--------|--------|------|----------|
| `PermissionDecisionResult` type | `runtime/types.ts` | `permission/service.ts` | The number of fields is different | Move into contracts and unify into one |
| `ToolScheduleItem` type | `agent/turn-state.ts` | `tool/scheduler.ts` | The number of fields is different | Move into contracts and unify into one |
| `estimateTokens` | `context/index.ts` | `compact/index.ts` | May be implemented differently | Unified to `context/token-estimator.ts` |
| `formatLocalIsoDate` | `contracts/time/local-date.ts` | `runtime/helpers/` usage | Single definition | Preserve contracts version |
| Provider business error parsing | `runtime/helpers/model-errors.ts` (line 422) | `adapters/src/model/provider-finish-business-error.ts` | Both places are parsing provider business errors | Unify to contracts or core |

### 3.3 Redundancy mode

**Mode 1: Each methods/*.ts function is a method of `this: AgentRuntimeInternal`**

30+ function files all declare `this: AgentRuntimeInternal`, and then install through `proto.xxx = xxx`. This means:
- Every function has access to all 40+ status fields
- Every function can call all 90+ methods
- Actual dependencies are only a small part of it

**Recommendation**: Group functions according to real dependencies and encapsulate them as independent services.

**Mode 2: WebFetch handler split into 8 files**

```
webfetch.ts → webfetch-cache.ts, webfetch-constants.ts, webfetch-content.ts,
              webfetch-errors.ts, webfetch-network.ts, webfetch-processing.ts,
              webfetch-trace.ts, webfetch-types.ts, webfetch-url.ts
```

9 files process one tool, but the actual logic is about 300 lines. Excessive splitting increases navigation costs.

**Recommendation**: Merge into 3 files in the `webfetch/` directory: `handler.ts`, `network.ts`, `types.ts`.

---

## 4. Refactoring roadmap and priorities

### P0 — The one that affects the correctness/stability/maintenance cost the most (must be changed)

#### P0-A: Unified repetition type definition

- **Scope of changes**: `core/src/runtime/types.ts`, `core/src/permission/service.ts`, `core/src/agent/turn-state.ts`, `core/src/tool/scheduler.ts`
- **Migration Steps**:
  1. Define authoritative `PermissionDecisionResult` and `ToolScheduleItem` in `@pixcode/contracts`
  2. All consumers in core are imported from contracts instead
  3. Delete duplicate definitions in core
- **Risk**: Low — pure type migration, compiler will catch omissions
- **Verification**: `pnpm run typecheck`
- **PR granularity**: 1 PR

#### P0-B: Fix `modelAdapter?: any` type escape

- **Scope of changes**: `core/src/runtime/agent-runtime.ts`, `core/src/runtime/types.ts`
- **Migration Steps**:
  1. Confirm that the `ModelPort` interface (defined in contracts) meets all core calling requirements
  2. Change `modelAdapter?: any` to `modelAdapter?: ModelPort`
  3. Fix all types of errors
- **Risk**: Medium — Need to confirm that the ModelPort interface is fully covered
- **Verification**: `pnpm run typecheck` + related integration tests
- **PR granularity**: 1 PR

#### P0-C: Move business logic functions out of contracts

- **Scope of changes**: `contracts/src/memory/index.ts`, `contracts/src/compact/index.ts`, `contracts/src/rewind/index.ts`
- **Migration Steps**:
  1. Identify all non-pure types/schema exports in contracts
  2. Create corresponding modules in core to receive these functions
  3. Contracts are retained for re-export for a period of time (transition period), marked `@deprecated`
  4. Delete re-export in contracts in the next version
- **Risk**: Medium — All downstream import paths need to be updated
- **Verification**: `pnpm run typecheck` + full test
- **PR granularity**: Split 3 PRs (memory, compact, rewind) by subdomain

### P1 — Affects scalability/collaboration efficiency (recommended to change as soon as possible)

#### P1-A: Split AgentRuntime God Object

- **Scope of changes**: `core/src/runtime/` All
- **Migration Steps**:
  1. **Phase 1**: Extract pure computing modules (no state dependencies)
     - `context-usage.ts` → `context/usage-metrics.ts`
     - Threshold calculation in `compact/policy.ts` → `compact/calculator.ts`
  2. **Phase 2**: Extract PersistenceService
     - Extract all `persist*` methods from methods
     - Inject `SessionStorePort` + `SessionEventStorePort`
  3. **Phase 3**: Extract CompactManager
     - Extract `compact*.ts`, `microcompact.ts` from methods
     - Inject `MessageHistory`, `ModelPort`, `PersistenceService`
  4. **Phase 4**: Extract TurnOrchestrator
     - Extract `turn.ts`, `turn-loop.ts`, `turn-model-step.ts`, `turn-tools.ts` from methods
     - Arrange CompactManager, ToolDispatcher, ContextManager
  5. **Phase 5**: AgentRuntime becomes thin Facade
     - Only holds references to each service
     - The public API remains unchanged and is delegated internally to each service.
- **Risk**: High — Core architecture changes need to be implemented gradually
- **Rollback Strategy**: Each Phase can be rolled back independently; AgentRuntime Facade remains API compatible
- **Verification**: Run full test + manual smoke test after each Phase
- **PR granularity**: 1-2 PRs per Phase

#### P1-B: Eliminate centralized re-export of deps.ts

- **Scope of changes**: `core/src/runtime/deps.ts`, all `methods/*.ts`
- **Migration Steps**:
  1. Each methods file is changed to import the required type directly from `@pixcode/contracts`
  2. Import the required implementation from its own module
  3. Gradually reduce deps.ts and finally delete it
- **Risk**: Low — Pure import path change
- **Verification**: `pnpm run typecheck`
- **PR granularity**: 2-3 PRs (batched by methods files)

#### P1-C: Split subsystems in bootstrap

- **Scope of changes**: `bootstrap/src/app/script-workflow-*.ts`, `bootstrap/src/pixcode-protocol/`
- **Migration Steps**:
  1. script-workflow → `@pixcode/workflow-runner` package
  2. pixcode-protocol → `@pixcode/protocol-server` package
  3. bootstrap references through dependencies
- **Risk**: Medium — Room dependencies need to be adjusted
- **Verification**: `pnpm run typecheck` + `pnpm run test:unit`
- **PR granularity**: 2 PRs

#### P1-D: Move the tui-* files in the cli package into the tui package

- **Scope of changes**: `cli/src/tui-*.ts` (12 files), `@pixcode/tui`
- **Migration Steps**:
  1. Identify dependencies on other modules of the cli package in tui-* files
  2. Decoupling through interfaces/events
  3. Migrate one by one
- **RISK**: LOW
- **Verification**: `pnpm run typecheck` + `pnpm run test:unit`
- **PR granularity**: 1 PR

#### P1-E: TUI does not directly depend on core

- **Scope of changes**: import statement of `@pixcode/tui`
- **Migration Steps**:
  1. Audit all imports of tui to core
  2. Replace one by one with imported types from contracts + interact through events/interfaces
- **Risk**: Medium — May need to add new contracts interface
- **Verification**: `pnpm run typecheck`
- **PR granularity**: 1 PR

#### P1-F: Merge shared-types into contracts

- **Scope of changes**: `@pixcode/shared-types`, all referrers
- **Migration Steps**:
  1. Move `JsonValue`, `RunContext`, `GlobalLocale`, `GlobalOptions`, `RuntimeInfo` into contracts
  2. shared-types retain re-export tag deprecated
  3. Update all imports
- **RISK**: LOW
- **Verification**: `pnpm run typecheck`
- **PR granularity**: 1 PR

### P2 — Style and engineering specifications (can be managed step by step)

| P2 item | Change scope | PR granularity |
|-------|----------|---------|
| P2-A: 400+ line file split | 8+ files | 1 PR each |
| P2-B: TUI app-*.ts organized by subdirectories | `@pixcode/tui/src/` | 1 PR |
| P2-C: adapters/model/runner-* merge | `adapters/src/model/runner-*.ts` | 1 PR |
| P2-D: webfetch 9 files merged into 3 | `core/src/tool/handlers/webfetch*.ts` | 1 PR |
| P2-E: cli test file splitting | `cli/tests/cli.unit.test.ts` (line 4573) | 1 PR |
| P2-F: contracts/session-store.port.ts split | 750 lines | 1 PR |

---

## 5. Recommended engineering enhancements

### 5.1 Directory structure and layering specifications

Recommended core package directory structure:

```
core/src/
  agent/
    turn-orchestrator.ts # Replace methods/turn.ts + turn-loop.ts
    turn-state.ts # reserved
    message-history.ts # reserved
    session-history-hydrator.ts # reserved
  compact/
    manager.ts # Replace methods/compact*.ts + microcompact.ts
    policy.ts # Policy function moved in from contracts
    calculator.ts #Pure calculation function
  context/
    builder.ts # reserved
    usage-metrics.ts # Extracted from methods/context-usage.ts
    sections/ # reserved
  permission/
    service.ts # reserved
    broker.ts # reserved
  persistence/
    service.ts # Extracted from methods/message-persistence.ts + events.ts
  tool/
    dispatcher.ts # Replace methods/tools.ts
    executor/ # reserved
    handlers/ # reserved
    registry.ts # reserved
    scheduler.ts # reserved
  subagent/ # reserved
  workflow/ # split the future into independent packages
  runtime-facade.ts # AgentRuntime thin Facade
  types.ts # Contains only Facade public types
```

### 5.2 Code specifications and static inspection

- Currently there are `oxlint` + `oxfmt`, covering the basic specifications
- **Suggestions to add**:
  - `eslint-plugin-max-lines` or custom lint rule: a single file should not exceed 400 lines
  - `eslint-plugin-boundaries`: prohibit tui from directly importing core implementation
  - `tsc --noEmit` as CI gatekeeper (currently configured)
  - `knip` detects unused exports (currently configured but not executed in CI)

### 5.3 Test strategy

| Level | Current | Recommendations |
|------|------|------|
| contracts | ~2K lines, mainly testing schema | Supplementary Port interface compatibility testing |
| core | ~23K lines, mainly integration testing | After splitting, single testing will be added for each service |
| adapters | ~12K lines | Supplementary model runner single test |
| bootstrap | ~6.6K lines | Supplementary assembly logic single test |
| cli | ~5K lines | Split test file of 4573 lines |
| tui | ~5.5K lines | basically reasonable |

**Key suggestion**: After AgentRuntime is split, each sub-service (CompactManager, PersistenceService, etc.) should have independent unit tests and no longer rely on the implicit state of `this: AgentRuntimeInternal`.

### 5.4 Observability

- Currently there are `TraceContext` propagation and structured logs, well designed
- **Suggestions to add**:
  - After each Phase 1-5 split is completed, add an independent `module` identifier for the new service
  - Record method delegation logs in `runtime-facade.ts` to facilitate tracing the call chain
  - Add call timing metric to `modelAdapter` (currently only `runner-record.ts` has some records)

---

## Appendix: Quick Wins (can be repaired immediately, no architectural adjustments required)

| # | Fixes | Effort | Impact |
|---|--------|--------|------|
| 1 | Delete the duplicate `PermissionDecisionResult` in `runtime/types.ts` and use the `permission/service.ts` version uniformly | 0.5h | Eliminate the hidden danger of type inconsistency |
| 2 | Delete the duplicate `ToolScheduleItem` in `turn-state.ts` and use the `scheduler.ts` version uniformly | 0.5h | Eliminate the potential for type inconsistency |
| 3 | Extract pure functions such as `estimatedMetric`/`sumMetrics` in `context-usage.ts` into independent modules | 1h | Reduce the number of God Object methods |
| 4 | Change `modelAdapter?: any` to `modelAdapter?: ModelPort` | 2h | Restore type safety |
| 5 | Change `import { ... } from "../deps.js"` in each methods file to import directly from `@pixcode/contracts` | 3h | Improve readability |
| 6 | Merge `shared-types` into `contracts` | 1h | Reduce the number of packages |
