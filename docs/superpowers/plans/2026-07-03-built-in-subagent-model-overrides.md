# Inline Subagent model overwrite implementation plan

> **For execution angent:** to be used `superpowers:executing-plans` By mandate. The steps of this plan are used `- [ ]` Checklist syntax, tick item at execution.

**Target:** Allows users to be built-in, as is the custom subagent `general-purpose` and `Explore` Subagent sustainable configuration model.

** Structure:** Instead of converting the built-in subagent into a editable custom anent, an additional layer is added to the existing subagent state built-in model override. Settings opens only the internal angent model selection, runtime reads the same state and injects built-in profile;`Explore` The tool surface must be calculated using the same effectimetric model as the final child model.

**Technology warehouse:**TypeScript, React, Vitest, Zod/JSON Schema tool control, existing subagents service, existing pixcode-cli runtime/bootstrap.

## Current round of enforcement boundaries

- (a) Not automatically submitted; Planned `git commit` The steps are presented manually only for reference purposes and are not operational during the current round.
- Do Not Modify `package.json`,`pnpm-lock.yaml`,`pnpm-workspace.yaml` Or build a polo; If... E2E The building entrance failed because of an existing workspace problem and was recorded as a validation block.
- E2E Unverified 'Settings HotSaving Start angent is effective immediately'. The current desktop angent will be initialized early in the window startup, formally E2E Only before startup `agents-state.json` Overriding: Settings echoes, Bootstream reading, child provider-visible listst uses the overwhelm model.
- Settings Save / Empty Overwrite By UI/service Single-scale coverage; provider-visible Runtime Entry by core/bootstrap Single and cold startup WDIO Case overwrite.
- Overwrite only inline `general-purpose` / `Explore` (b) Model coverage; Do Not Expand prompt/tools/description/delete/disable, does not include workspace-level overwrite or mobile `/remote` Replayable syntax.
- `Explore` The tool-based assertion is based on the positive child model; If not covered, inherit the main model and can no longer be used `lite` Default value is calculated.

## Global constraints

- Add function first `docs` Spec, get the code back.
- Involving `packages/ui` UI must follow the root directory before changing `DESIGN.md`.
- Internal `general-purpose` / `Explore` (b) Still read only; The scheme is covered only by open models and is closed to prompt, tools, description, dete, disable.
- The current model format continues to be used `custom:provider-id:model-id`, the second model id format is not added.
- `general-purpose` Continues to inherit the parent session master model when the overlay is not configured.
- `Explore` Do not configure the parent main session model when you want to overwrite it.
- `Explore` provider-visible Child appeals must be judged by the final and effective child model embedded-search Branch.
- No, I don't. subagent/session/task Down to play or Electron Main.
- If changed in implementation `Agent` tool provider-visible Schema, has to be updated simultaneously `apps/pixcode-cli/docs/design/v2/tool/00-tool-change-chain.md` and `apps/pixcode-cli/docs/design/v2/tool/07-subagent.md`.
- Each case finished targed tests; And then I ran. `pnpm typecheck` and `pnpm lint`.

---

## Current facts

- `apps/pixcode-cli/packages/core/src/subagent/profile.ts` It's... `AgentProfile` Supported `model?: string`.
- Saved supported `model: custom:provider:model`.
- `createBuiltInExploreAgentProfile()` Do not write Defaults anymore `model` field, run-time equivalent to inheriting Main Model.
- `createBuiltInGeneralPurposeAgentProfile()` Not at this time. `model` field, run-time equivalent to inheriting Main Model.
- `apps/pixcode-cli/packages/core/src/subagent/runner.ts` ♪ Already put ♪ `request.model` and `profile.model` Merge and then pass it to Child Runtime.
- `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts` It's already done. `custom:provider:model` Parsing `ModelRef`.
- `packages/services/src/subagents/subagentsService.ts` Current internal angent as `readOnly: true` Summary returns.
- `packages/ui/src/settings/SubagentsSection.tsx` Only user anent is currently allowed edit/delete/toggle and hide built-in model badge.

## Documentation responsibilities

- New `docs/subagents-built-in-model-overrides.md`: function and runtime semantic spec.
- Modify `docs/ui/subagents-built-in-model-badge.md`: replace " hide the built-in model Budge" with " built-in model read-only configuration control".
- Modify `packages/shared/src/subagents-types.ts`: Share built-in Override type with service parameter.
- Modify `packages/services/src/subagents/subagents.ts`: Add a service method.
- Modify `packages/services/src/subagents/subagentsService.ts` Read and write state, projection built-in effective model.
- Modify `packages/services/test/subagentsService.test.ts`: service side state with list test.
- Modify `apps/pixcode-cli/packages/bootstrap/src/subagents.ts`: Read on startup built-in overrides.
- Modify `apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts`: Pass overrides into runtime config.
- Modify `apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts`: Merge config overrides.
- Modify `apps/pixcode-cli/packages/bootstrap/tests/subagents.test.ts`: Bootstrap test.
- Modify `apps/pixcode-cli/packages/core/src/runtime/types.ts`: runtime config increase `subagents.builtInModelOverrides`.
- Modify `apps/pixcode-cli/packages/core/src/subagent/profile.ts`: built-in Accepts overrides when profile is created.
- Modify `apps/pixcode-cli/packages/core/src/subagent/runner.ts`:`Explore` Allowed alls receive effictive model context.
- Modify `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`: smoked productive motor resource, shared by child runtime with allowlist.
- Modify `apps/pixcode-cli/packages/core/tests/subagent-profile.test.ts`: profile override test.
- Modify `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`: provider-visible Child Model with `Explore` Tool Branch test.
- Modify `packages/ui/src/settings/SubagentsSection.tsx`: Inline row to add model controls.
- Modify `packages/ui/test/subagentsSection.test.ts`: UI render and save behavior test.
- Modifys the existing i18n file: replaces the default model, saves the failed file.

## Phase 0: fill spec and lock the boundary

### Task 1: Write function

** Documents:**

- New `docs/subagents-built-in-model-overrides.md`
- Modify `docs/ui/subagents-built-in-model-badge.md`

** Output interface:**

- Clear `BuiltInSubagentName = "general-purpose" | "Explore"`.
- Clear `builtInModelOverrides` Stores in existing subagent state file.
- Specify the internal angent only to be covered by open models.

- [ ] **Step 1: Create function spec**

Create `docs/subagents-built-in-model-overrides.md`, writes:

````markdown
# Built-in Subagent model override

## Target

Users can configure persistent model overrides for the built-in `general-purpose` and `Explore` subagent.

## non-target

- It is not allowed to edit the name, description, system prompt, tools, permissions, and deletion status of the built-in agent.
- Disabling built-in agents is not allowed.
- No new workspace-level built-in overrides are added.
- Does not change markdown model field semantics of custom subagent.

