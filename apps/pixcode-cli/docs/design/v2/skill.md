# Skill Integration Plan

## Document positioning

This article is an implementation-level plan for PixCode v2 access skill. It follows current v2 architectural principles:

- Spec goes first, then contracts and implementation.
- core does not directly read files, scan directories, access the network or read environment variables.
- Skills, like MCP, plugins, and subagents, must enter the agent runtime through capability, schema, permissions, and trace boundaries.
- Skill first serves NL -> Code's expertise is loaded on demand and is not responsible for remote markets, plug-in installation and sub-agent orchestration in the first version.

## Design points

Model entry and context:

- The skill entrance is the `Skill` tool. When starting, only the list of available skills is given to the model, and the complete text is not inserted into the system prompt; the model must first call the tool to obtain the complete instructions.
- The skill list has budget control, and individual descriptions are hard truncated; when the budget is exceeded, the description is truncated, downgraded, or a warning is issued.
- The input of `Skill` tool is skill name and optional args; it outputs the complete content and base directory to help the model read references/scripts on demand.
- The loaded skill will be recorded, making it easier to restore the skill content after compaction.

Capability domains and permissions:

- As an independent capability domain, skill has clear models such as `SkillMetadata`, `SkillLoadOutcome`, `SkillRoot`, `SkillPolicy`, and `SkillDependencies`.
- root have scope:repo,user,system,admin;Configuration rules can be pressed name or path enable/disable.
- The discovery path covers own directories and compatible directories, and project-local discovery scans up from the current directory to the worktree root.
- Skill frontmatter can carry runtime impact items such as `allowed-tools`, `model`, `effort`, `disable-model-invocation`, `when_to_use`, etc.
- Permissions are not just based on "whether it is safe to read SKILL.md", but whether the skill will change the tool whitelist, model, hook, fork execution and other behaviors: simple skills with only security attributes are automatically allowed, and permission is used in other cases; rules can express allow/deny/ask according to the skill name pattern.
- The loader uses filesystem abstraction and does not expose local I/O to the core.

The first version doesn't do:

- Do not combine skill and slash command, only create `SKILL.md` command package.
- forked skill (`context: fork`) relies on mature subagent runtime, and only schema is reserved in the first version.
- Remote/URL skill discovery requires network, cache, signature/checksum auditing, and does not enter the first stage.
- Do not retain large text for a long time, give priority to metadata snapshot + read the text on demand.
- product gating, env dependency prompt, root alias rendering as Phase 2+; the first version only retains fields and diagnostics, and does not implement complete dependency completion.

## PixCode Design Choices

## Current implementation verification (2026-05-08)

This round of verification confirms that the main line of skill P0 has been implemented. The subsequent entries in this article will still serve as the contract benchmark, but the following capabilities should no longer be regarded as unrealized gaps:

- Contracts: `packages/contracts/src/skills/index.ts` has defined `SkillRoot`, `SkillScope`, `SkillMetadata`, `SkillDiagnostic`, `SkillContent`, `SkillLoadOutcome`, `SkillPort` and `SkillConfig`; `packages/contracts/src/tools/skill.ts` has provided `Skill` tool The runtime schema and provider JSON schema.
- Adapter loader: `packages/adapters/src/skills/index.ts` has discovered `.pixcode/skills`, `.agents/skills`, `.claude/skills` and the corresponding user roots from cwd up to the worktree root through the Node adapter. It supports config extra roots, flat YAML frontmatter, unknown field diagnostics, deduplication of the same name priority, on-demand text reading and 100KB truncated.
- Core runtime: `packages/core/src/context/sections/skills.ts` has rendered the skill metadata into the `meta_user` section without putting the text into the system prompt; `packages/core/src/tool/handlers/skill.ts` has loaded the text through `SkillPort` and declared read-only, session side effect, runtime input/output schema, and result. budget, timeout, cancellation and trace propagation.
- Bootstrap / CLI / PixCode app-server: `packages/bootstrap/src/index.ts` has injected `SkillPort` according to feature gate and `skills.*` config; `listPixCodeSkills()` reuses the same adapter; `pixcode skills` / `pixcode skills list` supports human, `--json` and `--verbose` diagnostics; TUI/command-center's bare `/skill` read-only enumerates skills, `/skill <name> [task]` will be rewritten to prompt that the `Skill` tool must be called first; PixCode app-server exposes `/skill <skill-name> [task]`, and bare `/skill` returns usage in PixCode app-server without starting the model turn.
- Tests: `packages/adapters/tests/skills.test.ts` overrides discovery, body loading and duplicate name priority; `packages/core/tests/skill-tool.test.ts` and `packages/core/tests/context-builder.test.ts` overrides metadata injection and `Skill` tool; `packages/cli/tests/cli.unit.test.ts` overrides CLI/TUI `/skill`; `packages/bootstrap/tests/pixcode-protocol.test.ts` Overrides PixCode app-server command exposure, disabling and prompt rewrite.

