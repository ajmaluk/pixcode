# User Subagent Settings Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers: subagent-driven-development (recommended) or superpowers: executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a new user-level subagent management interface to the Settings panel to support viewing, creating, editing, deleting, enabling and disableing of global user agents and to ensure GUI Markdown written by current pixcode-cli Runtime real load and consumption.

**Architecture:** Start with the user-level file path for subagent, process field, enabled status UI/service The temporary realization has shrunk to the border of real consumption in Runtime, re-entering Settings UI. P0 Management only global/user agents; workspace/project agents, plugin agents, structured MCP object editor and provider-visible Angent list carrier adjustments are not included in this plan.

**Tech Stack:** TypeScript, React, Zustand,@pixcode/services,@pixcode/shared, pixcode-cli bootstrap/core, Vitast, Tailwind Semantic tokens, and the existing Settings page component.

## Global Constraints

- P0 only supports user-level/global management; Creates/editing at the working area level is not supported.
- Default run-time root directory for user-level angent Markdown is `~/.pixcode/agents`No, it's not. `~/.pixcode/cli/agents`.
- GUI It's... enabled/disabled Status must be... pixcode-cli (a) Runtime consumption at startup; Could not affect only the Settings list or the section panel.
- built-in agents `general-purpose` and `Explore` In P0 read-only displays, editing/deleting is not supported.
- workspace/project gents must runtime physical path if you need to continue for memention `<workspace>/.pixcode/agents` (a) Reading; Settings P0 does not provide editing access.
- No, I won't. `packages/services` Direct Dependence `@pixcode/core` Or runtime materialized.
- Involving `packages/ui` The root directory must be followed. `DESIGN.md`: using sesmantic color tokens, existing Button/Input/Switch/Select/Dialog Primitives, tight settlings, support PixCode Light/Dark And responsive.
- UI file has to go. `packages/ui/src/i18n/locales/zh-CN.ts` and `packages/ui/src/i18n/locales/en-US.ts` Synchronization.
- (a) Not automatically submitted; This plan will only be submitted with the express permission of the user.

---

## Current factual baseline

- CLI Runtime loading process entry: `apps/pixcode-cli/packages/bootstrap/src/subagents.ts`.
- CLI Runtime is reading:
  - user root: `join(storageRoot, "agents")`
  - project root: `join(workingDirectory, ".pixcode", "agents")`
- `storageRoot` Default from `DefaultRuntimeConfig.storage.dir = "~/.pixcode"`.
- App service current `packages/services/src/subagents/subagentsService.ts` Use it again. `PIXCODE_AGENT_RUNTIME.nativeConfigDir` Insulation `~/.pixcode/cli/agents` and `<workspace>/.pixcode/cli/agents` This is not consistent with runtime loader.
- App service Current only parsing/writing `name`,`description`,`color`,`model`,`tools`, body; Runtime profile still supports `disallowedTools`,`skills`,`permissionMode`,`maxTurns`,`background`,`mcpServers`.
- `agents-state.json` Currently only service reads and writes, runtime doesn't consume.

## File Structure

### Data and service boundary

- Modify: `packages/shared/src/subagents-types.ts`
  - Extension Settings P0 required `AgentSummary` / `SubAgentConfig` field.
  - Keep old fields compatible, but keep `tools` , and the phrase is replaced by the phrase "string aray".
- Create: `packages/services/src/subagents/subagentMarkdown.ts`
  - Service side Markdown parse/serialize helper.
  - Not dependent `@pixcode/core`.
- Create: `packages/services/src/subagents/subagentStorage.ts`
  - Unified Parsing user/global agent root, project agent root, state file path.
  - Read `~/.pixcode/cli/config.json` Medium `storage.dir`♪ Fallback to `~/.pixcode`.
- Modify: `packages/services/src/subagents/subagents.ts`
  - Expand service interface, support settings user-only list, create/update/delete Ourser scope.
- Modify: `packages/services/src/subagents/subagentsService.ts`
  - Use new story helper, read runtime-aligned roots.
  - List Support built-in readonly + user editable + optional workspace readonly.
  - create/update/delete Write Only user/global root.
  - Enabled state to write runtime to read state file.

### Runtime consumption