## Default behavior

- `general-purpose` inherits the parent session main model when no override is configured.
- `Explore` inherits the parent session main model when no override is configured.
- Restore the above default behavior after clearing the overlay.

## Storage format

Extend existing subagent state:

```json
{
  "disabledAgentIds": [],
  "builtInModelOverrides": {
    "general-purpose": "custom: custom-openai: gpt-5.4",
    "Explore": "custom: custom-openai: glm-5.2"
  }
}
```

The absence of `builtInModelOverrides` means there are no overrides.

## Runtime semantics

```ts
type BuiltInSubagentName = "general-purpose" | "Explore";
type BuiltInSubagentModelOverrides = Partial<Record<BuiltInSubagentName, string>>;
```

After runtime bootstrap reads the state, it injects overrides into the built-in profile construct. The existing loading and priority of custom/project/plugin profiles remain unchanged.

## Explore tool surface

The allowed tools of `Explore` must use the final effective child model to determine the embedded-search branch. That is to say, when there is no coverage, it should be calculated according to the inherited main model, and after configuring coverage, it should be calculated according to the coverage model.

## Acceptance

- The built-in agent in Settings has model controls.
- There is still no entry for editing, deleting, or disabling the agent built into Settings.
- After saving the `general-purpose` override, the child provider-visible request uses the override model.
- After saving the `Explore` override, the child provider-visible request uses the override model.
- `Explore` child tools consistent with coverage model capabilities.
- Clear overlay to restore default model.
````

- [ ] **Step 2: Update UI Document**

Take it. `docs/ui/subagents-built-in-model-badge.md` was replaced by:

```markdown
# Built-in Subagent model control

Settings displays model controls for the built-in subagent, but other fields remain read-only.

- `general-purpose` inherits the parent session main model by default.
- `Explore` inherits the parent session main model by default.
- Write after the user selects a specific model built-in model override.
- Restore built-in default behavior after clearing overlays.
- The built-in agent does not display edit, delete, enabled switch, prompt editor or tools editor.
- user and plugin subagent continue to use the existing model summary display.

This rule affects `packages/ui` presentation, settings service state, and the bootstrap-injected runtime's built-in profile.
```

- [ ] **Step 3: Document self-check**

Run:

```bash
node -e 'const fs=require("node:fs"); for (const file of ["docs/subagents-built-in-model-overrides.md","docs/ui/subagents-built-in-model-badge.md"]) { const text=fs.readFileSync(file,"utf8"); for (const marker of ["T"+"BD","TO"+"DO","implement "+"later","fill "+"in"]) { if (text.includes(marker)) { console.error(`${file}: ${marker}`); process.exitCode=1; } } }'
```

Expected: No output, exit code 0.

- [ ] **Step 4: Submission spec**

```bash
git add docs/subagents-built-in-model-overrides.md docs/ui/subagents-built-in-model-badge.md
git commit -m "docs: specify built-in subagent model overrides"
```

## Case 1: Shared type with Service state

### Task 2: Fill-up sharing type interface with service

** Documents:**

- Modify `packages/shared/src/subagents-types.ts`
- Modify `packages/services/src/subagents/subagents.ts`

** Output interface:**

```ts
export type BuiltInSubagentName = "general-purpose" | "Explore";
export type BuiltInSubagentModelOverrides = Partial<Record<BuiltInSubagentName, AgentProfileModel>>;

export interface BuiltInSubagentModelOverrideParams {
  agentName: BuiltInSubagentName;
  model?: AgentProfileModel;
}
```

- [ ] **Step 1: Modify Shared Type**

Yes. `packages/shared/src/subagents-types.ts` \_Other Organiser

```ts
export type BuiltInSubagentName = "general-purpose" | "Explore";

export type BuiltInSubagentModelOverrides = Partial<Record<BuiltInSubagentName, AgentProfileModel>>;
```

Extension `AgentSummary`:

```ts
  defaultModel?: AgentProfileModel;
  modelOverride?: AgentProfileModel;
```

Add service parameter:

```ts
export interface BuiltInSubagentModelOverrideParams {
  agentName: BuiltInSubagentName;
  model?: AgentProfileModel;
}
```

- [ ] **Step 2: Modify service interface**

Yes. `packages/services/src/subagents/subagents.ts` Introduction `BuiltInSubagentModelOverrideParams`And... `ISubagentsService` Add:

```ts
  setBuiltInModelOverride(params: BuiltInSubagentModelOverrideParams): Promise<void>;
```

- [ ] **Step 3: Run-type check**

```bash
pnpm typecheck
```

Expected: Implication missing `setBuiltInModelOverride` type error.

### Task 3: Achieve service state reading and writing

** Documents:**

- Modify `packages/services/src/subagents/subagentsService.ts`
- Modify `packages/services/test/subagentsService.test.ts`

**Consumer interface:**

- `BuiltInSubagentModelOverrides`
- `BuiltInSubagentModelOverrideParams`

** Output interface:**

- `createSubagentsService().setBuiltInModelOverride(...)`
- `list()` Back built-in Angt. `model`,`defaultModel`,`modelOverride`

- [ ] **Step 1: Writing Failed Test**

Yes. `packages/services/test/subagentsService.test.ts` It's... `describe("createSubagentsService", ...)` Add the following:

```ts
it("persists model overrides for built-in subagents without making them editable", async () => {
  const home = await makeTempHome();
  const workspacePath = join(home, "workspace");
  const service = createSubagentsService({ homeDir: home, isDesktopRuntime: true });

  await service.setBuiltInModelOverride({
    agentName: "general-purpose",
    model: "custom:custom-openai:gpt-5.4",
  });
  await service.setBuiltInModelOverride({
    agentName: "Explore",
    model: "custom:custom-openai:glm-5.2",
  });

  const result = await service.list({
    workspacePath,
    provider: "glm",
    mode: "settingsUserOnly",
  });

  expect(result.agents.find((agent) => agent.name === "general-purpose")).toMatchObject({
    model: "custom:custom-openai:gpt-5.4",
    modelOverride: "custom:custom-openai:gpt-5.4",
    readOnly: true,
  });
  expect(result.agents.find((agent) => agent.name === "Explore")).toMatchObject({
    defaultModel: "lite",
    model: "custom:custom-openai:glm-5.2",
    modelOverride: "custom:custom-openai:glm-5.2",
    readOnly: true,
  });
});

it("clears a built-in subagent model override and restores the built-in default", async () => {
  const home = await makeTempHome();
  const workspacePath = join(home, "workspace");
  const service = createSubagentsService({ homeDir: home, isDesktopRuntime: true });

  await service.setBuiltInModelOverride({
    agentName: "Explore",
    model: "custom:custom-openai:glm-5.2",
  });
  await service.setBuiltInModelOverride({
    agentName: "Explore",
    model: undefined,
  });

  const result = await service.list({
    workspacePath,
    provider: "glm",
    mode: "settingsUserOnly",
  });

  expect(result.agents.find((agent) => agent.name === "Explore")).toMatchObject({
    model: undefined,
    modelOverride: undefined,
    readOnly: true,
  });
});
```