It has not been implemented yet and will continue to be the follow-up scope:

- TUI/debug projection's skill diagnostics page, and explicit `$skill-name` / `skill://...` mentions.
- According to the allow/deny/ask rules of the specific skill name or wildcard; the current permission statement of the `Skill` tool is still tool-level low-risk and is automatically allowed, and is not dynamically upgraded to ask based on the unsafe frontmatter, remote/plugin source or runtime modifier fields.
- Skill lifecycle events (`SkillRootsResolved` / `SkillLoaded`, etc.), loaded-skill session snapshot, complete skill body recovery after compact, and structured observation surface of diagnostics.
- bundled/system/plugin/admin/remote roots, dependency/env prompt, `context: fork`, `model` / `effort` runtime modifier, `allowed-tools` scoped suggestion and other P1/P2 capabilities.

### Core Principles

PixCode skill uses "two-layer loading":

1. **metadata discovery**: Process-level real-time skill directory scans skill roots, and only light information such as name, description, source, scope, path, policy, etc. is entered into the context. The file monitors and updates the memory snapshot. A read-only snapshot is prepared for each normal input, and only new or changed lines are appended to the listing; see the root directory `docs/skills-live-catalog.md` for the rules.
2. **content load**: After the model explicitly calls the `Skill` tool, the name is parsed according to the session snapshot, and then the corresponding `SKILL.md` text is read and injected into the current session.

This can simultaneously satisfy token control, permission visibility, traceability, and cross-platform I/O closure.

### Layered borders

`contracts` adds skill contract:

- `SkillRoot`
- `SkillScope`
- `SkillMetadata`
- `SkillPolicy`
- `SkillLoadOutcome`
- `SkillDiagnostic`
- `SkillContent`
- `SkillPort`
- `SkillConfig`

`adapters` implements Node skill loader:

- Scan directories.
- Parse YAML frontmatter.
- Read text.
- Handle symlinks, permission errors, path normalization, case differences and max bytes.
- Return structured diagnostics.

`core` adds skill registry/manager:

- Save the skill metadata snapshot of the current session.
- For `skills_listing` collector to render the list of available skills (ContextBuilder no longer renders, see root directory `docs/skills-live-catalog.md`).
- Register for `Skill` tool contract.
- The `Skill` tool only loads the text through `SkillPort` and does not read the file directly.

`bootstrap` is responsible for assembling:

- Generate skill roots based on config.
- Inject `SkillPort` into runtime/tool ​​executor.
- Pass skill feature gate, permission configuration and context budget to core.

## File format

P0 only requires that each skill directory contain `SKILL.md`:

```text
my-skill/
  SKILL.md
  references/
  scripts/
  assets/
```

`SKILL.md` must have YAML frontmatter:

```markdown
---
name: my-skill
description: When this skill should be used
---

# My Skill

Workflow instructions.
```

P0 frontmatter：

- `name`: required. Suggested `^[a-z0-9]+(-[a-z0-9]+)*$`, length 1-64.
- `description`: required, length 1-1024.
- `when_to_use`: optional, appended to the description budget.
- `license`: optional, metadata only.
- `metadata`: optional, string map.

P1/P2 reserved fields:

- `allowed-tools`
- `model`
- `effort`
- `context: inline | fork`
- `disable-model-invocation`
- `policy.allow_implicit_invocation`
- `dependencies.tools`
- `interface`