- Modify: `apps/pixcode-cli/packages/bootstrap/src/subagents.ts`
  - Reads the same disable state.
  - Load user/project Markdown filters after user files.
  - Keep project files continued to load, but P0 UI does not manage them.
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts`
  - Import state file path or disabled set if necessary `loadPixCodeAgentProfiles`.
- Modify: `apps/pixcode-cli/packages/core/src/subagent/profile.ts`
  - If you need to expose the biltin summary helper, keep the core inside and not allow service to rely on the core.

### Settings UI

- Create: `packages/ui/src/settings/SubagentsSection.tsx`
  - Settings Division main entrance, list, search, refresh, open the directory, create a new entrance.
- Create: `packages/ui/src/settings/SubagentForm.tsx`
  - Creates/ edits form view of user anent.
- Create: `packages/ui/src/settings/SubagentCard.tsx`
  - List row/card: Color point, name, description, model/tools/background/permission badges, enabled switch, edit/delete actions.
- Modify: `packages/ui/src/settings/settingsPageConfig.ts`
  - Add `subagents` sidebar section.
- Modify: `packages/ui/src/lib/settingsNavigation.ts`
  - Increase `SettingsSectionId = "subagents"`.
- Modify: `packages/ui/src/SettingsPage.tsx`
  - Render `<SubagentsSection />`.
- Modify: `packages/ui/src/store/subagentsStore.ts`
  - If the existing stock is sufficient, expand it; Otherwise, keep it. hook-local State, avoid putting form draft into global store.
- Modify: `packages/ui/src/hooks/useSubagents.ts`
  - Supports the settings scenes into list mode.
- Modify: `packages/ui/src/i18n/locales/zh-CN.ts`
- Modify: `packages/ui/src/i18n/locales/en-US.ts`
- Modify: `packages/shared/src/test-ids.ts`
  - Add Settings subagents page and key interactive id.

### Tests

- Create or modify: `packages/services/test/subagentsService.test.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/tests/subagents.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-profile.test.ts`
- Create: `packages/ui/test/subagentsSettingsSection.test.tsx`
- Modify: `packages/ui/test/settingsPageConfig.test.ts`
- Modify: `packages/ui/test/settingsNavigation.test.ts`
- Modify: `packages/ui/test/subagentsMentionProvider.test.ts`

---

## Interfaces

### Shared types

```ts
export type AgentScope = "built-in" | "workspace" | "user";

export type AgentSource = "built-in" | "user" | "plugin";

export type AgentProfileModel = "inherit" | "main" | "lite";

export type AgentPermissionMode =
  | "acceptEdits"
  | "auto"
  | "bypassPermissions"
  | "default"
  | "dontAsk"
  | "plan";

export type AgentColor =
  | "red"
  | "blue"
  | "green"
  | "yellow"
  | "purple"
  | "orange"
  | "pink"
  | "cyan";

export interface AgentSummary {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  color?: AgentColor;
  model?: AgentProfileModel;
  tools?: string[];
  disallowedTools?: string[];
  skills?: string[];
  permissionMode?: AgentPermissionMode;
  maxTurns?: number;
  background?: boolean;
  mcpServers?: unknown[];
  path: string;
  scope: AgentScope;
  source: AgentSource;
  enabled: boolean;
  readOnly: boolean;
  projectPath?: string;
}

export interface SubAgentConfig {
  name: string;
  description: string;
  systemPrompt: string;
  color?: AgentColor;
  model?: AgentProfileModel;
  tools?: string[];
  disallowedTools?: string[];
  skills?: string[];
  permissionMode?: AgentPermissionMode;
  maxTurns?: number;
  background?: boolean;
  mcpServers?: unknown[];
}

export type SubagentsListMode = "allRuntimeScopes" | "settingsUserOnly";
```

### Service list params

```ts
interface SubagentsListParams {
  workspacePath: string;
  workspaceIdentity?: string;
  provider?: PixCodeProvider;
  mode?: SubagentsListMode;
}
```

Semantics:

- `allRuntimeScopes`: mention provider and future runtime-aware surfaces use this. Includes built-in, user, and workspace readonly profiles.
- `settingsUserOnly`: Settings P0 uses this. Includes built-in readonly and user editable profiles only. Workspace profiles are intentionally hidden.

### Stable state id

```ts
function createAgentStateId(input: {
  source: AgentSource;
  scope: AgentScope;
  name: string;
}): string {
  return `${input.source}:${input.scope}:${input.name.trim().toLowerCase()}`;
}
```

P0 runtime consumes disabled user state ids. Built-in ids are stable for future use but not toggled in P0 UI.

---

### Task 1: Expand shared subagent type

**Files:**

- Modify: `packages/shared/src/subagents-types.ts`

**Interfaces:**

- Produces: `AgentProfileModel`,`AgentPermissionMode`,`AgentColor`,`SubagentsListMode`\* The present document was not edited before being sent to the United Nations translation services. `AgentSummary` and `SubAgentConfig`.
- Consumes: Existing service/store/hook It's... `AgentSummary`,`SubAgentConfig`.

- [ ] **Step 1: Modify Shared Type**

Will `packages/shared/src/subagents-types.ts` Adjusts to support the complete P0 profile field. Reservations `AgentScope` Medium `workspace`, because the display of runtime project projects may still be required; Settings P0 Only `settingsUserOnly`.

Core shape:

```ts
export type AgentScope = "built-in" | "workspace" | "user";
export type AgentSource = "built-in" | "user" | "plugin";
export type AgentProfileModel = "inherit" | "main" | "lite";
export type AgentPermissionMode =
  | "acceptEdits"
  | "auto"
  | "bypassPermissions"
  | "default"
  | "dontAsk"
  | "plan";
export type AgentColor =
  | "red"
  | "blue"
  | "green"
  | "yellow"
  | "purple"
  | "orange"
  | "pink"
  | "cyan";