- [ ] **Step 2: Confirm test failure**

```bash
pnpm --filter @pixcode/services test -- --run test/subagentsService.test.ts
```

Expected: failure due to `setBuiltInModelOverride` Not achieved.

- [ ] **Step 3: Expand state structure**

Yes. `packages/services/src/subagents/subagentsService.ts` \_Other Organiser

```ts
  type BuiltInSubagentModelOverrideParams,
  type BuiltInSubagentModelOverrides,
```

Change state entry:

```ts
interface AgentsStateFile {
  builtInModelOverrides: BuiltInSubagentModelOverrides;
  disabledAgentIds: string[];
}
```

Add empty state helper:

```ts
function emptyAgentsState(): AgentsStateFile {
  return {
    builtInModelOverrides: {},
    disabledAgentIds: [],
  };
}
```

- [ ] **Step 4: Compatibility of old files when reading state**

Take it. `readAgentStateFile()` fallback in the `emptyAgentsState()`, and parse overrides:

```ts
const builtInModelOverrides = isRecord(parsed.builtInModelOverrides)
  ? normalizeBuiltInModelOverrides(parsed.builtInModelOverrides)
  : {};

return {
  builtInModelOverrides,
  disabledAgentIds: Array.isArray(parsed.disabledAgentIds)
    ? parsed.disabledAgentIds.filter(
        (id): id is string => typeof id === "string" && id.trim().length > 0,
      )
    : [],
};
```

Add the following to the bottom of the file:

```ts
function normalizeBuiltInModelOverrides(
  input: Record<string, unknown>,
): BuiltInSubagentModelOverrides {
  const result: BuiltInSubagentModelOverrides = {};
  const generalPurpose = scalarModel(input["general-purpose"]);
  const explore = scalarModel(input.Explore);
  if (generalPurpose) result["general-purpose"] = generalPurpose;
  if (explore) result.Explore = explore;
  return result;
}

function scalarModel(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}
```

If this document is not available `isRecord()`, add:

```ts
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
```

- [ ] **Step 5: built-in Summary Projection Override**

Take it. `createBuiltInAgents()` was replaced by:

```ts
function createBuiltInAgents(overrides: BuiltInSubagentModelOverrides = {}): AgentSummary[] {
  const generalPurposeOverride = overrides["general-purpose"]?.trim();
  const exploreOverride = overrides.Explore?.trim();
  return [
    {
      id: createAgentStateId({
        name: "general-purpose",
        scope: "built-in",
        source: "built-in",
      }),
      name: "general-purpose",
      description:
        "General-purpose agent for researching complex questions, searching for code, and executing multi-step tasks.",
      color: "blue",
      ...(generalPurposeOverride
        ? { model: generalPurposeOverride, modelOverride: generalPurposeOverride }
        : {}),
      systemPrompt: "",
      tools: ["*"],
      path: "built-in:general-purpose",
      scope: "built-in",
      source: "built-in",
      enabled: true,
      readOnly: true,
    },
    {
      id: createAgentStateId({
        name: "Explore",
        scope: "built-in",
        source: "built-in",
      }),
      name: "Explore",
      description: "Read-only search agent for broad fan-out searches.",
      color: "cyan",
      defaultModel: "lite",
      model: exploreOverride || "lite",
      ...(exploreOverride ? { modelOverride: exploreOverride } : {}),
      systemPrompt: "",
      tools: ["Bash", "Glob", "Grep", "Read", "WebFetch", "WebSearch", "TodoWrite"],
      path: "built-in:Explore",
      scope: "built-in",
      source: "built-in",
      enabled: true,
      readOnly: true,
    },
  ];
}
```

Yes. `list()` Read state and create built-ins:

```ts
const state = await readAgentStateFile(storageOptions);
const builtInAgents = createBuiltInAgents(state.builtInModelOverrides);
```

Delete the code that repeats the state read after, and keep `attachEnabledState(discoveredAgents, state)`.

- [ ] **Step 6: Achieving a method of preservation**

Add the following to the service object:

```ts
async setBuiltInModelOverride(params: BuiltInSubagentModelOverrideParams): Promise<void> {
  const runUpdate = async () => {
    const state = await readAgentStateFile(storageOptions);
    const builtInModelOverrides = { ...state.builtInModelOverrides };
    const model = params.model?.trim();
    if (model) {
      builtInModelOverrides[params.agentName] = model;
    } else {
      delete builtInModelOverrides[params.agentName];
    }
    await writeAgentStateFile(
      {
        ...state,
        builtInModelOverrides,
      },
      storageOptions,
    );
  };

  const queued = writeQueue.then(runUpdate, runUpdate);
  writeQueue = queued.catch(() => {});
  await queued;
},
```

- [ ] **Step 7: Run service test**

```bash
pnpm --filter @pixcode/services test -- --run test/subagentsService.test.ts
```

Expected: adopted.

- [ ] **Step 8: Submitted**

```bash
git add packages/shared/src/subagents-types.ts packages/services/src/subagents/subagents.ts packages/services/src/subagents/subagentsService.ts packages/services/test/subagentsService.test.ts
git commit -m "feat(subagents): persist built-in model overrides"
```

## Phase 2: Bootstream and Runtme consumption

### Task 4: Read on startup built-in overrides

** Documents:**

- Modify `apps/pixcode-cli/packages/bootstrap/src/subagents.ts`
- Modify `apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts`
- Modify `apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts`
- Modify `apps/pixcode-cli/packages/bootstrap/tests/subagents.test.ts`
- Modify `apps/pixcode-cli/packages/core/src/runtime/types.ts`

** Output interface:**

```ts
subagents: {
  builtInModelOverrides?: BuiltInSubagentModelOverrides;
}
```

- [ ] **Step 1: Writing Failed Test**

Yes. `apps/pixcode-cli/packages/bootstrap/tests/subagents.test.ts` It's... `describe("loadPixCodeAgentProfiles", ...)` Add the following:

```ts
it("loads built-in model overrides from shared subagent state", async () => {
  const root = await mkdtemp(join(tmpdir(), "pixcode-subagents-built-in-model-"));
  const storageRoot = join(root, "home");
  const workingDirectory = join(root, "workspace");
  try {
    await mkdir(join(storageRoot, "v2"), { recursive: true });
    await writeFile(
      join(storageRoot, "v2", "agents-state.json"),
      JSON.stringify({
        disabledAgentIds: [],
        builtInModelOverrides: {
          "general-purpose": "custom:custom-openai:gpt-5.4",
          Explore: "custom:custom-openai:glm-5.2",
        },
      }),
      "utf8",
    );

    const result = loadPixCodeAgentProfiles({ storageRoot, workingDirectory });

    expect(result.builtInModelOverrides).toEqual({
      "general-purpose": "custom:custom-openai:gpt-5.4",
      Explore: "custom:custom-openai:glm-5.2",
    });
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
```

- [ ] **Step 2: Confirm test failure**

```bash
pnpm --filter @pixcode/bootstrap test -- --run tests/subagents.test.ts
```

Expected: failure because loader has not returned `builtInModelOverrides`.

- [ ] **Step 3: Extension Bootstrap loader**

Yes. `apps/pixcode-cli/packages/bootstrap/src/subagents.ts` Include sharet type:

```ts
import type { BuiltInSubagentModelOverrides } from "@pixcode/shared";
```

Extension:

```ts
interface LoadPixCodeAgentProfilesResult {
  builtInModelOverrides: BuiltInSubagentModelOverrides;
  diagnostics: AgentProfileParseDiagnostic[];
  profiles: AgentProfile[];
}
```

Use it. `readAgentState()` Replace Original `readDisabledAgentIds()`:

```ts
const state = readAgentState(input.storageRoot);
const disabledAgentIds = state.disabledAgentIds;
```

Return:

```ts
return {
  builtInModelOverrides: state.builtInModelOverrides,
  diagnostics,
  profiles,
};
```

Add helper:

```ts
function readAgentState(storageRoot: string): {
  builtInModelOverrides: BuiltInSubagentModelOverrides;
  disabledAgentIds: Set<string>;
} {
  try {
    const raw = readFileSync(join(storageRoot, "v2", "agents-state.json"), "utf8");
    const parsed = JSON.parse(raw) as {
      builtInModelOverrides?: unknown;
      disabledAgentIds?: unknown;
    };
    return {
      builtInModelOverrides: isRecord(parsed.builtInModelOverrides)
        ? normalizeBuiltInModelOverrides(parsed.builtInModelOverrides)
        : {},
      disabledAgentIds: new Set(
        Array.isArray(parsed.disabledAgentIds)
          ? parsed.disabledAgentIds.filter(
              (id): id is string => typeof id === "string" && id.trim().length > 0,
            )
          : [],
      ),
    };
  } catch {
    return { builtInModelOverrides: {}, disabledAgentIds: new Set() };
  }
}

function normalizeBuiltInModelOverrides(
  input: Record<string, unknown>,
): BuiltInSubagentModelOverrides {
  const result: BuiltInSubagentModelOverrides = {};
  const generalPurpose = scalarModel(input["general-purpose"]);
  const explore = scalarModel(input.Explore);
  if (generalPurpose) result["general-purpose"] = generalPurpose;
  if (explore) result.Explore = explore;
  return result;
}

function scalarModel(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
```

- [ ] **Step 4: Bring overrides into runtime config**

Yes. `apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts` \_Other Organiser

```ts
const pixcodeSubagentProfileOutcome = loadPixCodeAgentProfiles({
  logger,
  storageRoot,
  workingDirectory,
});
const pixcodeSubagentProfiles = pixcodeSubagentProfileOutcome.profiles;
```

Call `resolveAppRuntimeConfig()` Organisation

```ts
builtInSubagentModelOverrides: pixcodeSubagentProfileOutcome.builtInModelOverrides,
```

Yes. `apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts` , and insert the input type:

```ts
builtInSubagentModelOverrides: BuiltInSubagentModelOverrides;
```

Merge in runtime config:

```ts
subagents: {
  ...options.runtimeConfig?.subagents,
  builtInModelOverrides: {
    ...input.builtInSubagentModelOverrides,
    ...options.runtimeConfig?.subagents?.builtInModelOverrides,
  },
  enabled: options.runtimeConfig?.subagents?.enabled ?? configResult.config.features.subagent,
  outputRootDir: options.runtimeConfig?.subagents?.outputRootDir ?? subagentOutputRootDir,
  profiles: [
    ...(options.runtimeConfig?.subagents?.profiles ?? []),
    ...subagentProfiles,
  ],
},
```

- [ ] **Step 5: Expand core runtime type**

Yes. `apps/pixcode-cli/packages/core/src/runtime/types.ts` Bingo. `subagents` Add:

```ts
builtInModelOverrides?: Partial<Record<"general-purpose" | "Explore", string>>;
```

Don't let core rely backwards on services. If core is currently allowed to rely `@pixcode/shared`, can also use shared types; Otherwise, keep the top one. core-local Type.

- [ ] **Step 6: Run Bootstream test**

```bash
pnpm --filter @pixcode/bootstrap test -- --run tests/subagents.test.ts
```

Expected: adopted.

### Task 5: Inline profile application model overlay

** Documents:**

- Modify `apps/pixcode-cli/packages/core/src/subagent/profile.ts`
- Modify `apps/pixcode-cli/packages/core/src/subagent/runner.ts`
- Modify `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- Modify `apps/pixcode-cli/packages/core/tests/subagent-profile.test.ts`
- Modify `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`

- [ ] **Step 1: Write failure test**

Yes. `apps/pixcode-cli/packages/core/tests/subagent-profile.test.ts` Add the following:

```ts
it("applies built-in model overrides when normalizing built-in profiles", () => {
  const profiles = normalizeAgentProfiles([], {
    builtInModelOverrides: {
      "general-purpose": "custom:custom-openai:gpt-5.4",
      Explore: "custom:custom-openai:glm-5.2",
    },
  });

  expect(profiles.find((profile) => profile.name === "general-purpose")?.model).toBe(
    "custom:custom-openai:gpt-5.4",
  );
  expect(profiles.find((profile) => profile.name === "Explore")?.model).toBe(
    "custom:custom-openai:glm-5.2",
  );
});
```

- [ ] **Step 2: modified built-in Profile construction**

Yes. `apps/pixcode-cli/packages/core/src/subagent/profile.ts` Add the following:

```ts
export type BuiltInSubagentModelOverrides = Partial<
  Record<typeof GENERAL_PURPOSE_AGENT_TYPE | typeof EXPLORE_AGENT_TYPE, AgentProfileModel>