P0 does not report errors for unknown fields, but writes diagnostics to avoid silent misuse of fields in the future.

## Discovery Roots

P0 default roots:

1. configured extra roots: `skills.roots[]`, priority is given in configuration order.
2. Project native: Start from cwd and go up to `<dir>/.pixcode/skills/*/SKILL.md` of worktree root.
3. project agent-compatible: starting from cwd and going up to `<dir>/.agents/skills/*/SKILL.md` of worktree root.
4. project Claude-compatible: starting from cwd and going up to `<dir>/.claude/skills/*/SKILL.md` of worktree root.
5. user native：`~/.pixcode/skills/*/SKILL.md`
6. user agent-compatible: `~/.agents/skills/*/SKILL.md`
7. user Claude-compatible: `~/.claude/skills/*/SKILL.md`

Project discovery uses nearest-first semantics: first check the native / agent-compatible / Claude-compatible roots of the current working directory, and then check the parent directory until the worktree root containing the `.git` marker is found; if the worktree root is not found, only the project roots passed in the working directory are used to avoid accidentally scanning the user directory or file system root.

Additional roots implemented:

- **bundled skill pack** (`bootstrap/src/app/bundled-skills.ts`): The skill pack built into the CLI
  `apps/pixcode-cli/packages/bundled-skills/skills/`, with `source: "bundled"`, `scope: "system"`
  Go into discovery and inject runtime, `pixcode skills list` and protocol skill catalog in parallel with plugin roots. it is not
  Plug-in: does not enter the market directory, does not have a start/stop switch, cannot be uninstalled, does not appear in the Settings and `$` reference panels
  (`skills/referenceCatalog` filter `bundled`). The development/desktop/PixCode Server release package is the same as the official plug-in.
  The candidate directory is read in place next to the entry (Server release package stage is in `runtime/packages/bundled-skills`); SEA
  Extract the content hash to `~/.pixcode/cli/bundled-skills/<hash>/` at once. Each in the package
  The files are all required assets. If one is missing, the entire package will be rejected and an alarm will be issued. The first member is `dynamic-workflows`
  (`docs/dynamic-workflow/authoring.md`).
- plugin-provided skill roots.

Plugin-provided skill roots are defined by
[`plugin-compat.md`](plugin-compat.md). They use the same `SKILL.md` file
format and enter discovery as `source: "plugin"` roots. Plugin loading does not
inline skill bodies; the existing `Skill` tool remains the only P0 path for
loading full plugin skill content into the model context.

P2 increases:

- remote URL discovery/cache.
- admin/managed policy roots.

Priority:

1. session override / configured extra roots
2. nearest project native
3. nearest project compatible
4. ancestor project native/compatible, from nearest to far according to directory
5. user native
6. user compatible
7. bundled/system
8. admin/managed

Skills with the same name will take the high-priority item by default, and duplicate items will be entered into diagnostics. If plugin namespace is introduced later, `plugin:skill-name` will be supported.

## Context injection

Current implementation: The list enters the session as a `skills_listing` attachment (not in the system prompt), and is first listed as a complete list. After that, only new lines or lines with changed content are appended, and deletions are not notified. For format, fingerprint and persistence, see the root directory `docs/skills-live-catalog.md`. Below is the original planning format.

ContextBuilder adds `Skills` section, located after user/project context. Tool description no longer acts as
The ContextBuilder section injects the system prompt and is provided with the `tools` array of the model request.

The content only contains metadata, not text. Initial format:

```text
## Skills

A skill is a set of local instructions stored in SKILL.md. Use the Skill tool to load full instructions only when relevant.

### Available Skills
- my-skill: When this skill should be used (file: /abs/path/to/SKILL.md)

### How To Use Skills
- If the task matches a skill description, call Skill with the skill name before doing the task.
- If the user types `/<skill-name>`, call Skill only when that exact skill appears in the available skills list. Do not guess missing skill names.
- After loading a skill, read only the referenced files you need.
- Resolve relative references from the skill base directory.
```

Budget strategy:

- P0: Default 1% context window or 8k chars fallback.
- The maximum size of a single description is 250 chars.
- When the full format exceeds the limit, retry with progressively shorter descriptions (160, 120, then 80 characters) before downgrading to names-only. Descriptions are routing metadata: the compact tier must preserve enough intent for the model to match a quiz, flashcard, lesson, or visualization request. Never jump directly from full descriptions to names-only while a compact tier fits. Record a diagnostic/log when a tier is used.
- P1: Introduce root alias (replace skill root absolute path with short alias) to reduce the cost of long absolute path.

## `Skill` Tool

The tool name adopts `Skill`, which is consistent with the existing `Read` / `Write` / `Edit` / `Bash` naming style.

enter:

```json
{
  "name": "my-skill",
  "args": "optional user/model supplied arguments"
}
```

P0 output:

```text
<skill_content name="my-skill">
# Skill: my-skill

...SKILL.md body...

Base directory for this skill: /abs/path/to/my-skill
Relative paths in this skill are relative to this base directory.
</skill_content>
```

Exception: When the dynamic workflow mode is onDemand and the tool surface has not been activated, the result of loading `dynamic-workflows` is in `<skill_content>`
There was an additional fixed prompt before, asking the model to ask the user to send `/workflow`; the section obtained by the sub-runtime (Agent sub-agent, `/expert` sub-session) was changed to let it report the restrictions to the parent agent (see [Tool Change Chain](tool/00-tool-change-chain.md)
"Skill result workflow tool is not activated prompt").

Tool metadata:

- `readOnly: true`
- `destructive: false`
- `concurrentSafe: true`
- `sideEffectScope: "session"` because it changes the current session context.
- `riskLevel: "low"` for safe inline skills.
- `maxOutputBytes` defaults to 100k.
- `timeoutMs` defaults to 30s.

Permission policy:

- P0 only implements inline load.
- Safe skill automatically allowed: only contains P0 safe frontmatter field, and source is project/user/native/compatible.
- When `allowed-tools`, `model`, `effort`, `context: fork`, `hooks`, `dependencies`, remote/plugin source appear, ask will be used by default.
- Skills that are explicitly denied do not appear in available skills and cannot pass tool load.
- Permission rules should support `Skill(my-skill)` and wildcard, e.g. `Skill(internal-*)`.

P1 behavior:

- `allowed-tools` does not bypass permissions directly, only acts as a permission suggestion or scoped allow rule.
- `model` / `effort` takes effect through the runtime context modifier and records the event.
- `context: fork` will be implemented after the subagent runtime is stable.

## Manual Command

P0 increases slash command:

```text
/skill [<skill-name> [task...]]
```

Semantics:

- `/skill` without parameters is a read-only discovery that lists the skills discoverable in the current working directory; it does not create app/session, load models, submit prompts, or call the `Skill` tool.
- `<skill-name>` corresponds to the `name` of `SKILL.md` frontmatter.
- `[task...]` Optional. When it exists, it means "use this skill to perform this task"; when it does not exist, it means "load this skill first and respond to the current turn based on the skill command".
- Commands with `<skill-name>` do not read skill files directly and do not bypass `Skill` tool, permission, trace and session persistence.
- command-center only rewrites user input into explicit model instructions: first call the `Skill` tool to load `<skill-name>`, and then continue the original task.
- `--prompt "/skill"` and TUI input `/skill` both return skill lists; `--prompt "/skill <name> ..."` and TUI input `/skill <name> ...` are both rewritten to require explicit Skill tool calls.

P1 can add `$skill-name` explicit mention, but P0 uses slash command first to avoid confusion with ordinary natural language.

## CLI Discovery Commands

Read-only CLI commands are currently implemented:

```text
pixcode skills list
pixcode skills inspect <name>
```

Semantics:

- `skills list` only performs local skill discovery without creating a session, loading a model, submitting a prompt, or calling the `Skill` tool.
- The discovery logic must reuse the `SkillPort`/Node skill adapter contract injected by bootstrap; the CLI is only responsible for parsing subcommands, formatting output and exit codes, and does not directly traverse the skill directory.
- `pixcode skills` without subcommands is equivalent to `pixcode skills list`.
- Normal output displays skill name, scope/source, description and path, making it easier for users to copy `<skill-name>` to `/skill <name>` for use.
- `--json` outputs `{ skills, diagnostics, totalDiscovered, cwd }`, where `skills` retains name, description, whenToUse, scope, source, path, directory, rootPath.
- `--verbose` appends discovery diagnostics after normal output; by default, normal output does not print warnings to avoid being flushed by recoverable diagnostics during normal use.
- `skills inspect <name>` only performs local discovery and reads a single skill body. It does not create a session, load a model, submit a prompt, or call the `Skill` tool.
- `skills inspect <name>` must reuse the `SkillPort`/Node skill adapter contract injected by bootstrap; the CLI is only responsible for parsing subcommands, formatted output and exit codes, and does not directly read `SKILL.md`.
- `skills inspect <name>` Normal output displays name, scope/source, path, directory, description, whenToUse, safe-to-auto-load, size/truncation and the body after removing frontmatter.
- `skills inspect <name> --json` outputs `{ cwd, skill, diagnostics }`, where `skill` retains metadata, baseDirectory, content, bytesRead, sizeBytes and truncated.
- `skills inspect <name> --verbose` appends discovery diagnostics after normal output; by default, normal output does not print warnings.
- Unknown `skills` subcommand or wrong number of arguments Return non-0 and print `Usage: pixcode skills [list|inspect <name>]`.

Wrong behavior:

- When the discovery adapter throws an error, it bubbles to the CLI boundary, and the CLI outputs `Error: <message>`; `--verbose` can append the stack.
- `skills inspect <name>` returns non-0 when the skill cannot be found, and outputs a stable `Skill not found: <name>` error; if the skill function is configured to be disabled, returns non-0, and outputs `Skills are disabled.`.
- single skill of frontmatter/read Diagnostics do not cause the command to fail, press diagnostics return.
- Returns 0 when no skill is found, and outputs `No skills found.`; `skills` in JSON is an empty array.

## Config

`RuntimeConfig` adds candidate fields:

```text
features.skill
skills.enabled
skills.includeInstructions
skills.metadataBudget
skills.roots
skills.compatibility.claude
skills.compatibility.agents
skills.rules
```

Skill configuration does not declare environment variable entries. When you need to adjust skill switches, compatibility directories, or metadata budget, use config file, CLI/session override, or higher-level runtime configuration contracts.

When adding a new `PIXCODE_` environment variable, you must first complete the spec to clarify its purpose, priority, error behavior, and test coverage to avoid spreading temporary implementation details into long-term configuration surfaces.

Config merging still takes the priority of system/user/project/session/env/cli, and core does not read environment variables.

## Events and Observability

Add or reuse event semantics:

- `SkillRootsResolved`
- `SkillDiscovered`
- `SkillDiscoveryWarning`
- `SkillLoadRequested`
- `SkillLoaded`
- `SkillLoadFailed`

Each event must carry traceId/sessionId/turnId. By default, the log does not record the complete skill text, but only the name, scope, source, path hash, size, truncated, and durationMs.

Need to be exposed in context diagnostics:

- total skill count
- included skill count
- omitted skill count
- truncated description count
- duplicate names
- parse/read errors
- disabled skills

## Security and cross-platform constraints

- All path parsing uses the `path` / `url` / `fs` adapter, without handwritten separators.
- `SkillPort` only accepts adapter canonicalized absolute paths or stable skill ids.
- Disable the `Skill` tool from reading files outside the skill directory.
- references/scripts are not automatically executed. To run scripts, the model must explicitly access `Bash`/`ExecutionPort` and permissions.
- symlink requires canonical identity deduplication; path display can preserve user-readable paths.
- Handle case, backslash, path length and permission errors on Windows.
- When the large text exceeds `maxOutputBytes`, truncated summary and diagnostic are returned, and then entered into artifact/storage.

## Phased plan

### Phase 0: Spec and test skeleton

Status: completed. This document, contract boundaries, and CLI/core/adapter test skeleton already exist.

- Add this document.
- Design test sample fixtures for skill contracts.
- Clarify P0/P1/P2 field boundaries.

acceptance:

- The document covers design key points and trade-off conclusions.
- Subsequent implementation tasks can be split by contract.

### Phase 1：Contracts