export type SubagentsListMode = "allRuntimeScopes" | "settingsUserOnly";
```

- [ ] **Step 2: Fix TypeScript Callpoint**

Update the minimum set of compiled errors:

- `packages/ui/src/mentions/providers/subagentsMentionProvider.ts`
- `packages/ui/src/store/subagentsStore.ts`
- `packages/services/src/subagents/subagentsService.ts`

For the old one. `tools?: string` Read, replace with:

```ts
const toolSummary = agent.tools?.length ? agent.tools.join(", ") : "";
```

- [ ] **Step 3: Runtype check**

Run:

```bash
pnpm --filter @pixcode/shared lint
pnpm --filter @pixcode/ui test -- --run test/subagentsMentionProvider.test.ts
```

Expected:

- `@pixcode/shared lint` PASS.
- After updating the fixture field, if the fixture compiled error PASS.

---

### Task 2: Add service side Markdown profile helper

**Files:**

- Create: `packages/services/src/subagents/subagentMarkdown.ts`
- Test: `packages/services/test/subagentsService.test.ts`

**Interfaces:**

- Consumes: `SubAgentConfig` from `@pixcode/shared`.
- Produces:
  - `parseSubagentMarkdown(content: string, path: string, scope: AgentScope): AgentSummary | SubagentMarkdownDiagnostic`
  - `serializeSubagentMarkdown(config: SubAgentConfig): string`

- [ ] **Step 1: Writing parser/serializer test**

Yes. `packages/services/test/subagentsService.test.ts` Increase helper-level tests, overwrite array fields and body authentication:

```ts
it("serializes user subagent markdown with runtime profile fields", () => {
  const markdown = serializeSubagentMarkdown({
    name: "code-reviewer",
    description: "Review code before submission",
    systemPrompt: "You are a strict code reviewer.",
    color: "cyan",
    model: "lite",
    tools: ["Read", "Grep", "Bash(git diff *)"],
    disallowedTools: ["Write"],
    skills: ["code-review"],
    permissionMode: "acceptEdits",
    maxTurns: 7,
    background: true,
  });

  expect(markdown).toContain('name: "code-reviewer"');
  expect(markdown).toContain("tools:");
  expect(markdown).toContain("- Read");
  expect(markdown).toContain("- Bash(git diff *)");
  expect(markdown).toContain("permissionMode: acceptEdits");
  expect(markdown).toContain("maxTurns: 7");
  expect(markdown).toContain("background: true");
  expect(markdown).toContain("You are a strict code reviewer.");
});
```

- [ ] **Step 2: Realize serializer**

`serializeSubagentMarkdown` Use YAML Frontmatter style, but not introduced service->core depends. Recommended reuse `yaml` Package, avoid manual transliteration.

```ts
import YAML from "yaml";
import type { SubAgentConfig } from "@pixcode/shared";

export function serializeSubagentMarkdown(config: SubAgentConfig): string {
  const frontmatter: Record<string, unknown> = {
    name: config.name.trim(),
    description: config.description.trim(),
  };
  if (config.color) frontmatter.color = config.color;
  if (config.model && config.model !== "inherit") frontmatter.model = config.model;
  if (config.tools?.length) frontmatter.tools = config.tools;
  if (config.disallowedTools?.length) frontmatter.disallowedTools = config.disallowedTools;
  if (config.skills?.length) frontmatter.skills = config.skills;
  if (config.permissionMode) frontmatter.permissionMode = config.permissionMode;
  if (config.maxTurns !== undefined) frontmatter.maxTurns = config.maxTurns;
  if (config.background !== undefined) frontmatter.background = config.background;
  if (config.mcpServers?.length) frontmatter.mcpServers = config.mcpServers;

  return `---\n${YAML.stringify(frontmatter).trimEnd()}\n---\n\n${config.systemPrompt.trim()}\n`;
}
```

- [ ] **Step 3: Achieve parser**

Parser is going to accept the current format of runtime, which is acceptable to the loose parser. P0 does not support nesting MCP subject edito, but parser can put `mcpServers` Keep it down.

```ts
export interface SubagentMarkdownDiagnostic {
  code:
    | "agent_missing_frontmatter"
    | "agent_missing_required_frontmatter"
    | "agent_invalid_frontmatter";
  message: string;
  path: string;
}
```

Don't throw when the resolution fails; Returns diagnostic, allowing the Settings page to display the diagnosis.

- [ ] **Step 4: Run service testing**

Run:

```bash
pnpm --filter @pixcode/services test -- --run test/subagentsService.test.ts
```

Expected:

- Add parser/serializer tests PASS.
- If... `@pixcode/services` There is no test script, run with root command:

```bash
pnpm test -- --run packages/services/test/subagentsService.test.ts
```

---

### Task 3: Unanimous service user root with runtime root

**Files:**

- Create: `packages/services/src/subagents/subagentStorage.ts`
- Modify: `packages/services/src/subagents/subagentsService.ts`
- Test: `packages/services/test/subagentsService.test.ts`

**Interfaces:**

- Produces:
  - `resolveUserSubagentRoot(): Promise<string>`
  - `resolveWorkspaceSubagentRoot(workspacePath: string): string`
  - `resolveSubagentStateFile(): Promise<string>`
- Consumes: `~/.pixcode/cli/config.json` It's... `storage.dir`, fallback `~/.pixcode`.

- [ ] **Step 1: Writing root resolution test**

Use temporary HOME, create `~/.pixcode/cli/config.json`:

```ts
it("uses runtime storage.dir agents root for user subagents", async () => {
  const home = await mkdtemp(join(tmpdir(), "pixcode-subagents-home-"));
  const storageRoot = join(home, "custom-storage");
  await mkdir(join(home, ".pixcode", "cli"), { recursive: true });
  await writeFile(
    join(home, ".pixcode", "cli", "config.json"),
    JSON.stringify({ storage: { dir: storageRoot } }),
    "utf8",
  );

  const root = await resolveUserSubagentRoot({ homeDir: home });

  expect(root).toBe(join(storageRoot, "agents"));
});
```

- [ ] **Step 2: achieve service help**

`subagentStorage.ts` Not Directly Used `PIXCODE_AGENT_RUNTIME.nativeConfigDir` Inferent root. It reads config files only with active config path:

```ts
const DEFAULT_STORAGE_DIR = "~/.pixcode";
const PIXCODE_CONFIG_PATH = join(resolveUserHomeDir(), ".pixcode", "cli", "config.json");