>;
```

Modify `createBuiltInExploreAgentProfile()`:

```ts
export function createBuiltInExploreAgentProfile(
  options: { model?: AgentProfileModel } = {},
): AgentProfile {
  return {
    name: EXPLORE_AGENT_TYPE,
    description:
      'Read-only search agent for broad fan-out searches - when answering means sweeping many files, directories, or naming conventions and you only need the conclusion, not the file dumps. It reads excerpts rather than whole files, so it locates code; it doesn\\'t review or audit it. Specify search breadth: "medium" for moderate exploration, "very thorough" for multiple locations and naming conventions.',
    color: "cyan",
    model: options.model?.trim() || "lite",
    source: "built-in",
    systemPrompt: "",
    tools: ["Bash", "Glob", "Grep", "Read", "WebFetch", "WebSearch", "TodoWrite"],
  };
}
```

Modify `createBuiltInGeneralPurposeAgentProfile()`:

```ts
export function createBuiltInGeneralPurposeAgentProfile(
  options: { model?: AgentProfileModel } = {},
): AgentProfile {
  const model = options.model?.trim();
  return {
    name: DEFAULT_SUBAGENT_TYPE,
    description:
      "General-purpose agent for researching complex questions, searching for code, and executing multi-step tasks. When you are searching for a keyword or file and are not confident that you will find the right match in the first few tries use this agent to perform the search for you.",
    color: "blue",
    ...(model ? { model } : {}),
    source: "built-in",
    systemPrompt: buildGeneralPurposeSystemPrompt(),
    tools: ["*"],
  };
}
```

Modify `normalizeAgentProfiles()`:

```ts
export function normalizeAgentProfiles(
  profiles: readonly AgentProfile[],
  options: { builtInModelOverrides?: BuiltInSubagentModelOverrides } = {},
): AgentProfile[] {
  const active = new Map<string, AgentProfile>();
  active.set(
    DEFAULT_SUBAGENT_TYPE,
    createBuiltInGeneralPurposeAgentProfile({
      model: options.builtInModelOverrides?.[DEFAULT_SUBAGENT_TYPE],
    }),
  );
  active.set(
    EXPLORE_AGENT_TYPE,
    createBuiltInExploreAgentProfile({
      model: options.builtInModelOverrides?.[EXPLORE_AGENT_TYPE],
    }),
  );
  for (const profile of profiles) {
    active.set(profile.name, profile);
  }
  return Array.from(active.values());
}
```

- [ ] **Step 3: Import runtime config into port**

Yes. `apps/pixcode-cli/packages/core/src/subagent/runner.ts` It's... `ExploreSubagentPortOptions` Add the following:

```ts
builtInModelOverrides?: BuiltInSubagentModelOverrides;
```

Replace the creation of profiles with:

```ts
const profiles = normalizeAgentProfiles(options.profiles ?? [], {
  builtInModelOverrides: options.builtInModelOverrides,
});
```

Yes. `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts` Add:

```ts
builtInModelOverrides: this.config.subagents?.builtInModelOverrides,
```

- [ ] **Step 4: Write runtime provider-visible Model tests**

Yes. `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts` Add `general-purpose` Test:

```ts
it("runs built-in general-purpose on configured concrete model override", async () => {
  const sessionId = createSessionId("runtime-general-purpose-built-in-model-override");
  const eventStore = createTestSessionEventStore();
  const childRequests: any[] = [];
  let parentCallCount = 0;

  const runtime = new AgentRuntime(
    sessionId,
    {
      mode: "build",
      modelRef: {
        providerId: createModelProviderId("provider-main"),
        modelId: createModelId("main-model"),
        role: ModelRole.Main,
        source: ModelRefSource.Config,
      },
      workingDirectory: "/workspace/project",
      subagents: {
        builtInModelOverrides: {
          "general-purpose": "custom:custom-openai:gpt-5.4",
        },
      },
    },
    {
      eventStore,
      modelAdapter: {
        async generateText(request: any) {
          const toolNames = (request.tools ?? []).map((tool: any) => tool.name);
          if (toolNames.includes("Agent")) {
            parentCallCount++;
            if (parentCallCount === 1) {
              return {
                finishReason: "tool-calls",
                model: request.model,
                providerMetadata: undefined,
                text: "",
                toolCalls: [
                  {
                    id: "call_general_purpose_override",
                    name: "Agent",
                    input: {
                      description: "Inspect defaults",
                      prompt: "Inspect the default agent model.",
                    },
                  },
                ],
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              };
            }
            return {
              finishReason: "stop",
              model: request.model,
              providerMetadata: undefined,
              text: "done",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          }

          childRequests.push(request);
          return {
            finishReason: "stop",
            model: request.model,
            providerMetadata: undefined,
            text: "general-purpose used override.",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      } as never,
    },
  );

  await runtime.executeTurn("Use the default Agent");

  expect(childRequests[0].model).toMatchObject({
    providerId: "custom-openai",
    modelId: "gpt-5.4",
    role: ModelRole.Subagent,
  });
});
```

Join again. `Explore` Test:

```ts
it("runs built-in Explore on configured concrete model override", async () => {
  const sessionId = createSessionId("runtime-explore-built-in-model-override");
  const eventStore = createTestSessionEventStore();
  const childRequests: any[] = [];
  let parentCallCount = 0;

  const runtime = new AgentRuntime(
    sessionId,
    {
      mode: "build",
      modelRef: {
        providerId: createModelProviderId("provider-main"),
        modelId: createModelId("main-model"),
        role: ModelRole.Main,
        source: ModelRefSource.Config,
      },
      workingDirectory: "/workspace/project",
      subagents: {
        builtInModelOverrides: {
          Explore: "custom:custom-openai:glm-5.2",
        },
      },
    },
    {
      eventStore,
      modelAdapter: {
        async generateText(request: any) {
          const toolNames = (request.tools ?? []).map((tool: any) => tool.name);
          if (toolNames.includes("Agent")) {
            parentCallCount++;
            if (parentCallCount === 1) {
              return {
                finishReason: "tool-calls",
                model: request.model,
                providerMetadata: undefined,
                text: "",
                toolCalls: [
                  {
                    id: "call_explore_override",
                    name: "Agent",
                    input: {
                      description: "Inspect search",
                      prompt: "Inspect the Explore model.",
                      subagent_type: "Explore",
                    },
                  },
                ],
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              };
            }
            return {
              finishReason: "stop",
              model: request.model,
              providerMetadata: undefined,
              text: "done",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          }

          childRequests.push(request);
          return {
            finishReason: "stop",
            model: request.model,
            providerMetadata: undefined,
            text: "Explore used override.",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      } as never,
    },
  );

  await runtime.executeTurn("Use Explore");

  expect(childRequests[0].model).toMatchObject({
    providerId: "custom-openai",
    modelId: "glm-5.2",
    role: ModelRole.Subagent,
  });
});
```

- [ ] \*\*Step 5: Run

```bash
pnpm --filter @pixcode/core test -- --run tests/subagent-profile.test.ts tests/subagent-explore.test.ts
```

Expected: adopted.

### Task 6: Fix the Explore allowed boundaries

** Documents:**

- Modify `apps/pixcode-cli/packages/core/src/subagent/runner.ts`
- Modify `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts`
- Modify `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts`

**Target:** `Explore` What model is the child request? `Explore` All right, all right, all right.

- [ ] **Step 1: Writing Failed Test**

Yes. `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts` . Add a new test. Model name to select a fixture of current Capability resolution that direct fallsback; If down there... provider/model Matches with current Capability Table, only modified provider/model String, without changing the definition of the target:

```ts
it("resolves Explore allowed tools from the effective overridden model", async () => {
  const sessionId = createSessionId("runtime-explore-override-tool-branch");
  const eventStore = createTestSessionEventStore();
  const childRequests: any[] = [];
  let parentCallCount = 0;

  const runtime = new AgentRuntime(
    sessionId,
    {
      mode: "build",
      modelRef: {
        providerId: createModelProviderId("provider-main"),
        modelId: createModelId("main-model"),
        role: ModelRole.Main,
        source: ModelRefSource.Config,
      },
      liteModelRef: {
        providerId: createModelProviderId("provider-lite"),
        modelId: createModelId("lite-model"),
        role: ModelRole.Lite,
        source: ModelRefSource.Config,
      },
      workingDirectory: "/workspace/project",
      subagents: {
        builtInModelOverrides: {
          Explore: "custom:direct-search-provider:direct-search-model",
        },
      },
    },
    {
      eventStore,
      modelConnectionPort: {
        resolveConnection(modelRef) {
          return {
            baseURL: "https://example.test",
            providerId: modelRef.providerId,
            providerKind: "anthropic",
          };
        },
      },
      modelAdapter: {
        async generateText(request: any) {
          const toolNames = (request.tools ?? []).map((tool: any) => tool.name);
          if (toolNames.includes("Agent")) {
            parentCallCount++;
            if (parentCallCount === 1) {
              return {
                finishReason: "tool-calls",
                model: request.model,
                providerMetadata: undefined,
                text: "",
                toolCalls: [
                  {
                    id: "call_explore_direct_branch",
                    name: "Agent",
                    input: {
                      description: "Inspect search branch",
                      prompt: "Inspect the Explore search branch.",
                      subagent_type: "Explore",
                    },
                  },
                ],
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              };
            }
            return {
              finishReason: "stop",
              model: request.model,
              providerMetadata: undefined,
              text: "done",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          }

          childRequests.push(request);
          return {
            finishReason: "stop",
            model: request.model,
            providerMetadata: undefined,
            text: "Explore branch checked.",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          };
        },
      } as never,
    },
  );

  await runtime.executeTurn("Use Explore");

  expect(childRequests[0].model).toMatchObject({
    providerId: "direct-search-provider",
    modelId: "direct-search-model",
    role: ModelRole.Subagent,
  });
  expect(childRequests[0].tools.map((tool: any) => tool.name)).toEqual(
    expect.arrayContaining(["Glob", "Grep"]),
  );
});
```

- [ ] **Step 2: smoke effective motor help**

Yes. `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts` Add the following:

```ts
function resolveEffectiveSubagentModelRef(input: {
  agentType: string;
  defaultModelRef: ModelRef;
  liteModelRef?: ModelRef;
  model: string | undefined;
  profileModel: string | undefined;
}): { modelRef: ModelRef; useLiteModel: boolean } {
  const concreteModelRef = resolveConcreteSubagentModelRef(
    input.model,
    input.defaultModelRef.providerId,
  );
  const useLite =
    !concreteModelRef &&
    (input.model === "lite" ||
      (input.model === undefined &&
        input.profileModel === undefined &&
        input.agentType === EXPLORE_AGENT_TYPE));
  const selected =
    concreteModelRef ??
    (useLite ? (input.liteModelRef ?? input.defaultModelRef) : input.defaultModelRef);
  return {
    modelRef: {
      ...selected,
      role: ModelRole.Subagent,
    },
    useLiteModel: useLite,
  };
}
```

Take it. `resolveSubagentModelRef()` Change to call it:

```ts
return resolveEffectiveSubagentModelRef({
  agentType: request.agentType,
  defaultModelRef: this.defaultModelRef,
  liteModelRef: this.config.liteModelRef,
  model: request.model,
  profileModel: request.profile.model,
});
```

- [ ] **Step 3: Runner to pass the model on to alllist**

Yes. `apps/pixcode-cli/packages/core/src/subagent/runner.ts` Middler `getAllowedTools` The type should read:

```ts
getAllowedTools?: (input: {
  agentType: string;
  model?: AgentProfile["model"];
  profile: AgentProfile;
}) => readonly string[];
```

Take it. `resolveAllowedTools()` was replaced by:

```ts
function resolveAllowedTools(
  profile: AgentProfile,
  options: ExploreSubagentPortOptions,
  request?: Pick<SubagentRunRequest, "agentType" | "model">,
): readonly string[] {
  const profileTools =
    profile.name === EXPLORE_AGENT_TYPE
      ? (options.getAllowedTools?.({
          agentType: request?.agentType ?? profile.name,
          model: resolveRequestedModel(request?.model, profile.model),
          profile,
        }) ?? getExploreAllowedTools(options))
      : profile.tools;
  const baseTools = [...(profileTools ?? [])];
  const disallowed = new Set(profile.disallowedTools ?? []);
  if (profile.skills && profile.skills.length > 0 && !disallowed.has("Skill")) {
    baseTools.push("Skill");
  }
  return baseTools.filter((tool) => !disallowed.has(tool));
}
```

Replace the call point with the following:

```ts
allowedTools: [...resolveAllowedTools(profile, options, request)],
```

and:

```ts
allowedTools: resolveAllowedTools(lifecycle.profile, options, request),
```

- [ ] **Step 4: Runtime allowlist closure uses effictive mode**

Yes. `createDefaultSubagentPort()` Change `getAllowedTools`:

```ts
getAllowedTools: (input) => {
  const childModel = resolveEffectiveSubagentModelRef({
    agentType: input.agentType,
    defaultModelRef: this.defaultModelRef,
    liteModelRef: this.config.liteModelRef,
    model: input.model,
    profileModel: input.profile.model,
  }).modelRef;
  return buildExploreAllowedTools({
    embeddedSearchEnabled: resolveSubagentEmbeddedSearchEnabled(this, childModel),
  });
},
```

- [ ] **Step 5: Runtime Test**

```bash
pnpm --filter @pixcode/core test -- --run tests/subagent-explore.test.ts
```

Expected: adopted.

- [ ] **Step 6: Submission runtime**

```bash
git add apps/pixcode-cli/packages/bootstrap/src/subagents.ts apps/pixcode-cli/packages/bootstrap/src/app/create-app.ts apps/pixcode-cli/packages/bootstrap/src/app/runtime-config.ts apps/pixcode-cli/packages/bootstrap/tests/subagents.test.ts apps/pixcode-cli/packages/core/src/runtime/types.ts apps/pixcode-cli/packages/core/src/subagent/profile.ts apps/pixcode-cli/packages/core/src/subagent/runner.ts apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts apps/pixcode-cli/packages/core/tests/subagent-profile.test.ts apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts
git commit -m "feat(agent): apply built-in subagent model overrides"
```

## Phase 3: Settings UI

### Task 7: Add model controls to built-in subagent

** Documents:**

- Modify `packages/ui/src/settings/SubagentsSection.tsx`
- Modify `packages/ui/test/subagentsSection.test.ts`
- Modify existing i18n file

**Consumer interface:**

- `AgentSummary.defaultModel`
- `AgentSummary.modelOverride`
- `subagentsService.setBuiltInModelOverride(...)`

- [ ] **Step 1: Reconfirm UI Design Constraints**

```bash
sed -n '1,220p' DESIGN.md
```

Expected: confirmation of use of compact operations UI, security tokens, i18n friendly, light/dark compatible.

- [ ] **Step 2: Supplementary service mark**

Yes. `packages/ui/test/subagentsSection.test.ts` It's... `subagentsService` Add the following:

```ts
setBuiltInModelOverride: vi.fn(),
```

- [ ] **Step 3: Writing UI failed test**

Yes. `packages/ui/test/subagentsSection.test.ts` Add the following:

```ts
it("shows a model control for built-in subagents without edit or delete actions", async () => {
  stateOverrides = new Map<number, unknown>([
    [
      1,
      [
        {
          id: "built-in:built-in:general-purpose",
          name: "general-purpose",
          description: "General-purpose agent",
          systemPrompt: "",
          path: "built-in:general-purpose",
          scope: "built-in",
          source: "built-in",
          enabled: true,
          readOnly: true,
          tools: ["*"],
        },
        {
          id: "built-in:built-in:Explore",
          name: "Explore",
          description: "Search broadly",
          systemPrompt: "",
          defaultModel: "lite",
          model: "custom:custom-openai:gpt-5.4",
          modelOverride: "custom:custom-openai:gpt-5.4",
          path: "built-in:Explore",
          scope: "built-in",
          source: "built-in",
          enabled: true,
          readOnly: true,
          tools: ["Read"],
        },
      ],
    ],
    [2, { userScopeAvailable: true }],
  ]);

  const html = await renderSubagentsSection();

  expect(html).toContain("general-purpose");
  expect(html).toContain("Explore");
  expect(html).toContain("gpt-5.4");
  expect(capturedModelConfigSelects.length).toBeGreaterThan(0);
  expect(html).not.toContain("settings.subagents.edit");
  expect(html).not.toContain("common.delete");
});
```

- [ ] **Step 4: Increase built-in model helper**

Yes. `packages/ui/src/settings/SubagentsSection.tsx` Add the following:

```ts
function canConfigureBuiltInModel(agent: AgentSummary): boolean {
  return isBuiltInAgent(agent);
}

function getBuiltInDefaultModelValue(agent: AgentSummary): string {
  return agent.defaultModel?.trim() || INHERIT_MODEL_VALUE;
}

function getBuiltInModelValue(agent: AgentSummary): string {
  return agent.modelOverride?.trim() || getBuiltInDefaultModelValue(agent);
}
```

- [ ] **Step 5: Increase built-in Default Options Group**

Accession:

```ts
function createBuiltInSubagentModelSelectGroups(
  defaultLabel: string,
  defaultValue: string,
  modelGroups: readonly ModelSelectGroup[],
): ModelSelectGroup[] {
  return [
    ...modelGroups,
    {
      key: "subagent-model:built-in-default",
      label: defaultLabel,
      directItems: true,
      items: [
        {
          key: "subagent-model:built-in-default:item",
          value: defaultValue,
          name: defaultLabel,
        },
      ],
    },
  ];
}
```

- [ ] **Step 6: Add a new built-in model control component**

Yes. `AgentListRow` Join nearby:

```tsx
function BuiltInModelControl({
  agent,
  disabled,
  modelSelectGroups,
  onChange,
  onManageModels,
}: {
  agent: AgentSummary;
  disabled: boolean;
  modelSelectGroups: readonly ModelSelectGroup[];
  onChange: (agent: AgentSummary, model: string) => void;
  onManageModels?: () => void;
}) {
  const { intl } = usePixCodeIntl();
  const defaultValue = getBuiltInDefaultModelValue(agent);
  const defaultLabel = intl.formatMessage({ id: "settings.subagents.model.builtInDefault" });
  const groups = createBuiltInSubagentModelSelectGroups(
    defaultLabel,
    defaultValue,
    modelSelectGroups,
  );
  const value = getBuiltInModelValue(agent);
  const label = resolveSubagentModelLabel(defaultLabel, groups, value);

  if (disabled) {
    return <AgentBadge>{label}</AgentBadge>;
  }

  return (
    <ModelConfigSelect
      modelGroups={groups}
      normalizedValue={value}
      triggerLabel={label}
      showManageModelsAction={Boolean(onManageModels)}
      lockReasonMessage=""
      isItemLocked={MODEL_ITEM_NEVER_LOCKED}
      onValueChange={(nextValue) => onChange(agent, nextValue)}
      tooltipTitle={intl.formatMessage({ id: "settings.subagents.form.model.label" })}
      manageModelsLabel={intl.formatMessage({ id: "chat.toolbar.model.manageModels" })}
      onManageModels={onManageModels}
      contentSide="bottom"
      focusSelectorOnClose={null}
      labelVisibilityClassName="inline-flex min-w-0"
      triggerClassName="h-7 w-fit max-w-full min-w-0 justify-between rounded-md border border-input-border bg-input px-2 py-1 text-sm text-foreground hover:border-input-border-hover hover:bg-input focus-visible:border-input-border-focused focus-visible:bg-input-focused"
      triggerLabelClassName="inline-flex min-w-0 truncate text-left"
    />
  );
}
```

- [ ] **Step 7: AccessAgentListRow**

Extension `AgentListRow` props:

```ts
onBuiltInModelChange: (agent: AgentSummary, model: string) => void;
onManageModels?: () => void;
```

Rendering in Budges area:

```tsx
{
  canConfigureBuiltInModel(agent) ? (
    <BuiltInModelControl
      agent={agent}
      disabled={isOperating}
      modelSelectGroups={modelSelectGroups}
      onChange={onBuiltInModelChange}
      onManageModels={onManageModels}
    />
  ) : showModelBadge ? (
    <AgentBadge>{modelLabel}</AgentBadge>
  ) : null;
}
```

Reservations edit/delete/switch It's... `editable` Quiet, gard. built-in Enter the full editing form.

- [ ] **Step 8: Save built-in model override**

Yes. `SubagentsSection` Add the following:

```ts
const handleBuiltInModelChange = async (agent: AgentSummary, nextValue: string) => {
  if (!isBuiltInAgent(agent)) return;
  setOperatingAgentId(agent.id);
  try {
    const defaultValue = getBuiltInDefaultModelValue(agent);
    const model = nextValue === defaultValue ? undefined : toPersistedModel(nextValue);
    await subagentsService.setBuiltInModelOverride({
      agentName: agent.name as "general-purpose" | "Explore",
      model,
    });
    await refreshAgents({ silent: true });
  } catch (error) {
    toast({
      title: intl.formatMessage({ id: "settings.subagents.model.overrideFailed" }),
      description: error instanceof Error ? error.message : String(error),
      variant: "destructive",
    });
  } finally {
    setOperatingAgentId(null);
  }
};
```

Take it. `handleBuiltInModelChange` and `onManageModels` To every one of them. `AgentListRow`.

- [ ] **Step 9: complement i18n**

Add English to the current local document:

```json
{
  "settings.subagents.model.builtInDefault": "Inherit default",
  "settings.subagents.model.overrideFailed": "Failed to update subagent model"
}
```

Chinese:

```json
{
  "settings.subagents.model.builtInDefault": "Inherit default",
  "settings.subagents.model.overrideFailed": "Updating the subagent model failed"
}
```

- [ ] **Step 10: Run UI Test**

```bash
pnpm --filter @pixcode/ui test -- --run test/subagentsSection.test.ts
```

Expected: adopted.

- [ ] **Step 11: Submission UI**

```bash
git add packages/ui/src/settings/SubagentsSection.tsx packages/ui/test/subagentsSection.test.ts
git add packages/ui/src/i18n packages/ui/src/**/locales 2>/dev/null || true
git commit -m "feat(ui): configure built-in subagent models"
```

## Phase 4: Validation and clean-up

### Task 8: End-to-end authentication

** Documents:**

- No changes are planned. If exposure is verified, only the failure link document will be reciprocated.

- [ ] \*\*Step 1: Runed

```bash
pnpm --filter @pixcode/services test -- --run test/subagentsService.test.ts
pnpm --filter @pixcode/bootstrap test -- --run tests/subagents.test.ts
pnpm --filter @pixcode/core test -- --run tests/subagent-profile.test.ts tests/subagent-explore.test.ts
pnpm --filter @pixcode/ui test -- --run test/subagentsSection.test.ts
```

Expected: all adopted.

- [ ] **Step 2: Inspection provider-visible ** The present report is being issued without formal editing.

Confirmed. `apps/pixcode-cli/packages/core/tests/subagent-explore.test.ts` \_Other Organiser

```ts
expect(childRequests[0].model).toMatchObject({
  providerId: "custom-openai",
  modelId: "gpt-5.4",
  role: ModelRole.Subagent,
});
```

and:

```ts
expect(childRequests[0].tools.map((tool: any) => tool.name)).toEqual(
  expect.arrayContaining(["Glob", "Grep"]),
);
```

- [ ] **Step 3: Running machine doors forbidden**

```bash
pnpm typecheck
pnpm lint
```

Expected: all adopted.

- [ ] **Step 4: Check stale document description**

```bash
rg -n "hide built-in subagent model|built-in.*does not display the model|built-in.*does not display the model|first version does not support.*Agent.*model" docs apps/pixcode-cli/docs packages -S
```

Expected: No outdated description of the current design document; The history of the changelog can be kept.

- [ ] **Step 5: Submission of documentation clean-up if necessary**

If Step 4 changes the current docs:

```bash
git add docs apps/pixcode-cli/docs
git commit -m "docs: align subagent model override references"
```

Do not create empty submissions if there is no change.

## Phase 5: Final Delivery

### Task 9: End state and submission of boundary

- [ ] **Step 1: Inspection of work areas**

```bash
git status --short
```

Intended: only relevant changes to this function occur; Do not revert users have irrelevant changes.

- [ ] **Step 2: Final door-ban**

```bash
pnpm typecheck
pnpm lint
```

Expected: all adopted.

- [ ] **Step 3: Final description template**

Use on delivery:

```markdown
Built-in subagent model override has been implemented.

- `general-purpose` can configure specific models; if not configured, it inherits the main model.
- `Explore` can configure specific models; if not configured, it inherits the main model.
- The built-in agent is still read-only and only allows model selection.
- `Explore` allowed tools are calculated according to the effective child model.

verify:

- `pnpm --filter @pixcode/services test -- --run test/subagentsService.test.ts`
- `pnpm --filter @pixcode/bootstrap test -- --run tests/subagents.test.ts`
- `pnpm --filter @pixcode/core test -- --run tests/subagent-profile.test.ts tests/subagent-explore.test.ts`
- `pnpm --filter @pixcode/ui test -- --run test/subagentsSection.test.ts`
- `pnpm typecheck`
- `pnpm lint`
```

## Risk and protection

- Do Not Remove built-in Angt. `readOnly: true`.
- Don't allow it. `createAgent` / `updateAgent` Write Name `general-purpose` or `Explore` Our man markdown.
- Don't let `Explore` Allowed alls continue to be judged by the old space model.
- Do not add to this plan workspace-specific built-in override; If you want to do it in the future, you can use a separate identity. `workspaceIdentity?.trim() || workspacePath`.
- Don't change. remote/mobile shared-host Remote control of the border.
- Don't change. provider-visible `Agent.model` schema, unless updated with the face test tool spec, contract, or daapter.

## Order of submission of recommendations

1. `docs: specify built-in subagent model overrides`
2. `feat(subagents): persist built-in model overrides`
3. `feat(agent): apply built-in subagent model overrides`
4. `feat(ui): configure built-in subagent models`
5. `docs: align subagent model override references`

## Self-check list

- [ ] Has written before.
- [ ] `general-purpose` Overwrite already.
- [ ] `Explore` Overwrite already.
- [ ] The behaviour of the Custodial subagent model has not changed.
- [ ] built-in Angent is still read-only except for the model.
- [ ] Service state has a test for reading and writing.
- [ ] Bootstrap loads overrides have tests.
- [ ] child provider-visible Model has a claim.
- [ ] `Explore` Allowed ols aligned with effictive model.
- [ ] UI has i18n case.
- [ ] targeted tests,`pnpm typecheck`,`pnpm lint` It's all planned.
