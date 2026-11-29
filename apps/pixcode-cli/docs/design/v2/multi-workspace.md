# Multi-Workspace / `--add-dir` Design Draft v2

> Historical draft: 2026-09 Virtual Project Refactoring did not adopt the multi-workspace model of this article. The current solution is that the Host parses the project roots and only passes the directory list (`additionalDirectories`) through the protocol. The CLI is not aware of the project, and the additional directories are only consumed by skills/commands/subagents and the writable scope; see Section 4.3 of `docs/superpowers/specs/2026-09-09-virtual-project-design.md`. The following is for historical records only.

## Target

Add explicit multi-workspace capabilities to PixCode CLI, so that one session can target one main workspace and multiple additional workspaces at the same time.

The first goal is not to "allow access to more paths", because the current implementation does not strictly block paths outside the workspace at the core path layer; the first goal is to turn multiple workspaces into first-class status:

- Have clear session/runtime/permission/context contract.
- There is a stable CLI/TUI/PixCode app-server entry.
- There is a workspace scope that is durable, recoverable, and auditable.
- Subsequent sandbox, resume, skills, AGENTS.md, and MCP can be gradually connected instead of continuing to scatter semantics in the `cwd` special clause.

## Semantic selection

`--add-dir` has two possible semantics:

- Narrow semantics: "extra writable root directory". The CLI parses the directory into an absolute path using `cwd` and incorporates it into the writable roots of the sandbox/permission profile; when the current effective permissions do not support extended writable roots, an error or warning will be reported directly without pretending to be effective. There are few intrusion points, but it is not responsible for the grouping of instructions, skills, plugins, and sessions in additional directories.
- Wide semantics: "Add the directory to the current workspace scope". The directory is also incorporated into tool permission context and sandbox allowWrite, and participates in the loading of instructions, rules, skills, and plugin settings. The interactive mode supports `/add-dir` and distinguishes between session-only and persistence to local settings. The semantics are complete, but deeply coupled with trust / permission / sandbox / context. The user perception is more like "adding another repo to the current workbench".

## Suggestions for PixCode

We will not create wide semantics at once, nor will we stop at narrow semantics. It is recommended to proceed in stages:

- The state model is designed with wide semantics: make "workspace roots" explicit session/runtime state.
- The implementation rhythm starts from a narrow point: first connect the CLI, runtime, session, permission, and context contracts, and then gradually connect skills, AGENTS.md, sandbox, and resume.

Core judgment:

1. Currently PixCode only has a single `workingDirectory` first class citizen.
2. Currently `workspaceRoot` is just a single-valued alias in the tool context.
3. The current permission rules only remember `allow/deny/ask`, and there is no special contract for "extra workspace root directory".
4. The current path policy and tests clearly allow paths outside the workspace, so now add a `--add-dir`. If state modeling is not done first, the functional value will be very weak, and it will also mislead users into thinking that this is the permission boundary.

So the first step should be to introduce `WorkspaceScope` instead of stacking flags first.

## Target semantics

It is recommended to define multiple workspaces as:

- A session always has a `primaryRoot`.
- A session can have zero to more `additionalRoots`.
- A session always has a current `workingDirectory`, which must fall within some root.
- File tools, grep/glob, bash `cwd`, ​​skills, instructions, resume strategies all read the same `WorkspaceScope`.

It is recommended not to define "multiple workspaces" as "multiple session cwds active at the same time". The active cwd still maintains a single value to avoid increasing the complexity of tool execution, context display and session recovery.

## non-target

Not to do in the first stage:

- Automatic discovery of sibling repo.
- Maintain multiple active cwds at the same time like an IDE.
- Automatically pour the complete git status of all additional directories into the prompt.
- Complete trust UI at workspace level.
- Hard filesystem deny based on workspace roots unless execution/fs adapter is also connected simultaneously.

## Recommended data model

Add a new set of contracts:

```ts
type WorkspaceRootRole = "primary" | "additional";

interface WorkspaceRoot {
  path: string; // canonical absolute path
  role: WorkspaceRootRole;
  label?: string; // basename by default
}

interface WorkspaceScope {
  workspaceId: WorkspaceId;
  primaryRoot: string;
  additionalRoots: string[];
  allRoots: string[];
}
```

Recommended constraints:

- `primaryRoot` must be a semantically stable source of `allRoots[0]`, but does not require the array order to be visible externally.
- `allRoots` must canonicalize, dedupe, and remove subdirectories contained by existing root.
- `workingDirectory` must satisfy "located within a root".
- `workspaceId` is generated by a stable hash of `primaryRoot + sorted(additionalRoots)`.

