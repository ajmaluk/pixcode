# CLI tool visibility Denylist Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. This article also serves as the initial design spec of `--disallowedTools`; if the semantics change before implementation, please update this article first and then change the code.

**Goal:** Add `--disallowedTools` / `--disallowed-tools <tools...>` to `pixcode` CLI, allowing users to remove specified tool rules from the runtime tool pool in a single run, instead of only changing approval permissions.

**Architecture:** Add runtime-scoped `toolDisallowlist`, parsed by CLI and passed through to `AgentRuntimeConfig`. Built-in, MCP, embedded search, and subagent child runtimes all consume the same denylist when registering or deriving toolsets, ensuring disallowed tools do not enter provider-visible `tools[]` or remain in the local executable registry.

**Tech Stack:** TypeScript, Node `parseArgs`, Vitest, pixcode-cli core runtime, built-in tool registry, MCP registry, subagent runtime.

## Global Constraints

- Write the spec first and then implement it; this article is the initial spec for this function.
- The semantics of `--disallowedTools` is that the tool exposure is removed and `permission.disallowedTools` is not reused.
- `--disallowed-tools` and `--disallowedTools` share a help entry, indicating to remove the entire tool from the available toolset of this prompt/TUI; the example uses `"Bash Edit"` or `Bash,Edit` to avoid implying support for content matching by command.
- `<tools...>` is variadic and supports commas or normal spaces outside parentheses. Compatible with receiving rule strings such as `Bash(git *)`, but filtering only uses the tool name before the brackets: this input will remove the entire `Bash` and will not limit `git *` only.
- denylist only applies to this CLI runtime and does not write persistent configuration.
- agent schema semantics are: explicit `tools` replaces the default toolset; `disallowedTools` is only removed from the default toolset, and `disallowedTools` is ignored when `tools` exists. The PixCode CLI main session does not expose the `--tools` flag at this stage; when the internal `toolAllowlist` and CLI `toolDisallowlist` exist at the same time, they are processed as deny wins to avoid re-exposing the default tools denied by the CLI.
- Need to cover both headless prompt and TUI prompt to create a link.
- Need to cover built-in tools, MCP tools, embedded search branch, subagent child runtime.
- Do not modify the desktop/app-server/mobile remote protocol; only the pixcode-cli runtime scope is done at this stage.
- At least execute the target test after the modification is completed; execute `pnpm typecheck` and `pnpm lint` before merging.

---

## Terms and Boundaries

- **permission denylist**: There is already `permission.disallowedTools`, which represents the approval/execution permission rules. It is not equivalent to whether the tool is present in the model request.
- **visibility denylist**: This feature adds `toolDisallowlist`, which means that the tool is removed from the runtime visible and executable collection.
- **provider-visible tools**: `tools[]` ultimately sent to the model request.
- **registry tools**: A collection of registered and executable tools within the runtime.
- **parent denylist**: `toolDisallowlist` obtained by top-level CLI flag.
- **subagent profile denylist**: There is already `disallowedTools` of subagent profile/frontmatter, which only expresses which tools are subtracted by the subagent itself.

## User visible semantics

### CLI help contract

- Chinese and English help use `-p, --prompt <text>` uniformly, and the prompt word is passed in as a string parameter.
- Do not display `--print`, `--settings`, `--permission-mode`, `--max-turns`, `--allowed-tools`, `--allow-main-worktree-yolo` that are not implemented by the parser; they continue to report errors based on unknown parameters, and no new compatible parsing is added.
- denylist only lists two aliases in one entry, indicating that it only applies to this prompt/TUI, does not modify the persistence configuration, and is not a permission rule matching the command content.
- This reorganization only corrects copywriting and documentation, and does not change parameter parsing, tool registration, permissions, protocols or session life cycles.

### Flag semantic baseline