Status: completed for P0. `packages/contracts/src/skills/index.ts` and `packages/contracts/src/tools/skill.ts` have provided shared types, runtime schema, provider JSON schema and diagnostics/error code; finer-grained policy / dependency fields remain for subsequent extensions.

- Add skill schema/type in `packages/contracts/src/skills`.
- Add minimum skills configuration to `RuntimeConfig`.
- Added skill diagnostics/error code.

acceptance:

- The `contracts` type can be referenced individually by core/adapters/bootstrap.
- schema covers invalid frontmatter, duplicate, disabled, too large.

### Phase 2: Adapter Loader

Status: completed for P0. Node loader already supports native/compatible project and user roots, extra roots, project discovery from cwd up to worktree root, frontmatter diagnostics, duplicate name priority, text truncation and pre-cancel check; symlink canonical deduplication, remote/cache and plugin roots have not yet been implemented.

- Implement Node loader in `packages/adapters/src/skills`.
- Support P0 roots and frontmatter.
- Support max bytes, canonical path, diagnostics.

acceptance:

- Adapter single test covers project/user/compat roots, duplicate names, no permissions, symlinks, and invalid YAML.
- Does not introduce core dependencies.

### Phase 3: Core Context and Registry

Status: completed for P0. The built-in registry has registered the `Skill` tool and allows the tool to be omitted when there is no `SkillPort`; session-level loaded-skill snapshot and compact recovery are still not implemented. ContextBuilder used to render available skills as a separate `meta_user` section; now the list is only rendered by the `skills_listing` collector, and ContextBuilder only determines the skill guide based on the directory at the start of the session.

- core adds `SkillRegistry` / `SkillManager`.
- `skills_listing` collector renders list of Skills.
- context diagnostics logging budget and truncation.

acceptance:

- Fake skill snapshot can be rendered to system prompt.
- All skill names will not be lost if the budget is exceeded.
- core still doesn't import Node I/O.

### Phase 4: `Skill` Tool

Status: completed for P0 inline load. Tool handler has read the body through `SkillPort` and returned `<skill_content>`, declared output schema, result budget, timeout, cancellation and trace propagation; dynamic approval by skill name/policy, unsafe frontmatter ask, runtime modifier and fork context have not been implemented yet.

- Register the `Skill` tool.
- tool loads text via `SkillPort`.
- tool result injects message history.
- permission service supports skill pattern.

acceptance:

- After the fake model calls `Skill`, the next round of model can see the skill body.
- Skill under deny rule does not appear in available skills, and direct call fails.
- unsafe frontmatter goes ask, safe inline skill automatically allows.

### Phase 5: CLI/TUI

Status: partially completed. `pixcode skills` / `pixcode skills list`, `pixcode skills inspect <name>`, `--json`, `--verbose` diagnostics, TUI/command-center bare `/skill` list, `/skill <name> [task]` prompt rewrite, PixCode app-server `/skill <name> [task]` implemented. TUI/debug diagnostics projection is not yet implemented.

- `pixcode skills list`: implemented, read-only discovery, does not start model/session.
- `pixcode skills inspect <name>`: Implemented, read-only discovery plus text reading, does not start model/session, CLI does not directly read `SKILL.md`.
- TUI/debug projection shows skill discovery diagnostics.

acceptance:

- CLI output supports `--json`.
- Error contains traceId or diagnostic code.

### Phase 6：Advanced

- root alias rendering.
- explicit mention: `$skill-name` and `skill://.../SKILL.md`.
- bundled/system skills.
- plugin skill roots.
- skill dependency/env prompt.
- forked skill.
- remote URL discovery/cache.

## Recommended submission split

1. `docs: add skill integration plan`
2. `refactor(contracts): add skill contracts`
3. `feat(adapters): add node skill loader`
4. `feat(core): render available skills in context`
5. `feat(tool): add Skill tool`
6. `feat(permission): support skill permission rules`
7. `feat(cli): add skills commands`
8. `test: add skill boundary coverage`

## Not doing it yet

- Do not implement remote skill download on P0.
- Don't execute skill scripts at P0.
- Do not automatically modify tool allowlist in P0.
- Don't implement forked skill in P0.
- No longer combine skill and slash command at P0.