export async function resolveUserSubagentRoot(): Promise<string> {
  const storageDir = await readStorageDirFromCliConfig();
  return join(resolveConfigPath(storageDir), "agents");
}

export function resolveWorkspaceSubagentRoot(workspacePath: string): string {
  return join(workspacePath, ".pixcode", "agents");
}

export async function resolveSubagentStateFile(): Promise<string> {
  const storageDir = await readStorageDirFromCliConfig();
  return join(resolveConfigPath(storageDir), "v2", "agents-state.json");
}
```

- [ ] **Step 3: Update service list/create/update/delete Use new root**

`createAgent` / `updateAgent` Write Only `resolveUserSubagentRoot()`.`list` Default to read workspace root, but Settings P0 through `mode: "settingsUserOnly"` Hide workspace.

- [ ] **Step 4: Retain compatible migration reading**

To keep it out of the way. `~/.pixcode/cli/agents` Users disappear immediately, P0 can read only legacy root but no longer write legacy root. Achieved:

```ts
const roots = [
  { scope: "user" as const, rootPath: await resolveUserSubagentRoot(), writable: true },
  { scope: "user" as const, rootPath: resolveLegacyUserSubagentRoot(), writable: false },
];
```

Runtime root first, legacy root is shadowed, not editable. This step could be deleted if the product decides not to move the old path; However, it should be made clear in the final statement.

- [ ] **Step 5: Run service testing**

Run:

```bash
pnpm test -- --run packages/services/test/subagentsService.test.ts
```

Expected:

- root resolution test PASS.
- create/update/delete Writing `${storage.dir}/agents/<name>.md`.

---

### Task 4: Runtme consumes user agents

**Files:**

- Modify: `apps/pixcode-cli/packages/bootstrap/src/subagents.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts`
- Test: `apps/pixcode-cli/packages/bootstrap/tests/subagents.test.ts`

**Interfaces:**

- Consumes: `${storageRoot}/v2/agents-state.json`
- Produces: `loadPixCodeAgentProfiles(...)` Returns filtered user files.

- [ ] **Step 1: Writing runtime capable test**

Yes. `apps/pixcode-cli/packages/bootstrap/tests/subagents.test.ts` Add:

```ts
it("does not load disabled user agent profiles into runtime config", async () => {
  const root = await mkdtemp(join(tmpdir(), "pixcode-subagents-disabled-"));
  const storageRoot = join(root, "home");
  const workingDirectory = join(root, "workspace");
  await mkdir(join(storageRoot, "agents"), { recursive: true });
  await mkdir(join(storageRoot, "v2"), { recursive: true });
  await writeFile(
    join(storageRoot, "agents", "reviewer.md"),
    `---
name: reviewer
description: review code
---
review prompt`,
    "utf8",
  );
  await writeFile(
    join(storageRoot, "v2", "agents-state.json"),
    JSON.stringify({ disabledAgentIds: ["user:user:reviewer"] }),
    "utf8",
  );

  const result = loadPixCodeAgentProfiles({ storageRoot, workingDirectory });

  expect(result.profiles.map((profile) => profile.name)).not.toContain("reviewer");
});
```

- [ ] **Step 2: achieve state reader**

Add local sure help on the Bootstream side and avoid relying on app service:

```ts
function readDisabledAgentIds(storageRoot: string): Set<string> {
  const path = join(storageRoot, "v2", "agents-state.json");
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { disabledAgentIds?: unknown };
    return new Set(
      Array.isArray(parsed.disabledAgentIds)
        ? parsed.disabledAgentIds.filter((id): id is string => typeof id === "string")
        : [],
    );
  } catch {
    return new Set();
  }
}
```

- [ ] **Step 3: Filter usr problems**

Calculate after loading profile:

```ts
const stateId = `${result.profile.source}:${result.profile.source === "project" ? "workspace" : "user"}:${result.profile.name.trim().toLowerCase()}`;
if (result.profile.source === "user" && disabledAgentIds.has(stateId)) {
  continue;
}
```

P0 just let user disabled influence runtime. Project disabled left to P1.

- [ ] **Step 4: Confirm provider-visible list does not contain disabled**

Yes. `apps/pixcode-cli/packages/core/tests/subagent-profile.test.ts` Add or update the test: When entering profiles that do not contain disable user, you can read the test and read it to the user. `formatAgentProfilesForPrompt` Don't output that angent.

Run:

```bash
pnpm --filter @pixcode/bootstrap test -- --run tests/subagents.test.ts
pnpm --filter @pixcode/core test -- --run tests/subagent-profile.test.ts
```

Expected:

- I can't get in here without you, disable usr program.
- I'm sorry, I'm sorry, I'm sorry.

---

### Task 5: Improvement of SubagantsService Behaviour

**Files:**

- Modify: `packages/services/src/subagents/subagents.ts`
- Modify: `packages/services/src/subagents/subagentsService.ts`
- Test: `packages/services/test/subagentsService.test.ts`

**Interfaces:**

- `list({ mode: "settingsUserOnly" })` Back built-in readonly + user editable.
- `list({ mode: "allRuntimeScopes" })` Back built-in + user + workspace readonly.
- `createAgent` / `updateAgent` / `deleteAgent` Allow only user scope.

- [ ] **Step 1: Write list Mode tests**

```ts
it("settings user-only list hides workspace agents", async () => {
  const result = await service.list({
    workspacePath,
    provider: "glm",
    mode: "settingsUserOnly",
  });

  expect(result.agents.every((agent) => agent.scope !== "workspace")).toBe(true);
  expect(result.agents.some((agent) => agent.source === "built-in")).toBe(true);
  expect(result.agents.some((agent) => agent.scope === "user")).toBe(true);
});
```

- [ ] **Step 2: Add built-in readonly summaries**

Service can't depend on it. `@pixcode/core`. Define and runtime in service built-ins Summary constant of the same name:

```ts
const BUILT_IN_AGENT_SUMMARIES: AgentSummary[] = [
  {
    id: "built-in:built-in:general-purpose",
    name: "general-purpose",
    description: "General-purpose agent for researching complex questions...",
    systemPrompt: "",
    tools: ["*"],
    path: "built-in:general-purpose",
    scope: "built-in",
    source: "built-in",
    enabled: true,
    readOnly: true,
  },
  {
    id: "built-in:built-in:Explore",
    name: "Explore",
    description: "Read-only search agent for broad fan-out searches...",
    model: "lite",
    tools: ["Bash", "Glob", "Grep", "Read", "WebFetch", "WebSearch", "TodoWrite"],
    systemPrompt: "",
    path: "built-in:Explore",
    scope: "built-in",
    source: "built-in",
    enabled: true,
    readOnly: true,
  },
];
```

If duplication becomes uncomfortable later, move built-in metadata to a shared pure package. Do not make services import runtime core in this task.

- [ ] **Step 3: create/update/delete validation**

P0 validation:

```ts
const NAME_REGEX = /^[a-zA-Z0-9-]+$/;
const MIN_NAME_LENGTH = 3;
const MAX_NAME_LENGTH = 50;
```

Validate:

- name length 3..50
- letters/numbers/hyphen only
- description non-empty
- systemPrompt non-empty
- model must be `inherit/main/lite` when present
- maxTurns must be positive integer when present

- [ ] **Step 4: enabled state writes runtime-consumed ids**

`setEnabled({ agentId, enabled })` should store ids like `user:user:code-reviewer`. For backwards compatibility, when reading old `user:code-reviewer`, normalize it to new id once on write.

- [ ] **Step 5: Run tests**

Run:

```bash
pnpm test -- --run packages/services/test/subagentsService.test.ts
pnpm --filter @pixcode/ui test -- --run test/subagentsMentionProvider.test.ts
```

Expected:

- Settings list hides workspace agents.
- Mention provider can still receive workspace agents when service called with default/all mode.
- enabled state ids match runtime test from Task 4.

---

### Task 6: Update subagents hook/store Support Settings Mode

**Files:**

- Modify: `packages/ui/src/hooks/useSubagents.ts`
- Modify: `packages/ui/src/store/subagentsStore.ts`
- Test: `packages/ui/test/subagentsMentionProvider.test.ts`

**Interfaces:**

- Produces: `useSubagents(workspacePath, provider, { mode })`
- Consumes: `ISubagentsService.list({ mode })`

- [ ] \*\*Step 1: Extension

```ts
export function useSubagents(
  workspacePath: string | null,
  provider: PixCodeProvider,
  options: { mode?: SubagentsListMode } = {},
) {
  // existing logic
}
```

- [ ] **Step 2: store carche key plus mode**

Current key is workspace + provider.was replaced by:

```ts
function getAgentLoadKey(
  workspacePath: string,
  provider: PixCodeProvider,
  mode: SubagentsListMode,
  workspaceIdentity?: string,
): string {
  return `${workspaceIdentity?.trim() || workspacePath}::${provider}::${mode}`;
}
```

- [ ] **Step 3: Maintenance process allRuntimeScopes**

`useSubagentsMentionProvider` No Mode or Visible `allRuntimeScopes`, ensure that workspaces are not influenced by Settings P0 hidden logic.

- [ ] **Step 4: run tests**

Run:

```bash
pnpm --filter @pixcode/ui test -- --run test/subagentsMentionProvider.test.ts
```

Expected:

- Existing mention tests PASS.
- Add a new test confirmed capable items still not entering the list items.

---

### Task 7: Add Settings sidebar section

**Files:**

- Modify: `packages/ui/src/settings/settingsPageConfig.ts`
- Modify: `packages/ui/src/lib/settingsNavigation.ts`
- Modify: `packages/ui/src/SettingsPage.tsx`
- Modify: `packages/ui/src/i18n/locales/zh-CN.ts`
- Modify: `packages/ui/src/i18n/locales/en-US.ts`
- Modify: `packages/shared/src/test-ids.ts`
- Test: `packages/ui/test/settingsPageConfig.test.ts`
- Test: `packages/ui/test/settingsNavigation.test.ts`

**Interfaces:**

- Produces: settings section id `"subagents"`.
- Consumes: existing Settings section rendering branch.

- [ ] **Step 1: Writing config tests**

Update `settingsPageConfig.test.ts`:

```ts
expect(SETTINGS_SECTIONS.map((section) => section.id)).toContain("subagents");
```

Update `settingsNavigation.test.ts`:

```ts
expect(navigation.resolveSettingsSection("subagents", "general")).toBe("subagents");
```

- [ ] **Step 2: Update SettingsSectionId**

`packages/ui/src/lib/settingsNavigation.ts`:

```ts
export type SettingsSectionId =
  | "general"
  | "codePreview"
  | "migration"
  | "indexing"
  | "modelProvider"
  | "mcp"
  | "plugins"
  | "usage"
  | "skills"
  | "commands"
  | "subagents"
  | "hooks";