- CLI help exposes `--disallowedTools, --disallowed-tools <tools...>`, described as comma or space separated tool names to deny.
- The SDK/subprocess forwarding path will serialize the `disallowedTools` array into the `--disallowedTools` plus comma concatenated value.
- There are both `disallowed-tools` and the canonical alias `disallowedTools` in the command/skill frontmatter; the semantic is to remove it from the model tool surface when the current file is active.
- The semantics of `disallowedTools` in the agent schema is to remove from the default toolset; if `tools` is set explicitly, `disallowedTools` is ignored.
- PixCode uses `-p` as a short alias of `--prompt` at this stage to express the headless prompt entry.

### Supported flags

```bash
pixcode --disallowedTools Bash,Edit -p "Analyze"
pixcode --disallowed-tools Bash,Edit -p "Analyze"
pixcode --disallowedTools Bash --disallowedTools Edit -p "Analyze"
pixcode -p "Analyze" --disallowedTools Bash Edit
pixcode -p "Analyze" --disallowed-tools "Bash Edit"
```

### variadic border

```bash
# This will be parsed into disallowedTools = ["Bash", "Edit"], prompt = "Analyze",
# Because <tools...> will swallow subsequent bare positional until it encounters the next option; -p is the option boundary.
pixcode --disallowedTools Bash Edit -p "Analyze"

# If there is no option boundary behind it, bare positional will continue to be treated as disallowedTools.
pixcode --disallowedTools Bash Edit SomeBareToken

# This will be parsed as disallowedTools = ["Bash(git *)", "Edit"],
# Because the quoted token is still split internally by ordinary spaces outside the brackets, the `git *` within the brackets remains in the same rule.
# When registering a tool, only the name before the brackets will be taken, so the entire Bash and Edit will be removed, and git command matching will not be performed.
pixcode -p "Analyze" --disallowedTools "Bash(git *) Edit"
```

### Name normalization

- The input is separated by commas or ordinary spaces within each argv token. Commas/spaces within parentheses are not separated, and empty items are removed.
- Support complete tool rule strings, such as `Bash(git *)`, `Read(~/.zshrc)`, `mcp__github__get_issue`.
- The tool name matches the tool name prefix of the rule string: the tool name of `Bash(git *)` is `Bash`; without brackets, the entire string is the tool name.
- `web_search` normalized to `WebSearch`, aligning with existing allowlist helper.
- The remaining tool names remain case-sensitive.
- `Bash(git *)` This type of rule with parameters will remove the entire `Bash` tool in this function, instead of only removing a certain Bash command sub-rule; this is because provider-visible `tools[]` can only appear or disappear according to the tool schema, and cannot only hide a certain command mode of Bash.

## Influence surface file

### Design documents that need to be created or modified

- Modify: `apps/pixcode-cli/docs/design/v2/tool/18-cli-tool-visibility-denylist.md`
- Optional Modify: `apps/pixcode-cli/docs/design/v2/tool/README.md`
- Optional Modify: `apps/pixcode-cli/docs/design/v2/tool/00-tool-change-chain.md`

### CLI entry

- Modify: `apps/pixcode-cli/packages/cli/src/run.ts`
- Modify: `apps/pixcode-cli/packages/cli/src/prompt-command.ts`
- Modify: `apps/pixcode-cli/packages/cli/src/tui-command.ts`
- Modify: `apps/pixcode-cli/packages/cli/src/tui-prompt-handler.ts`
- Modify: `apps/pixcode-cli/packages/i18n/src/locales/en-US.ts`
- Modify: `apps/pixcode-cli/packages/i18n/src/locales/zh-CN.ts`

### Runtime configuration and tool registration

- Modify: `apps/pixcode-cli/packages/core/src/runtime/types.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/helpers/tool-allowlist.ts`
- Create: `apps/pixcode-cli/packages/core/src/tool/tool-visibility.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/embedded-search-branch.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/mcp.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/index.ts`
- Modify: `apps/pixcode-cli/packages/core/src/mcp/index.ts`

### test

- Modify: `apps/pixcode-cli/packages/cli/tests/cli.unit.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/mcp-tool-bridge.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`

During implementation, priority is given to appending to existing test files and not to splitting out new test files for individual small assertions.

---

## Phase 0: Confirmation before implementation

**Goal:** Verify that the current working tree, test commands, and target files are still consistent with this article.