## Persistence recommendations

Don’t change the SQLite schema in the first step.

The warehouse already has:

- `session.workspace_id`
- `local_setting(scope, scope_id, namespace, key, value, ...)`

Therefore it is recommended:

- The session continues to write `directory`, but starts filling in `workspaceID`.
- workspace roots metadata is placed in `local_setting`:
  - `scope = "workspace"`
  - `scope_id = workspaceId`
  - `namespace = "workspace"`
  - `key = "roots"`

value shape:

```json
{
  "version": 1,
  "primaryRoot": "/abs/project-a",
  "additionalRoots": ["/abs/project-b"]
}
```

benefit:

- No need for new migration to run through first.
- The existing `workspace_id` column finally has a practical use.
- If you want to add workspace title, recent root, and trusted roots later, you can continue to use the same storage entrance.

## CLI / TUI / PixCode app-server entry

### CLI

In the first stage, `--add-dir <path>` is added, repeatable.

Behavior:

- For relative paths, use the CLI `--cwd` to resolve the main working directory to find the absolute path.
- Create `WorkspaceScope` at startup and inject runtime.
- Illegal directories, duplicate directories, and directories overwritten by existing root will give stable warnings or errors.

### TUI

Do not do `/add-dir` at the beginning. It is recommended to do it directly:

- `/workspace`
- `/workspace add <path>`
- `/workspace remove <path>`
- `/workspace list`

reason:

- There will be active root, display, resume, trust and other actions in the future.
- `/add-dir` is too much like a one-time path whitelist, which is not conducive to long-term evolution.

If you want to be compatible with migration, you can make alias for `/add-dir` to `/workspace add` later.

### PixCode app-server

PixCode app-server session/new It is later recommended to allow the client to pass `cwd` and `additionalDirectories`.

However, in the first stage, you can only open the local CLI/TUI, and PixCode app-server maintains a single workspace first.

## Core / Contracts Change Suggestions

### 1. Runtime configuration

`AgentRuntimeConfig` should no longer rely solely on `workingDirectory` to express workspaces. It is recommended to add:

```ts
interface WorkspaceRuntimeConfig {
  primaryRoot: string;
  additionalRoots: string[];
}
```

and retain:

- `workingDirectory`

As the currently active directory, not the only workspace definition.

### 2. ToolExecutionContext

Currently there are only:

- `workingDirectory`
- `workspaceRoot`

The suggested evolution is:

```ts
workingDirectory: string;
primaryWorkspaceRoot: string;
workspaceRoots: string[];
workspaceRoot: string; // Compatibility field, temporarily equal to primaryWorkspaceRoot
```

This allows tool handlers to be migrated in stages, avoiding the need to change all tools at once.

### 3. ContextSourcePort

Currently `ContextSourceRequest` has only a single `workingDirectory`.

It is recommended to add:

```ts
workspaceRoots?: string[];
primaryRoot?: string;
```

And extend the context snapshot so that the instruction / project context can be parsed by root.

### 4. ExecutionSandboxPolicy

The current execution sandbox contract cannot express additional roots. It is recommended to add:

```ts
workspaceRoots?: string[];
writableRoots?: string[];
```

Even if the Node adapter does not enforce enforcement in the first stage, the contract must be completed first, otherwise the subsequent execution adapter can only continue to eat the implicit global state.

### 5. Permission contract

Do not stuff additional directories into existing `PermissionRuleset.allow/deny/ask`.

It is recommended to add an independent workspace update contract, for example:

```ts
type PermissionUpdate =
  | {
      type: "addRules";
      behavior: "allow" | "deny" | "ask";
      rules: PermissionRuleValue[];
    }
  | {
      type: "addWorkspaceRoots";
      roots: string[];
      destination: "session" | "workspace";
    }
  | {
      type: "removeWorkspaceRoots";
      roots: string[];
      destination: "session" | "workspace";
    };
```

In this way, TUI approval and future `/workspace add --remember` can follow the same update chain.

## Context / AGENTS.md / Skills

### Recommended strategy

First stage:

- `EnvInfo` still only displays the environment corresponding to the current `workingDirectory`.
- `AGENTS.md` / `CLAUDE.md` continue to read active cwd up the chain first.
- Additional roots only load the top-level instruction files of their respective roots in the "additional workspace instructions" method and set separate budgets.

Second stage:

- skills discovery adds `.pixcode/skills`, `.agents/skills`, `.claude/skills` of each additional root to the root list.
- The project context can generate summaries by root, but do not stuff the complete package scripts/git status of each root into the prompt.

### Why is it not recommended to directly access all dynamic contexts in the first stage?

Because PixCode's current context builder, skills adapter, resume, and permission are all still single-workspace abstractions. Connecting additional roots to all dynamic contexts at once will increase prompt size, cache miss, and recovery complexity.

## Resume / Session grouping

Currently `--continue` and session list basically match exactly according to `directory`.

It is recommended to take two steps:

### Phase 1

- Session persistence starts by writing `workspaceID`.
- `--continue` behavior remains compatible with home directories first.

### Phase 2

- If the current cwd falls in a certain workspace roots, `/continue` and session list can be searched by `workspaceID` or "cwd belongs to workspace roots".
- When the old session does not have a `workspaceID`, fall back to the current directory logic.

## Critical reminder for existing implementations

### 1. The current `--add-dir` cannot be used to declare security boundaries.

The current core path policy and tests explicitly allow paths outside the workspace; Bash `cwd` also allows exiting root.
So before execution/fs adapter actually eats `workspaceRoots`:

- `--add-dir` is mainly workspace membership semantics.
- Not filesystem enforcement semantics.

### 2. Separate project permission and workspace membership first

The project permission is currently "Tool Rules", not "Workspace Topology".

If you shoehorn the roots into a `PermissionRuleset`:

- Will mix `allow/deny/ask` rules with workspace topology.
- Session resume, list, and UI display cannot get clean workspace metadata.

## Phased implementation

### Phase 0: Specifications and Contracts

- Added this spec.
- Explicit `WorkspaceScope` / `WorkspaceRoot` contracts.
- Clarify the incremental fields of `ExecutionSandboxPolicy`, `ToolExecutionContext`, and `ContextSourceRequest`.
- For explicit persistence, use `workspace_id + local_setting(scope=workspace)`.

### Phase 1: Minimum available multiple workspaces

- CLI support `--add-dir`.
- bootstrap construct `WorkspaceScope`.
- runtime/tool ​​executor/context source can get `workspaceRoots`.
- Session persistence writes `workspaceID` and workspace roots metadata.
- TUI can at least show the current workspace roots.

### Phase 2: Workspace-aware context

- Additional roots of AGENTS.md / CLAUDE.md access budget loading.
- Skill discovery supports additional roots.
- session list / continue supports workspace grouping.

### Phase 3: Workspace-aware permission and sandbox

- PermissionUpdate supports add/remove workspace roots.
- `/workspace add/remove` unifies session-only and remember.
- execution adapter / sandbox adapter starts to actually consume `workspaceRoots` / `writableRoots`.

### Phase 4: Deep Water Capabilities

- PixCode app-server multi-workspace injection.
- workspace-level trust/remember policy.
- active root switch.
- workspace level MCP/plugin/memory policy.

## Test list

At least these tests should be included in the first phase:

- CLI `--add-dir` can be passed in repeatedly, and the path is correctly normalized by `--cwd`.
- Subdirectories, duplicate directories, and directories covered by parent directories will be dedupe.
- runtime/tool ​​context can see `workspaceRoots`.
- The `workspaceID` is written when the session is persisted for the first time, and the workspace roots metadata can be read back.
- Resume is not affected when old session does not have `workspaceID`.
- The behavior of context source is exactly the same as the current one when no additional roots are passed.

Will be added in subsequent stages:

- `/workspace add/remove/list`
- skill roots stacking
- AGENTS.md multi-root loading
- execution sandbox roots enforcement
-Restore the same workspace session from additional root cwd

## Recommended landing order

If you start doing it right away, I suggest the order is:

1. Contracts are first supplemented with `WorkspaceScope` related types.
2. bootstrap/runtime/session persistence get through workspace metadata.
3. CLI `--add-dir` access.
4. Context / skills / TUI and then pick them up one by one.
5. Finally, make a strong constraint sandbox.

## in conclusion

For PixCode, `--add-dir` should not be just "a few more writable roots", otherwise the benefits will be too small; it is also not suitable to make a "full system deeply coupled workspace trust" with the first cut.

The most appropriate path is:

- First put `WorkspaceScope` into first class state.
- Make `--add-dir` an explicit entry into this state again.
- Then progressively wire in the order of session/persistence/context/skills/permission/sandbox.

In this way, we can get the multi-workspace capability available as soon as possible without completely breaking the current single `cwd` hypothesis in one change.