```

Synchronize Update `isSettingsSectionId`.

- [ ] **Step 3: Add sidebar config**

`packages/ui/src/settings/settingsPageConfig.ts` Introduction lucide icon, recommended `Bot` or `UsersRound`:

```ts
{
  id: "subagents",
  icon: Bot,
  titleId: "settings.subagents.title",
}
```

Position recommended. `skills` And then, `mcp` Before.

- [ ] **Step 4: SettingsPage Rendering Section**

Access first. `<SubagentsSection />`, Task 8 Achieved components.

```tsx
) : activeSection === "subagents" ? (
  <SubagentsSection workspacePath={activeWorkspacePath} workspaceIdentity={activeWorkspaceIdentity} />
) : activeSection === "skills" ? (
```

- [ ] **Step 5: i18n**

`zh-CN.ts`:

```ts
"settings.subagents.title": "Subagents",
"settings.subagents.description": "Manage global user subagents. Subagents are defined by Markdown files, and these definitions are used in the Agent tool at runtime.",
```

`en-US.ts`:

```ts
"settings.subagents.title": "Subagents",
"settings.subagents.description": "Manage global user subagents. Subagents are defined by Markdown files and are consumed by the Agent tool at runtime.",
```

- [ ] **Step 6: run tests**

Run:

```bash
pnpm --filter @pixcode/ui test -- --run test/settingsPageConfig.test.ts test/settingsNavigation.test.ts
```

Expected: PASS.

---

### Task 8: Achieve SubagentsSection List Page

**Files:**

- Create: `packages/ui/src/settings/SubagentsSection.tsx`
- Create: `packages/ui/src/settings/SubagentCard.tsx`
- Modify: `packages/ui/src/i18n/locales/zh-CN.ts`
- Modify: `packages/ui/src/i18n/locales/en-US.ts`
- Test: `packages/ui/test/subagentsSettingsSection.test.tsx`

**Interfaces:**

- Consumes: `useSubagents(activeWorkspacePath, PIXCODE_AGENT_PROVIDER, { mode: "settingsUserOnly" })`
- Produces: search/filter/list/toggle/edit/delete entry points.

- [ ] **Step 1: Writing vice test**

Use existing UI test pattern. Mock `useServices().subagentsService.list` to return built-in + user:

```tsx
it("renders built-in and user subagents in settings user-only mode", async () => {
  render(<SubagentsSection workspacePath="/repo" />);

  expect(await screen.findByText("general-purpose")).toBeInTheDocument();
  expect(await screen.findByText("code-reviewer")).toBeInTheDocument();
  expect(screen.queryByText("workspace-reviewer")).not.toBeInTheDocument();
});
```

- [ ] **Step 2: realization header**

UI shape:

- description text left
- icon buttons right: new, open folder, refresh
- compact search input below

Use:

- `Button` variant `ghost` size `icon-sm`
- `Input` size `lg`
- `ControlHintTooltip`
- `Plus`, `FolderOpen`, `RefreshCw`

- [ ] **Step 3: achieved list**

Group order:

1. Built-in
2. User agents

`SubagentCard` props:

```ts
interface SubagentCardProps {
  agent: AgentSummary;
  operating: boolean;
  onToggle: (agent: AgentSummary, enabled: boolean) => void;
  onEdit: (agent: AgentSummary) => void;
  onDelete: (agent: AgentSummary) => void;
}
```

Rules:

- `agent.readOnly === true`: hide edit/delete, disable switch or hide switch for built-ins.
- User agent: show switch, edit icon, delete icon.
- Display badges for model/tools/background/permissionMode if present.
- Use color swatch only from runtime enum; fallback to neutral dot.

- [ ] **Step 4: open user folder**

Use existing `subagentsService.getPrimaryUserAgentsDirectory({ provider: PIXCODE_AGENT_PROVIDER })` then `platform.openInFileManager(path)`. Failure toast uses existing `appHeader.openInFileManagerFailed`.

- [ ] **Step 5: toggle enabled**

Call store/hook `setEnabled(agent.id, enabled)`. On failure show toast and keep list refreshed from service.

- [ ] **Step 6: run UI tests**

Run:

```bash
pnpm --filter @pixcode/ui test -- --run test/subagentsSettingsSection.test.tsx
```

Expected:

- Built-ins render readonly.
- User agent renders editable actions.
- Workspace fixture is hidden in settings mode.
- Toggle calls `subagentsService.setEnabled` with expected id.

---

### Task 9: Create/edit the SubagentForm page

**Files:**

- Create: `packages/ui/src/settings/SubagentForm.tsx`
- Modify: `packages/ui/src/settings/SubagentsSection.tsx`
- Modify: `packages/ui/src/i18n/locales/zh-CN.ts`
- Modify: `packages/ui/src/i18n/locales/en-US.ts`
- Test: `packages/ui/test/subagentsSettingsSection.test.tsx`

**Interfaces:**

- Consumes: `SubAgentConfig`
- Produces: validated `SubAgentConfig` for `createAgent` / `updateAgent`

- [ ] **Step 1: Writing create form test**

```tsx
it("creates a user subagent from the settings form", async () => {
  render(<SubagentsSection workspacePath="/repo" />);

  await user.click(screen.getByLabelText("New subagent"));
  await user.type(screen.getByLabelText("name"), "code-reviewer");
  await user.type(screen.getByLabelText("Description"), "Review code before submission");
  await user.type(screen.getByLabelText("System prompt word"), "You are a strict code reviewer.");
  await user.click(screen.getByRole("button", { name: "Save" }));

  expect(subagentsService.createAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      config: expect.objectContaining({
        name: "code-reviewer",
        description: "Review code before submission",
        systemPrompt: "You are a strict code reviewer.",
      }),
    }),
  );
});
```

- [ ] **Step 2: Table fields**

P0 fields:

- name
- description
- model select: inherit/main/lite
- color swatches: red/blue/green/yellow/purple/orange/pink/cyan
- tools editor:
  - quick toggles for common tools: Read, Grep, Glob, Bash, Edit, Write, WebFetch, WebSearch, TodoWrite
  - advanced comma/newline text field preserving custom patterns like `Bash(git diff *)`
- background switch
- permissionMode select
- maxTurns number input
- systemPrompt textarea

P0 advanced collapsed fields:

- disallowedTools text field
- skills text field
- mcpServers text field as comma/newline string only

- [ ] **Step 3: validation**

Validation:

```ts
const NAME_REGEX = /^[a-zA-Z0-9-]+$/;
const MIN_NAME_LENGTH = 3;
const MAX_NAME_LENGTH = 50;
```

Errors:

- name required and length 3..50
- name only letters/numbers/hyphen
- description required
- systemPrompt required
- maxTurns positive integer if set

- [ ] **Step 4: save behavior**

Create:

```ts
await createAgent(config, PIXCODE_AGENT_PROVIDER, subagentsService);
```

Edit:

```ts
await updateAgent(agent.id, config, agent.path, PIXCODE_AGENT_PROVIDER, subagentsService);
```

After success:

- close form view
- refresh list
- toast saved

- [ ] **Step 5: responsive layout**

Follow `DESIGN.md`:

- Form container: `rounded-xl border border-border bg-card p-4`
- Use `text-sm`
- `grid gap-3 md:grid-cols-2` for top fields
- `Textarea` min height for prompt, no raw color values
- No nested cards

- [ ] **Step 6: run tests**

Run:

```bash
pnpm --filter @pixcode/ui test -- --run test/subagentsSettingsSection.test.tsx
```

Expected:

- Create form calls service with normalized arrays.
- Edit form pre-populates fields.
- Validation errors are localized.

---

### Task 10: Delete and Error

**Files:**

- Modify: `packages/ui/src/settings/SubagentsSection.tsx`
- Modify: `packages/ui/src/settings/SubagentCard.tsx`
- Modify: `packages/ui/src/i18n/locales/zh-CN.ts`
- Modify: `packages/ui/src/i18n/locales/en-US.ts`
- Test: `packages/ui/test/subagentsSettingsSection.test.tsx`

**Interfaces:**

- Consumes: existing `useConfirmDialog` pattern from `CommandsSection`.
- Produces: delete confirm flow and diagnostics/error display.

- [ ] **Step 1: Write communication test**

```tsx
it("confirms before deleting a user subagent", async () => {
  render(<SubagentsSection workspacePath="/repo" />);

  await user.click(await screen.findByLabelText("Delete subagent"));
  await user.click(screen.getByRole("button", { name: "Delete" }));

  expect(subagentsService.deleteAgent).toHaveBeenCalledWith(
    expect.objectContaining({
      agentId: "user:user:code-reviewer",
      filePath: expect.stringContaining("code-reviewer.md"),
    }),
  );
});
```

- [ ] **Step 2: implement confirmation**

Use:

```ts
const confirmed = await confirmDialog({
  title: intl.formatMessage({ id: "settings.subagents.delete.title" }),
  description: intl.formatMessage(
    { id: "settings.subagents.delete.description" },
    { name: agent.name },
  ),
  confirmLabel: intl.formatMessage({ id: "common.delete" }),
});
```

- [ ] **Step 3: diagnostics display**

If service returns diagnostics for invalid Markdown, show collapsible warning block near top:

- count summary
- code label
- path in mono

Do not block valid agents from rendering.

- [ ] **Step 4: run tests**

Run:

```bash
pnpm --filter @pixcode/ui test -- --run test/subagentsSettingsSection.test.tsx
```

Expected:

- Delete needs confirmation.
- Built-in delete button not rendered.
- Diagnostics block renders without hiding valid user agents.

---

### Task 11: Provider-visible/runtime regression coverage

**Files:**

- Modify: `apps/pixcode-cli/packages/bootstrap/tests/subagents.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/subagent-profile.test.ts`
- Optional Modify: Audit documents for historical differences (deleted)

**Interfaces:**

- Consumes: service-written markdown shape from Task 2.
- Produces: confidence that GUI-created profiles are runtime-loadable and disabled profiles are provider-invisible.

- [ ] **Step 1: Add GUI markdown compatibility test in bootstrap**

Use a Markdown fixture generated by service serializer format:

```ts
await writeFile(
  join(storageRoot, "agents", "code-reviewer.md"),
  `---
name: code-reviewer
description: Review code before submission
model: lite
tools:
  - Read
  - Grep
  - Bash(git diff *)
disallowedTools:
  - Write
skills:
  - code-review
permissionMode: acceptEdits
maxTurns: 7
background: true
color: cyan
---
You are a strict code reviewer. `,
  "utf8",
);
```

Expect:

```ts
expect(result.profiles[0]).toMatchObject({
  name: "code-reviewer",
  model: "lite",
  tools: ["Read", "Grep", "Bash"],
  disallowedTools: ["Write"],
  skills: ["code-review"],
  permissionMode: "acceptEdits",
  maxTurns: 7,
  background: true,
  color: "cyan",
});
```

- [ ] **Step 2: Add provider-visible list test**

`formatAgentProfilesForPrompt` with loaded profiles should include enabled user agent and omit disabled one.

- [ ] **Step 3: Optional docs update**

If inclusion changes historical diff facts, update audit documents (deleted):

- Service/UI now writes runtime-aligned user root.
- GUI P0 intentionally excludes workspace editing.
- enabled state now affects runtime profile load.

- [ ] **Step 4: run tests**

Run:

```bash
pnpm --filter @pixcode/bootstrap test -- --run tests/subagents.test.ts
pnpm --filter @pixcode/core test -- --run tests/subagent-profile.test.ts
```

Expected: PASS.

---

### Task 12: Full validation

**Files:**

- No new files unless prior tasks require snapshots.

**Interfaces:**

- Consumes: all prior tasks.
- Produces: final verification evidence.

- [ ] **Step 1: Targeted tests**

Run:

```bash
pnpm --filter @pixcode/ui test -- --run \
  test/settingsPageConfig.test.ts \
  test/settingsNavigation.test.ts \
  test/subagentsMentionProvider.test.ts \
  test/subagentsSettingsSection.test.tsx
