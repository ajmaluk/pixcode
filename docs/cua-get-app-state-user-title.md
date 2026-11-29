# CUA `get_app_state` User Title

## Feature Summary

| Field            | Value                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Developer intent | Let the model provide a specific, user-readable operation title for "reading the app interface", avoiding all observation actions showing the same generalized copy |
| Capability       | Computer Use observation tool projection                                                                                                                            |
| Change layer     | validation + presentation                                                                                                                                           |
| Operating mode   | planning                                                                                                                                                            |
| Primary seeds    | `apps/pixcode-cli/packages/core/src/mcp/index.ts`, `packages/ui/src/ToolCallBlocks/renderers/cua.tsx`                                                               |
| Out of scope     | Changing Computer Use Helper permission boundaries, changing `get_app_state` observation results, requiring other CUA tools to provide titles                       |

## Product Contract

- The model-visible input schema for official CUA `get_app_state` must include a required `title`: 1–120 characters long, in the user's current language, describing the purpose of this read, rather than restating implementation names such as `get_app_state`, CUA, or MCP.
- `title` is PixCode display metadata and does not belong to upstream `pixcode-cua` runtime parameters. The Core MCP bridge must remove it before calling `McpPort.callTool`, avoiding breakage of the upstream strict schema.
- Conversation tool cards preferentially display `input.title`. When old sessions or historical provider calls have no title, continue falling back to "Read {app} app interface" or "Read app interface".
- This convention applies only to CUA `get_app_state`. Same-named tools in ordinary MCP, other CUA tools, and `node_repl`'s existing title contract all remain unchanged.

## UI Surface Matrix

| User scenario             | UI entry                  | Shared implementation                          | Display/draft owner                        | Validation/gating                                                                 | Commit action                                       | Authority/persistence                                                                    | Mode boundary                                                                                                  | Must remain isolated from                                   |
| ------------------------- | ------------------------- | ---------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Model reads app interface | Conversation CUA tool row | MCP descriptor projection + `CuaToolCallBlock` | Agent tool input / Conversation projection | Core injects required title; dual gating by CUA server identity + `get_app_state` | `McpPort.callTool`, stripping title before the call | CUA runtime owns only real observation parameters; title projects with tool call history | Desktop continuous and mobile replayable display the same persisted input, without changing delivery semantics | Upstream CUA parameter schema, other MCP, other CUA actions |

## State And Call Boundary

```text
CUA tools/list descriptor
        |
        | Core overlays required title only for official get_app_state
        v
Model tool contract -----> model emits { title, app_ref, ... }
                                  |
                    +-------------+-------------+
                    |                           |
                    v                           v
          Conversation projection      MCP bridge runtime call
                    |                           |
                    | display input.title          | remove title
                    v                           v
             CUA tool summary          pixcode-cua get_app_state
                                                |
                                                v
                                      Helper observation result
```

## Shared And Divergent Behavior

| Concern            | Shared                                                                    | Deliberately different                                                                                     | Why it matters                                                                |
| ------------------ | ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Model title        | Like `node_repl`, the model provides a short title                        | CUA title is overlaid by Core onto the external MCP descriptor; `node_repl` defines it in its own contract | The external CUA server should not be forced to recognize PixCode UI metadata |
| UI fallback        | New and old sessions both use the same CUA renderer                       | New calls prefer the model title; old calls keep localized fixed copy                                      | Historical tasks must remain renderable                                       |
| runtime parameters | Existing parameters such as `app_ref` and `detail` pass through unchanged | Only `title` is removed before dispatch                                                                    | Observation semantics and upstream compatibility must not change              |

## Feature Relationships

| Rank           | From                    | Semantic edge                   | To                             | Why inspect it                                                | Evidence                |
| -------------- | ----------------------- | ------------------------------- | ------------------------------ | ------------------------------------------------------------- | ----------------------- |
| must-inspect   | CUA tools/list          | projects model contract through | Core MCP bridge                | Required fields must really enter the provider schema         | `registerMcpTools`      |
| must-inspect   | Core MCP bridge         | strips display metadata before  | CUA runtime                    | The upstream contract does not include title                  | `McpPort.callTool`      |
| must-inspect   | Conversation projection | renders title in                | CUA tool card                  | Users need to see the specific purpose described by the model | `CuaToolCallBlock`      |
| invariant-only | CUA title projection    | must not change                 | Helper/broker authorization    | title is unrelated to permissions, tokens, and TCC owner      | CUA broker spec         |
| invariant-only | CUA title projection    | must not change                 | continuous/replayable delivery | title is only part of existing tool input                     | conversation projection |

## Must-Preserve Invariants