**Checklist**

- [ ] Run `git status --short --branch` to confirm that there are no ununderstood user changes.
- [ ] Run `rg "toolAllowlist|disallowedTools|allowedTools" apps/pixcode-cli/packages -n` to confirm that the relevant entries have not been significantly migrated again.
- [ ] Run `rg "parseGlobalArgs|runPrompt|createTuiSubmitPrompt" apps/pixcode-cli/packages/cli -n` to confirm the CLI entry location.
- [ ] Run `rg "RegisterBuiltInToolsOptions|RegisterMcpToolsOptions|resolveSubagentToolAllowlist" apps/pixcode-cli/packages/core -n` to confirm the tool registration and subagent derived location.
- [ ] If you find that the file location has changed, update the "Affected Files" of this article before continuing.

**acceptance**

- [ ] The entry files listed in this article are consistent with the current code.
- [ ] No code implementation changes occurred in Phase 0.

---

## Phase 1: CLI parsing and runtime config transparent transmission

**Target:** The CLI can accept `--disallowedTools` / `--disallowed-tools` and pass the normalized array of tool names into the runtime config.

**Files**

- Modify: `apps/pixcode-cli/packages/cli/src/run.ts`
- Modify: `apps/pixcode-cli/packages/cli/src/prompt-command.ts`
- Modify: `apps/pixcode-cli/packages/cli/src/tui-command.ts`
- Modify: `apps/pixcode-cli/packages/cli/src/tui-prompt-handler.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/types.ts`
- Modify: `apps/pixcode-cli/packages/cli/tests/cli.unit.test.ts`

**Interfaces**

- Produces:
  - `AgentRuntimeConfig.toolDisallowlist?: readonly string[]`
  - CLI normalized denylist: `readonly string[] | undefined`
- Consumes later:
  - Phase 2 registry filters consume `toolDisallowlist`
  - Phase 4 subagent inheritance consumes `toolDisallowlist`

**Checklist**

- [ ] Added `toolDisallowlist?: readonly string[]` in `AgentRuntimeConfig`.
- [ ] Add `short: "p"` to the `prompt` option of `parseGlobalArgs` to make the headless prompt entry in the documentation example executable.
- [ ] Add `extractDisallowedToolsArgs` preprocessing before `parseGlobalArgs`:
  - [ ] Support `--disallowedTools`
  - [ ] Support `--disallowed-tools`
  - [ ] Support `--disallowedTools=value`
  - [ ] supports repeated occurrence of the same flag
  - [ ] Consume subsequent argv tokens until the next option token is encountered
- [ ] Don't pass `--disallowedTools` directly to `node:util.parseArgs`; the current Node `parseArgs` cannot express the desired `<tools...>` variadic behavior.
- [ ] Added CLI layer normalization helper, the behavior is:
  - [ ] accepts `readonly string[]` collected by preprocessing
  - [ ] Split by commas or normal spaces outside brackets; commas/spaces within brackets remain in the current rule
  - [ ] remove empty items
  - [ ] `web_search` converted to `WebSearch`
  - [ ] Remove duplicates and keep the order of first appearance
  - [ ] Empty array returns `undefined`
- [ ] `runPrompt` signature added `toolDisallowlist?: readonly string[]`.
- [ ] Added `toolDisallowlist` to `runtimeConfig` of headless `createPixCodeApp`.
- [ ] `runTuiCommand` signature added `toolDisallowlist?: readonly string[]`.
- [ ] `createTuiSubmitPrompt` signature added `toolDisallowlist?: readonly string[]`.
- [ ] Add `toolDisallowlist` to `runtimeConfig` of TUI `createPixCodeApp`.
- [ ] Do not write `toolDisallowlist` to `resolveAppConfigOptions` or any persistent config override.

**Test Checklist**