```

Expected: PASS.

- [ ] **Step 2: Service/runtime tests**

Run:

```bash
pnpm test -- --run packages/services/test/subagentsService.test.ts
pnpm --filter @pixcode/bootstrap test -- --run tests/subagents.test.ts
pnpm --filter @pixcode/core test -- --run tests/subagent-profile.test.ts
```

Expected: PASS.

- [ ] **Step 3: Repo required checks**

Run:

```bash
pnpm typecheck
pnpm lint
```

Expected: PASS.

- [ ] **Step 4: Manual smoke**

Start the app using the repo's normal dev command for this worktree. Then:

1. Open Settings.
2. Open Subagents section.
3. Create user agent `code-reviewer`.
4. Confirm file exists at `~/.pixcode/agents/code-reviewer.md` or configured `${storage.dir}/agents/code-reviewer.md`.
5. Disable `code-reviewer`.
6. Start a new agent session.
7. Inspect model-io/provider-visible request and confirm `code-reviewer` is absent from available agent list.
8. Enable `code-reviewer`.
9. Start another new agent session and confirm `code-reviewer` appears in provider-visible agent list.

Expected:

- Settings list and runtime provider-visible body agree.
- No workspace agent editing UI is exposed.
- Built-in agents are visible but readonly.

---

## Risks and Non-goals

- This plan does not change the separate provider-visible carrier question: PixCode currently injects the agent list through `context_prefix` rather than the Agent tool prompt.
- This plan does not add workspace/project agent creation or editing.
- This plan does not add plugin agents.
- This plan does not implement nested YAML object editing for `mcpServers`; P0 preserves simple array values and can expose raw text only.
- This plan does not change `Agent` / `Task` tool schema or SendMessage behavior.

## Self-Review Checklist

- [ ] Every P0 requirement maps to at least one task.
- [ ] Settings GUI writes runtime-consumed user agent root.
- [ ] Runtime consumes disabled state.
- [ ] Mention provider is not accidentally narrowed to settings user-only mode.
- [ ] Workspace editing is not exposed in UI.
- [ ] Built-in agents are readonly.
- [ ] No service import from `@pixcode/core`.
- [ ] i18n keys exist in both zh-CN and en-US.
- [ ] `pnpm typecheck` and `pnpm lint` are included in validation.