| Invariant                                                                 | Surfaces/modes                           | Proof needed                                           |
| ------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------ |
| Only official CUA `get_app_state` is required to have title               | local/current/legacy server names        | Bridge unit tests cover CUA vs ordinary MCP boundaries |
| `title` is not sent to upstream CUA                                       | Agent runtime                            | `McpPort.callTool` parameter assertions                |
| Old sessions without title remain readable                                | Desktop/Web/Mobile history               | Renderer fallback unit tests                           |
| Model title takes precedence over fixed app copy in tool cards            | Desktop/Web/Mobile conversation          | Renderer summary unit tests                            |
| Computer Use Helper permissions and remote attachment semantics unchanged | macOS desktop-local / mobile shared host | No broker, protocol, or delivery file changes          |

## Codegraph Evidence

The current worktree has no callable codegraph command or index, so feature-graph code seeds and precise symbol searches verify depth-2 paths, without claiming a complete static call graph.

| Seed                        | Query            | Direct callers / key path                                                          | Depth | Interpretation                                                                    |
| --------------------------- | ---------------- | ---------------------------------------------------------------------------------- | ----- | --------------------------------------------------------------------------------- |
| `registerMcpTools`          | symbol/file scan | MCP tools/list → `createMcpToolEntry` → ToolRegistry contract / `McpPort.callTool` | 2     | The same bridge owns both provider schema and runtime dispatch boundaries         |
| `CuaToolCallBlock`          | symbol/file scan | `ToolCallBlock` CUA route → summary projection                                     | 2     | Summary currently uses fixed i18n copy and can safely add title priority          |
| `buildNodeReplDisplayModel` | symbol/file scan | node_repl input title → renderer summary                                           | 2     | The existing product precedent is model title first, implementation-name fallback |

## Graph Delta

| Status    | Node/edge                                        | Semantic reason                                                        | Action               |
| --------- | ------------------------------------------------ | ---------------------------------------------------------------------- | -------------------- |
| confirmed | `capability.computer-use` aliases/docs           | `get_app_state` user title becomes searchable product semantics        | Update feature graph |
| confirmed | `service.cua-tool-contract-projection`           | Core bridge owns model schema overlay and runtime stripping boundaries | Add node and edges   |
| confirmed | `surface.computer-use-task-experience` code seed | The dedicated CUA renderer is the current user-visible landing point   | Add code seed        |

## Boundary Decisions And Pruning

| Boundary                 | Decision                                                 | Includes                                                                     | Excludes / prunes                                         | Source                             |
| ------------------------ | -------------------------------------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------- | ---------------------------------- |
| Tool scope               | Change only `get_app_state`                              | Current official, `computer-use`, and legacy `pixcode-cua` server identities | Other tools such as screenshot, click, and type           | User request                       |
| Title authority          | Model input.title is the display authority for new calls | 1–120 characters, user language                                              | UI rewriting model titles secondarily from app names      | User request + node_repl precedent |
| Upstream compatibility   | title is stripped before Core dispatch                   | provider contract, history projection                                        | Modifying or upgrading the external CUA package schema    | Current dependency boundary        |
| Historical compatibility | Missing title uses existing i18n fallback                | Old sessions, old providers                                                  | Migrating historical inputs                               | Compatibility invariant            |
| Multi-client matrix      | Prune by projection invariants                           | Desktop and mobile each take representative renderer unit-test semantics     | Expanding the theme/locale × clientMode Cartesian product | No layout or delivery changes      |

## Accepted Cases

| Case ID      | Setup                        | Action                   | Assertions                                                                  | Evidence layers | E2E status |
| ------------ | ---------------------------- | ------------------------ | --------------------------------------------------------------------------- | --------------- | ---------- |
| CUA-TITLE-01 | official CUA descriptor      | Register `get_app_state` | model schema `title` is required and original required fields are preserved | contract unit   | automated  |
| CUA-TITLE-02 | Model call includes title    | Execute tool handler     | `McpPort.callTool` receives other parameters but not title                  | runtime unit    | automated  |
| CUA-TITLE-03 | New CUA tool row             | Render summary           | Preferentially shows model title, not fixed app summary                     | UI unit         | automated  |
| CUA-TITLE-04 | Historical row without title | Render summary           | Falls back to existing localized app summary                                | UI unit         | automated  |

## Planning Handoff

| Item             | Destination                                                               | Status     |
| ---------------- | ------------------------------------------------------------------------- | ---------- |
| Spec update      | This document                                                             | complete   |
| Case catalog     | Accepted Cases in this document                                           | complete   |
| Coverage matrix  | Accepted Cases in this document                                           | complete   |
| Decision backlog | none                                                                      | complete   |
| E2E handoff      | No new E2E; contract/runtime/UI unit tests suffice to cover this boundary | not-needed |
