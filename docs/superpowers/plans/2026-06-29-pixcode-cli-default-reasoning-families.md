# pixcode-cli defaults to thinking about intensity family completion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let pixcode-cli provide the default thinking intensity capability for Qwen, Kimi, and MiMo when the dynamic provider model lacks reasoning metadata.

**Architecture:** Only modify the workspace model catalog overlay of pixcode-cli bootstrap. The default reasoning is still carried by the agent catalog override, and the App/UI does not participate in this inference.

**Tech Stack:** TypeScript, Vitest, pixcode protocol dynamic provider catalog overlay.

## Global Constraints

- New functions must first leave spec to `docs`.
- Do not modify `packages/ui`.
- import paths maintain the existing absolute package path style.
- Execute `pnpm typecheck` and `pnpm lint` after the modification is completed.
- Submit a Conventional Commit when completed.

---

### Task 1: Add failing dynamic provider default reasoning tests

**Files:**

- Modify: `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts`

**Interfaces:**

- Consumes: `workspaceUpsertModelProvider` protocol method.
- Produces: test expectations for `overlay.catalogOverrides[provider/model].reasoning`.

- [ ] **Step 1: Write the failing tests**

Add three tests near existing dynamic reasoning tests:

```ts
it("synthesizes Qwen enable_thinking defaults for dynamic providers without reasoning metadata", async () => {
  // Upsert qwen-alibaba-model-studio-cn/qwen3.5-plus without reasoning.
  // Expect enabled/disabled levels and providerOptionsByLevel using enable_thinking.
});

it("synthesizes Kimi thinking toggle defaults for dynamic providers without reasoning metadata", async () => {
  // Upsert moonshot-kimi/kimi-k2.6 without reasoning.
  // Expect enabled/disabled levels and openaiCompatible.extra_body.thinking.type.
});

it("synthesizes Anthropic MiMo thinking toggle defaults for dynamic providers without reasoning metadata", async () => {
  // Upsert xiaomi-mimo/mimo-v2.5-pro without reasoning using anthropic kind.
  // Expect enabled/disabled levels and anthropic.thinking.
});
```

- [ ] **Step 2: Run test to verify it fails**

Run:

```bash
pnpm --filter @pixcode/bootstrap test -- tests/pixcode-protocol.test.ts
```

Expected: new tests fail because catalog overrides do not contain reasoning for Qwen/Kimi/MiMo without metadata.

### Task 2: Implement pixcode-cli default reasoning families

**Files:**

- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts`

**Interfaces:**

- Consumes: `PixCodeModelProviderConfig`, `PixCodeModelProviderModel`.
- Produces: `createDynamicProviderDefaultReasoning(provider, model)`.

- [ ] **Step 1: Update helper signature**

Change:

```ts
createDynamicProviderDefaultReasoning(provider.kind, model.modelId);
```

to:

```ts
createDynamicProviderDefaultReasoning(provider, model);
```

- [ ] **Step 2: Add Qwen default reasoning helper**

Add a helper that returns:

```ts
{
  defaultLevel: "enabled",
  enabled: true,
  levels: ["enabled", "disabled"],
  providerOptionsByLevel: {
    enabled: { openaiCompatible: { extra_body: { enable_thinking: true } } },
    disabled: { openaiCompatible: { extra_body: { enable_thinking: false } } },
  },
}
```

- [ ] **Step 3: Expand default inference**

For Anthropic providers, return Anthropic thinking toggle for `isCatalogThinkingToggleProtocolModel(provider, model)`.

For OpenAI-compatible providers, return Qwen `enable_thinking` defaults before the generic catalog thinking toggle branch. Return generic OpenAI-compatible thinking toggle for Kimi/MiMo/GLM/DeepSeek non-V4.

- [ ] **Step 4: Run test to verify it passes**

Run:

```bash
pnpm --filter @pixcode/bootstrap test -- tests/pixcode-protocol.test.ts
```

Expected: all `pixcode-protocol.test.ts` tests pass.

### Task 3: Verify repository constraints and commit

**Files:**

- Existing changed files only.

**Interfaces:**

- Produces: committed working tree.

- [ ] **Step 1: Run required checks**

Run:

```bash
pnpm typecheck
pnpm lint
```

Expected: both commands pass.

- [ ] **Step 2: Commit**

Run:

```bash
git add docs/superpowers/specs/2026-06-29-pixcode-cli-default-reasoning-families-design.md docs/superpowers/plans/2026-06-29-pixcode-cli-default-reasoning-families.md apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts
git commit -m "feat: infer dynamic provider reasoning defaults"
```