- [ ] CLI single test coverage `--disallowedTools Bash,Edit`.
- [ ] CLI single test coverage `--disallowed-tools Bash,Edit`.
- [ ] CLI single test coverage repeated parameter passing `--disallowedTools Bash --disallowedTools Edit`.
- [ ] CLI single test overrides the variadic option-boundary behavior of `--disallowedTools Bash Edit --prompt "hello"`.
- [ ] CLI single test coverage `-p "hello" --disallowedTools Bash`.
- [ ] CLI single test coverage `--disallowedTools "Bash(git *) Edit"`.
- [ ] CLI single test coverage `--disallowedTools web_search` is passed into the runtime and then `WebSearch`.
- [ ] CLI single test coverage of null values ​​will not generate an empty array.
- [ ] CLI single test maintains unknown option strict reject behavior.
- [ ] TUI prompt handler single test override runtimeConfig with `toolDisallowlist`.

**Suggested test commands**

```bash
pnpm --filter @pixcode/cli exec node --disable-warning=DEP0205 --import tsx --test tests/cli.unit.test.ts
```

If the filter name does not match, run first:

```bash
pnpm -r list --depth -1 | rg "@pixcode/cli|pixcode-cli"
```

**acceptance**

- [ ] `pixcode --disallowedTools Bash,Edit -p "..."` no longer fails with unknown option.
- [ ] `pixcode -p "..." --disallowedTools Bash` works.
- [ ] Both headless and TUI can pass denylist into `AgentRuntimeConfig`.
- [ ] There is no requirement that the denied tool is actually removed; this is Phase 2 acceptance.

---

## Phase 2: built-in and MCP registration layer removal tool

**Target:** quilt `toolDisallowlist` hit built-in/MCP tool Do not enter runtime registry.

**Files**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/helpers/tool-allowlist.ts`
- Create: `apps/pixcode-cli/packages/core/src/tool/tool-visibility.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/agent-runtime.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/index.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/mcp.ts`
- Modify: `apps/pixcode-cli/packages/core/src/mcp/index.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/mcp-tool-bridge.test.ts`

**Interfaces**

- Produces:
  - `normalizeToolNameAlias(toolName: string): string`
  - `getToolRuleName(rule: string): string`
  - `createToolRuleNameSet(rules?: readonly string[]): ReadonlySet<string> | undefined`
  - `isToolNameDisallowed(toolName: string, disallowedTools?: readonly string[]): boolean`
  - `filterDisallowedToolNames(toolNames: readonly string[], disallowedTools?: readonly string[]): readonly string[]`
  - `RegisterBuiltInToolsOptions.disallowedTools?: readonly string[]`
  - `RegisterMcpToolsOptions.disallowedTools?: readonly string[]`
- Consumes:
  - `AgentRuntimeConfig.toolAllowlist`
  - `AgentRuntimeConfig.toolDisallowlist`

**Checklist**

- [ ] Added `tool/tool-visibility.ts` to converge tool rule name extraction, alias normalization and denylist filtering into one helper.
- [ ] Migrate `web_search -> WebSearch` normalization to shared helper, keeping existing `resolveBuiltInToolAllowlist` behavior compatible.
- [ ] `registerBuiltInTools` options added `disallowedTools`.
- [ ] built-in The registration loop judgment sequence is:
  - [ ] Skip if `allowedTools` exists and the current tool is not in it
  - [ ] Skip if current tool is in `disallowedTools`
  - [ ] otherwise register
- [ ] Pass `this.config.toolDisallowlist` to `registerBuiltInTools` when constructing `AgentRuntime`.
- [ ] `RegisterMcpToolsOptions` added `disallowedTools`.
- [ ] MCP registration loop performs deny filtering by exact tool name.
- [ ] `runtime/methods/mcp.ts` Pass `this.config.toolDisallowlist` to MCP registration.
- [ ] No additional logic filtering is done at the provider adapter layer; the main responsibility for filtering is placed at the registry layer.
- [ ] Optional addition of defensive filter: `filterRuntimeVisibleTools` can filter denied tools again, but it cannot be used as the only line of defense.

**Test Checklist**

- [ ] core single test coverage `toolDisallowlist: ["Bash"]` after the registry does not have `Bash`.
- [ ] core single test coverage `toolDisallowlist: ["Bash(git *)"]` after the registry does not have `Bash`.
- [ ] core single test coverage provider-visible `tools[]` does not have `Bash`.
- [ ] When core single test covers `toolAllowlist: ["Read", "Bash"]` and `toolDisallowlist: ["Bash"]`, only `Read` is left.
- [ ] core single test coverage `toolDisallowlist: ["web_search"]` after provider-visible does not include `WebSearch`.
- [ ] MCP single test coverage does not register after the exact MCP tool name is denied.
- [ ] MCP single test coverage `mcp__server__tool(*)` removes the MCP tool with the same name according to the tool name prefix.
- [ ] MCP single test coverage deny does not affect other server tools of the same type.

**Suggested test commands**

```bash
pnpm --filter @pixcode/core exec vitest run tests/main-tool-pool.test.ts tests/mcp-tool-bridge.test.ts
```

**acceptance**

- [ ] denied built-in tool does not appear in the registry.
- [ ] denied built-in tool does not appear in provider-visible `tools[]`.
- [ ] denied MCP tool does not appear in the registry.
- [ ] deny wins rules are tested and proven.

---

## Phase 3: embedded search branch semantic alignment

**Goal:** When `Bash` is denied, embedded search branch will no longer misjudge that Bash is available.

**Files**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/embedded-search-branch.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts`

**Interfaces**

- Consumes:
  - `AgentRuntimeConfig.toolAllowlist`
  - `AgentRuntimeConfig.toolDisallowlist`
  - Phase 2 visibility helper
- Produces:
  - `resolveRuntimeEmbeddedSearchEnabled` correctly considers denylist

**Checklist**

- [ ] Update `bashAvailable` judgment of `resolveRuntimeEmbeddedSearchEnabled`.
- [ ] The judgment semantics are:
  - [ ] allowlist does not exist or contains `Bash`
  - [ ] and denylist does not contain `Bash`
- [ ] Keep existing `toolset === "explore"` behavior.
- [ ] `refreshBranchAwareBuiltInTools` continues to pass in allowlist and denylist when registering the direct search fallback tool.
- [ ] Clear record: If the user only denies `Bash`, whether the direct fallback will make `Glob/Grep` appear after embedded search is closed, the current product semantics must be fixed by testing.

**Recommended product semantics**

The first version suggested the following semantics:

- `--disallowedTools Bash` means Bash is not available.
- Because embedded search relies on Bash, embedded search is no longer enabled.
- If the direct fallback branch registers `Glob/Grep`, they are still available unless the user also passes `--disallowedTools Glob,Grep`.
- If the product expects "deny Bash to also disable all search fallbacks", `Glob/Grep` needs to be written into the spec as a derived deny and then implemented.

**Test Checklist**

- [ ] `resolveRuntimeEmbeddedSearchEnabled` is false when overriding `toolDisallowlist: ["Bash"]`.
- [ ] deny wins when overriding `toolAllowlist: ["Bash"]` and `toolDisallowlist: ["Bash"]`.
- [ ] Override the provider-visible result of `Glob/Grep` under direct fallback, and fix the semantic test as recommended in this article.

**Suggested test commands**

```bash
pnpm --filter @pixcode/core exec vitest run tests/main-tool-pool.test.ts
```

**acceptance**

- [ ] When `Bash` is denied, the runtime will not consider Bash-backed embedded search available.
- [ ] search branch behavior is fixed by testing and does not rely on manual guessing.

---

## Phase 4: subagent inherits parent denylist

**Goal:** The parent CLI denylist still takes effect on the subagent child runtime, avoiding explicit tools bypass of the profile.

**Files**

- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`

**Interfaces**

- Consumes:
  - `this.config.toolDisallowlist`
  - `request.allowedTools`
  - `request.disallowedTools`
  - subagent profile `disallowedTools`
- Produces:
  - `toolDisallowlist` in child runtime config
  - child runtime `toolAllowlist` has been subtracted from parent denylist and profile/request denylist

**Checklist**

- [ ] Pass in `toolDisallowlist: this.config.toolDisallowlist` when creating the child runtime config.
- [ ] `resolveSubagentToolAllowlist` merge deny source:
  - [ ] parent `this.config.toolDisallowlist`
  - [ ] `disallowedTools` in request/profile layer
- [ ] `allowedTools: ["*"]` When expanded, the parent-visible tools obtained from `this.getTools()` are deducted and merged into the denylist.
- [ ] When explicit `allowedTools: ["Bash"]` is used, if the parent denylist contains `Bash`, the result cannot contain `Bash`.
- [ ] Keep the existing subagent dispatch tool self-filtering logic, such as not exposing Task/Agent dispatch tool errors to children.
- [ ] Keep Skill special case: added only if the skill exists and the `Skill` is not hit by any denylist.
- [ ] subagent MCP required-server checks the use of effective allowed tools that have deducted the parent/profile denylist to avoid the MCP tool that is parent denied still triggering missing server errors.

**Test Checklist**

- [ ] Override parent `toolDisallowlist: ["Bash"]`, subagent `allowedTools: ["*"]` when child does not contain `Bash`.
- [ ] Override parent `toolDisallowlist: ["Bash"]`, child only contains `Read` when subagent explicitly `allowedTools: ["Bash", "Read"]`.
- [ ] Override profile/request `disallowedTools` and merge with parent denylist to take effect.
- [ ] Overriding `Skill` when denied by parent will not be automatically added back due to the existence of skills.
- [ ] When overriding parent deny and removing the MCP tool in the profile, it is no longer required that the MCP server is connected.

**Suggested test commands**

```bash
pnpm --filter @pixcode/core exec vitest run tests/subagent-explore.test.ts
```

**acceptance**

- [ ] top-level `--disallowedTools Bash` takes effect on both main agent and child agent.
- [ ] Child agent profile cannot add tools that parent has denied back.

---

## Phase 5: CLI help, documentation and user instructions

**Goal:** Users can understand the precise semantics of this flag from help and documentation, and avoid confusion with permission denylist.

**Files**

- Modify: `apps/pixcode-cli/packages/i18n/src/locales/en-US.ts`
- Modify: `apps/pixcode-cli/packages/i18n/src/locales/zh-CN.ts`
- Modify: `apps/pixcode-cli/docs/design/v2/tool/18-cli-tool-visibility-denylist.md`
- Optional Modify: `apps/pixcode-cli/docs/design/v2/tool/README.md`

**Checklist**

- [ ] Chinese and English help list `--disallowed-tools, --disallowedTools <tools...>` with one entry each.
- [ ] Chinese and English help uses tool name examples such as `"Bash Edit"` to support comma or space separation.
- [ ] Chinese and English help/spec make it clear that this is to remove the entire tool from the tool set available in this prompt/TUI, not a permission rule matching the command content.
- [ ] Documentation examples include comma-separated and repeated flags.
- [ ] The documentation clearly states that the `Bash(...)` rule will remove the entire `Bash` tool and will not perform Bash subcommand-level provider-visible tailoring.
- [ ] The documentation makes it clear that this is runtime scoped and not persistent.
- [ ] If README has tool spec index, add `18-cli-tool-visibility-denylist.md` link.

**Test Checklist**

- [ ] CLI help Snapshot or text single test override new flag.
- [ ] Manually run `pixcode --help` to confirm that the text in the Chinese/English environment does not have line breaks.

**Suggested test commands**

```bash
pnpm --filter @pixcode/cli exec node --disable-warning=DEP0205 --import tsx --test tests/cli.unit.test.ts
```

**acceptance**

- [ ] Users can see from help that this flag is a tool visibility control.
- [ ] This feature is not described as a permission rule in the documentation.

---

## Phase 6: End-to-end verification and regression

**Goal:** Prove that the final provider request does not contain denied tools, and the runtime cannot execute denied tools.

**Checklist**

- [ ] Run CLI single test.
- [ ] Run core tool pool single test.
- [ ] Run WebSearch single test.
- [ ] Run MCP registration related unit tests.
- [ ] Run subagent related single test.
- [ ] Run `pnpm typecheck`.
- [ ] Run `pnpm lint`.
- [ ] Use debug/model-io or a test double to confirm that the provider request `tools[]` does not contain `Bash` after `--disallowedTools Bash`.
- [ ] Use debug/model-io or a test double to confirm that the provider request does not contain `WebSearch` after `--disallowedTools web_search`.
- [ ] Use subagent to test to confirm that the child runtime does not contain parent denied tool.

**Suggested Verification Command**

```bash
pnpm --filter @pixcode/cli exec node --disable-warning=DEP0205 --import tsx --test tests/cli.unit.test.ts
pnpm --filter @pixcode/core exec vitest run tests/main-tool-pool.test.ts tests/mcp-tool-bridge.test.ts tests/subagent-explore.test.ts
pnpm typecheck
pnpm lint
```

If the package filter name does not match the current workspace, first confirm with the following command:

```bash
pnpm -r list --depth -1 | rg "pixcode-cli|core"
```

**acceptance**

- [ ] All single tests passed.
- [ ] `pnpm typecheck` passes.
- [ ] `pnpm lint` passes.
- There are no denied tools in [ ] provider-visible request.
- [ ] There are no denied tools in the runtime registry.

---

## Phase 7: Code review focus

**Checklist**

- [ ] `permission.disallowedTools` is not considered as the source of this functionality.
- [ ] `toolDisallowlist` is not written to the persistence config.
- [ ] deny wins overrides built-in, MCP, subagent.
- [ ] `web_search` alias compatible with existing `toolAllowlist`.
- [ ] Bash availability judgment for embedded search includes denylist.
- [ ] Explicit tools for child agents cannot bypass the parent denylist.
- [ ] provider adapter does not assume primary filtering responsibilities.
- [ ] CLI strict parser still rejects unknown parameters.
- [ ] docs/help No wildcard or permission matcher promised.
- [ ] No desktop/app-server/mobile remote protocol changes introduced.

---

## Submit suggestions in stages

If commits need to be split during implementation, it is recommended to follow the following order:

```bash
git commit -m "docs: specify cli tool visibility denylist"
git commit -m "feat(cli): parse disallowed tools flag"
git commit -m "feat(runtime): filter disallowed tools from registries"
git commit -m "feat(runtime): inherit tool denylist in subagents"
git commit -m "test(cli): cover disallowed tools flag"
```

The final diff shall prevail before actual submission; do not make meaningless commits just to match the above split.

## Rollback Plan

- If there is a compatibility issue with the CLI parser, first roll back the flag exposure in Phase 1 and retain the pending status in the document.
- If registry filtering causes embedded search or MCP regression, priority is given to rolling back the runtime usage points of Phase 2/3, and retaining helpers and test failure samples for continued positioning.
- If subagent inheritance leads to disputes over existing profile behavior, keep the parent registry deny and do not allow the main agent to expose the denied tool; the subagent inheritance semantics will be returned to this article for re-review before being dropped.

## Open Questions

- Is support for wildcard required, such as `mcp__github__*`? Currently, only rule strings such as `Bash(git *)` are defined; if you want to extend wildcard to the tool name itself, you need to define matcher priority, escape rules and permission matcher differences.
- Should `--disallowedTools Bash` also disable the `Glob/Grep` direct search fallback? This article is disjointed by default, and users can explicitly deny `Glob,Grep`.
- Do I need to expose the configuration with the same name for desktop/app-server/mobile remote? Not for the first version of this article.

## Done Definition

- [ ] `pixcode --disallowedTools Bash,Edit -p "..."` can be run.
- [ ] `pixcode -p "..." --disallowedTools Bash` works.
- [ ] `pixcode --disallowed-tools Bash,Edit -p "..."` can be run.
- [ ] denied built-in tool is not in the registry.
- [ ] denied MCP tool is not in the registry.
- [ ] denied tool is not in provider-visible `tools[]`.
- [ ] subagent child runtime cannot reacquire parent denied tool.
- [ ] The semantics of `permission.disallowedTools` have not been changed.
- [ ] Chinese/English help updated.
- [ ] This article has been updated for final semantics.
- [ ] Target single test, `pnpm typecheck`, `pnpm lint` all passed.
