# Subagent Provider Registry Cold Start Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fixed the issue where the CLI child runtime cannot find the provider config when the subagent profile is bound to a provider that has not been used by the main session in desktop local and remote workspace.

**Architecture:** The fixed semantics are "any agent runtime that will execute subagent must have a complete app provider registry before turning". The implementation is divided into two links: local desktop uses `pixcodeAgentService` to inject the complete registry of `providerRegistrySource` into the current CLI workspace within the service; remote workspace maintains the existing `remoteWorkspaceProviderSync` dedicated link and does not mix local behavior into remote replayable semantics. The subagent is not responsible for provider injection and continues to reuse the `modelAdapter` of the parent runtime.

**Tech Stack:** TypeScript, `@pixcode/protocol`, PixCode Services, React/UI remote sync guard tests, Vitest, PixCode Desktop WDIO E2E.

## Global Constraints

- When adding or modifying functions, be sure to leave `spec` or plan in `docs`; this file is the execution plan of this bugfix.
- When fixing bugs, please leave a Chinese comment explaining the cause of the problem and why you fixed it.
- Process / services related logic must ensure that the local process on the desktop and the remote control link on the mobile phone are not affected at the same time.
- Remote control links must maintain the boundary between desktop `continuous` and web remote `replayable`; this fix does not change stream/snapshot/queue recovery semantics.
- Mixing of `workspaceIdentity` / `workspacePath` is prohibited; the identity isolation key uses `workspaceKey = workspaceIdentity?.trim() || workspacePath`.
- Do not modify the `Agent` tool schema, do not put provider config into provider-visible tool input, child prompt or tool result.
- Do not put workspace provider registry sync into runtime headers hot path.
- Do not refactor existing remote semantics of `packages/ui/src/lib/remoteWorkspaceProviderSync.ts`.
- After the modification is completed, execute `pnpm --filter @pixcode/desktop typecheck:e2e`, `pnpm typecheck`, `pnpm lint`.
- Regression in E2E using formal failing case: `packages/desktop/test/e2e/conversation-session/subagents/conversation-session-subagent-provider-registry-cold-start.test.ts`.

---

## Root Cause

Submitted `SR / I14` E2E Prove that in the current link:

- subagent profile is loaded, `custom:e2e-deepseek-alt:deepseek-v4-pro` is also parsed into child model ref.
- `apps/pixcode-cli/packages/core/src/runtime/methods/subagent.ts` reuses the `this.modelAdapter` of the parent runtime when creating the child runtime.
- When local cold start, CLI workspace catalog / model adapter only has the primary session primary provider; the alternate provider is not injected by the full app registry.
- Child runtime resolves `e2e-deepseek-alt/deepseek-v4-pro` and throws `Model provider is not configured: e2e-deepseek-alt`.

A single `runtimeModel` can only override the current main session model and cannot replace the full provider registry. The subagent profile may reference a provider that has not been selected in the main session, so the complete registry must be injected at the workspace/modelAdapter layer.

## Decision

Use **agent apply water level + local service synchronizer + existing remote sync guard**:

1. **Agent apply boundary:** applies boundary record `providerRegistryGeneratedAt` in `workspace/updateProviderRegistry` in `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts`. If the `generatedAt` of the incoming registry is earlier than the currently applied registry, the current catalog is returned without overwriting the provider map.
2. **Local desktop:** Add local provider registry synchronizer in `packages/services/src/pixcode-agent/pixcodeAgentService.ts`. Only works when `providerRegistrySource` exists; if the remote attached host does not have this source, it will naturally not go to the local branch.
3. **Local create/resume/read:** Before sending protocol requests in `createSession`, `resumeSession`, `readSession`, `readWorkspaceState`, ensure that the current CLI client has applied the complete provider registry.
4. **Local provider changes:** Extends the existing `providerRegistrySource.onDidChangeProviderRegistry` subscription. For the local active workspace in `activeClientsByWorkspaceKey`, first push the complete `workspace/updateProviderRegistry`, and then update the runtimeModel of the existing session.
5. **Remote workspace:** Keep `syncAppGlobalStateToRemoteWorkspace` / `syncWorkspaceModelProvidersToAgent` as is. In the remote subagent scenario, the existing remote preflight continues to deliver the complete registry before prepare/create/resume/send; because the remote also follows the same agent protocol apply boundary, the stale registry protection also covers the remote.

**Review adjustment:** `ProviderRegistrySnapshot.revision` is a `sha256:*` content fingerprint and does not have size ordering. Stale protection should not only be placed before the desktop service is sent; all entries will eventually fall into `workspace/updateProviderRegistry`, so `generatedAt` is temporarily used to set the best-effort water level at the agent apply boundary. The local synchronizer also uses a single workspace/client drain worker to deliver pending registries serially, and ignores snapshots older than the current pending/applied `generatedAt`. The old `generatedAt` snapshot cannot overwrite the new registry that has been applied; the same millisecond, system time dialback, and different machine time drifts are still best-effort restrictions. Long-term solutions should upgrade the protocol CAS/monotonic source sequence.

## Non-Goals

- Don't generalize `packages/ui/src/lib/remoteWorkspaceProviderSync.ts` to local + remote universal helper.
- Do not unconditionally synchronize the registry in `getClient()`.
- Do not synchronize the workspace registry in the runtime headers hot path of `sendPrompt`.
- No modifications to CLI subagent profile parsing or child runtime model selection logic.
- Do not add Docker preset admission in this task; run local replay first after repair, and Docker admission will be handled separately.

## File Map

- Modify: `packages/services/src/pixcode-agent/pixcodeAgentService.ts`
  - Added service internal provider registry sync state and helper.
  - Synchronize the full registry before local create/resume/read/readWorkspaceState.
  - Hot push the complete registry to active local clients in the provider registry changed event.
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts`
  - Use `providerRegistryGeneratedAt` in apply boundary of `workspace/updateProviderRegistry` to ignore stale snapshot.
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-types.ts`
  - Record the `generatedAt` water level of the current registry snapshot on the workspace model catalog record.
- Modify: `apps/pixcode-cli/packages/bootstrap/tests/pixcode-protocol.test.ts`
  - Added agent apply boundary single test: apply the new `generatedAt` registry first, and then send the old `generatedAt` registry. The old snapshot cannot overwrite the current provider catalog.
- Modify: `packages/services/test/pixcodeAgentService.providerRegistry.test.ts`
  - Added red and green single tests to synchronize the complete registry before local session/create.
  - Added single test of active workspace hot push registry after provider change.
  - Added provider registry sync concurrent timing unit test: the new `generatedAt` registry will be reissued after the old in-flight is completed, and the old `generatedAt` event will be ignored after the new registry has been applied.
  - Added public `updateProviderRegistry` stale return packet cache boundary single test: when the agent does not apply this input parameter, the service does not cache the input parameter into the provider registry of the remote workspace.
  - Keep runtime headers from triggering existing tests of workspace hot-sync.
- Read/Guard: `packages/ui/src/lib/remoteWorkspaceProviderSync.ts`
  - No changes to the implementation, just use existing tests to prove that the remote private link is not broken.
- Read/Guard: `packages/ui/test/remoteWorkspaceProviderSync.test.ts`
  - Run existing remote sync tests.
- Read/Guard: `packages/ui/test/pixcodeSessionPromptControl.test.ts`
  - Run remote preflight sequence tests before existing create/resume/send.
- Modify after E2E green: `docs/testing/conversation-session-e2e-coverage-matrix.md`
  - Changed I14 from `failing` to `covered` only after E2E passed.

---

## Phase 0: Baseline Red Evidence

**Files:**

- Test: `packages/desktop/test/e2e/conversation-session/subagents/conversation-session-subagent-provider-registry-cold-start.test.ts`
- Fixture: `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-subagent-provider-registry-cold-start.json`

**Interfaces:**

- Consumes: committed failing E2E `SR / I14`.
- Produces: baseline artifact proving current bug is still red before implementation.

- [ ] **Step 1: Validate fixture contract**

Run:

```bash
pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/subagents/conversation-session-subagent-provider-registry-cold-start.test.ts
```

Expected:

```text
Fixture check passed.
```

The title fixture may warn that its matcher has no E2E marker. That warning is acceptable because title generation is not this case's product assertion.

- [ ] **Step 2: Confirm the current E2E is red**

Run:

```bash
PIXCODE_DESKTOP_AGENT_BUILD_MODE=pnpm \
E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-subagent-provider-registry-cold-start.json \
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/subagents/conversation-session-subagent-provider-registry-cold-start.test.ts'
```

Expected before fix: FAIL with:

```text
Child subagent request for alternate provider not captured
```

The failure diagnostics should list child marker candidates using `deepseek-v4-flash`, not `deepseek-v4-pro`.

- [ ] **Step 3: Stop if the E2E unexpectedly passes**

If the E2E already passes before code changes, inspect recent commits and update this plan instead of applying duplicate sync logic.

---

## Phase 1: Add Local Provider Registry Sync Tests

**Files:**

- Modify: `packages/services/test/pixcodeAgentService.providerRegistry.test.ts`

**Interfaces:**

- Consumes: `createPixCodeAgentService({ providerRegistrySource })`.
- Consumes: `pixcodeProtocolMethods.workspaceUpdateProviderRegistry`.
- Produces: tests that require full registry sync before local session/create and after local provider registry changes.

- [ ] **Step 1: Add test for session/create preflight**

Add this test to `describe("createPixCodeAgentService provider registry", ...)`:

```ts
it("syncs the full local provider registry before session/create", async () => {
  const calls: string[] = [];
  const request = vi.fn(async (method: string) => {
    calls.push(method);
    if (method === pixcodeProtocolMethods.workspaceUpdateProviderRegistry) {
      return {
        workspace: {
          workspacePath: "/workspace/app",
          workspaceKey: "/workspace/app",
        },
        appliedProviderRevision: "sha256:provider-registry-full",
        status: "applied" as const,
        providerCount: 2,
      };
    }
    if (method === pixcodeProtocolMethods.sessionCreate) {
      return createSessionSnapshot({
        model: { providerId: "e2e-primary", modelId: "deepseek-v4-flash" },
      });
    }
    throw new Error(`Unexpected method ${method}`);
  });
  vi.resetModules();
  vi.doMock("../src/pixcode-agent/pixcodeAgentProcessManager.js", () => ({
    PixCodeAgentProcessManager: class {
      async getClient() {
        return {
          request,
          transportKind: "stdio",
          onNotification: () => ({ dispose() {} }),
          onRequest: () => ({ dispose() {} }),
          onClose: () => ({ dispose() {} }),
        };
      }
      disposeAll() {}
    },
  }));
  const { createPixCodeAgentService } = await import("../src/pixcode-agent/pixcodeAgentService.js");
  const service = createPixCodeAgentService({
    providerRegistrySource: {
      async getProviderRegistrySnapshot() {
        return {
          generatedAt: 2,
          providers: [
            {
              providerId: "e2e-primary",
              kind: "anthropic",
              baseURL: "https://primary.example.com",
              models: [{ modelId: "deepseek-v4-flash" }],
            },
            {
              providerId: "e2e-alt",
              kind: "anthropic",
              baseURL: "https://alt.example.com",
              models: [{ modelId: "deepseek-v4-pro" }],
            },
          ],
          revision: "sha256:provider-registry-full",
        };
      },
    },
  });

  await service.createSession({
    workspacePath: "/workspace/app",
    model: { providerId: "e2e-primary", modelId: "deepseek-v4-flash" },
  });

  expect(calls).toEqual([
    pixcodeProtocolMethods.workspaceUpdateProviderRegistry,
    pixcodeProtocolMethods.sessionCreate,
  ]);
  expect(request).toHaveBeenNthCalledWith(
    1,
    pixcodeProtocolMethods.workspaceUpdateProviderRegistry,
    expect.objectContaining({
      registry: expect.objectContaining({
        revision: "sha256:provider-registry-full",
        providers: expect.arrayContaining([expect.objectContaining({ providerId: "e2e-alt" })]),
      }),
      workspace: expect.objectContaining({
        workspacePath: "/workspace/app",
        workspaceKey: "/workspace/app",
      }),
      includeWorkspaceState: false,
    }),
    expect.any(Object),
  );
});
```

- [ ] **Step 2: Add test for provider registry change hot push**

Add a tiny event source in the test file:

```ts
function createProviderRegistryChangeSource(initial: PixCodeProviderRegistrySnapshot) {
  let listener:
    | ((event: { reason: string; snapshot: PixCodeProviderRegistrySnapshot }) => void)
    | undefined;
  return {
    source: {
      async getProviderRegistrySnapshot() {
        return initial;
      },
      onDidChangeProviderRegistry(callback) {
        listener = callback;
        return { dispose() {} };
      },
    },
    emit(reason: string, snapshot: PixCodeProviderRegistrySnapshot) {
      listener?.({ reason, snapshot });
    },
  };
}
```

Then add this test:

```ts
it("pushes changed local provider registry to active workspace clients", async () => {
  const request = vi.fn(async (method: string) => {
    if (method === pixcodeProtocolMethods.workspaceUpdateProviderRegistry) {
      return {
        workspace: {
          workspacePath: "/workspace/app",
          workspaceKey: "/workspace/app",
        },
        appliedProviderRevision: "sha256:registry",
        status: "applied" as const,
        providerCount: 1,
      };
    }
    if (method === pixcodeProtocolMethods.sessionCreate) {
      return createSessionSnapshot({
        model: { providerId: "e2e-primary", modelId: "deepseek-v4-flash" },
      });
    }
    if (method === pixcodeProtocolMethods.sessionUpdateRuntimeModelConfig) {
      return {
        sessionId: "sess_1",
        modelRuntimeRevision: "model-runtime:updated",
        stateRevision: 2,
      };
    }
    throw new Error(`Unexpected method ${method}`);
  });
  vi.resetModules();
  vi.doMock("../src/pixcode-agent/pixcodeAgentProcessManager.js", () => ({
    PixCodeAgentProcessManager: class {
      async getClient() {
        return {
          request,
          transportKind: "stdio",
          onNotification: () => ({ dispose() {} }),
          onRequest: () => ({ dispose() {} }),
          onClose: () => ({ dispose() {} }),
        };
      }
      disposeAll() {}
    },
  }));
  const initial = {
    generatedAt: 1,
    providers: [
      {
        providerId: "e2e-primary",
        kind: "anthropic" as const,
        baseURL: "https://primary.example.com",
        models: [{ modelId: "deepseek-v4-flash" }],
      },
    ],
    revision: "sha256:registry-1",
  };
  const changed = {
    generatedAt: 2,
    providers: [
      ...initial.providers,
      {
        providerId: "e2e-alt",
        kind: "anthropic" as const,
        baseURL: "https://alt.example.com",
        models: [{ modelId: "deepseek-v4-pro" }],
      },
    ],
    revision: "sha256:registry-2",
  };
  const providerRegistrySource = createProviderRegistryChangeSource(initial);
  const { createPixCodeAgentService } = await import("../src/pixcode-agent/pixcodeAgentService.js");
  const service = createPixCodeAgentService({
    providerRegistrySource: providerRegistrySource.source,
  });

  await service.createSession({
    workspacePath: "/workspace/app",
    model: { providerId: "e2e-primary", modelId: "deepseek-v4-flash" },
  });
  providerRegistrySource.emit("provider_saved", changed);
  await vi.waitFor(() => {
    expect(request).toHaveBeenCalledWith(
      pixcodeProtocolMethods.workspaceUpdateProviderRegistry,
      expect.objectContaining({
        registry: expect.objectContaining({
          revision: "sha256:registry-2",
          providers: expect.arrayContaining([expect.objectContaining({ providerId: "e2e-alt" })]),
        }),
      }),
      expect.any(Object),
    );
  });
});
```

If TypeScript complains about the inline source type, type the helper as:

```ts
import type { Event } from "@pixcode/rpc";
```

and return the callback as an `Event<ModelProviderRegistryChangedEvent>` using the local event shape already exported by services. Do not weaken the production type.

- [ ] **Step 3: Verify tests fail before implementation**

Run:

```bash
pnpm exec vitest run packages/services/test/pixcodeAgentService.providerRegistry.test.ts
```

Expected before implementation: the new tests fail because `session/create` currently happens before `workspace/updateProviderRegistry`, and registry change does not hot-push full workspace registry.

---

## Phase 2: Implement Agent Apply Waterline and Local Service Synchronizer

**Files:**

- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/server-types.ts`
- Modify: `apps/pixcode-cli/packages/bootstrap/src/pixcode-protocol/workspace-model-catalog.ts`
- Modify: `packages/services/src/pixcode-agent/pixcodeAgentService.ts`

**Interfaces:**

- Consumes: `providerRegistrySource?: PixCodeProviderRegistrySource`.
- Consumes: `PixCodeProtocolClient.request(pixcodeProtocolMethods.workspaceUpdateProviderRegistry, ...)`.
- Produces: agent-side stale snapshot guard plus private helpers that sync complete provider registry to local active CLI clients without touching remote helper code.

- [ ] **Step 1: Add agent-side registry generatedAt waterline**

In `PixCodeProtocolWorkspaceModelCatalogRecord`, add:

```ts
  providerRegistryGeneratedAt?: number;
```

In `workspace/updateProviderRegistry`:

- Log `incomingGeneratedAt` and previous applied `providerRegistryGeneratedAt`.
- Before mutating `catalog.providers`, if `catalog.providerRevision` and `catalog.providerRegistryGeneratedAt` are both present and `params.registry.generatedAt < catalog.providerRegistryGeneratedAt`, return the current catalog as `status: "unchanged"` and do not clear or rewrite providers/secrets.
- If the revision is unchanged, update `providerRegistryGeneratedAt` to `Math.max(current, params.registry.generatedAt)`.
- After a successful registry apply, set `catalog.providerRevision = params.registry.revision` and `catalog.providerRegistryGeneratedAt = params.registry.generatedAt`.
- When legacy `workspace/upsertModelProvider` or `workspace/removeModelProvider` mutates the catalog outside registry snapshots, clear both `providerRevision` and `providerRegistryGeneratedAt`.

Add a Chinese bugfix comment at the stale guard explaining:

```ts
// Bugfix: workspace/updateProviderRegistry may arrive concurrently from session preflight, hot synchronization, remote synchronization and other entrances.
// Revision is that sha256 fingerprints cannot be sorted, so generatedAt is used as the best-effort watermark at the real apply boundary.
// Avoid overwriting the CLI internal catalog back to the old provider collection when an older snapshot arrives later.
```

- [ ] **Step 2: Add workspace sync state**

Near existing maps in `createPixCodeAgentService`, add:

```ts
const providerRegistrySyncByWorkspaceKey = new Map<
  string,
  {
    client: PixCodeProtocolClient;
    generatedAt?: number;
    inFlight?: Promise<void>;
    pending?: {
      includeWorkspaceState: boolean;
      reason: string;
      registry: PixCodeProviderRegistrySnapshot;
    };
    revision?: string;
  }
>();
```

This state is separate from `providerRegistryByWorkspaceKey`. The latter is still used by desktop-attached remote fallback; this new map records whether a concrete protocol client has already received a local registry revision and serializes local delivery. Do not use this service-side map as the stale snapshot correctness boundary; that boundary lives in agent apply code.

- [ ] **Step 3: Clear sync state when a client closes**

Inside `wireClient(... onClose ...)`, where the code already deletes `providerRegistryByWorkspaceKey`, also delete the new sync state:

```ts
providerRegistrySyncByWorkspaceKey.delete(workspaceKey);
```

Add a Chinese comment immediately above or near the new delete:

```ts
// Bugfix: The provider registry is the memory state of the CLI process; after the client is rebuilt, it must be re-pushed even if the app revision has not changed.
```

- [ ] **Step 4: Add private sync helper**

Add `syncProviderRegistrySnapshotToClient(...)` before `resolveRuntimeModelConfig`.

Required behavior:

- Resolve `workspaceKey` with `resolveWorkspaceKey(params.workspace)`.
- Keep one sync state per concrete workspace/client.
- Incoming snapshots older than the current pending/applied `generatedAt` are ignored after awaiting any current in-flight worker.
- Incoming snapshots not older than the current pending/applied `generatedAt` become `pending`; if a worker is already running, callers await that worker.
- The drain worker sends one `workspace/updateProviderRegistry` at a time with the merged `includeWorkspaceState` flag.
- When the worker sees a pending snapshot older than the applied `generatedAt`, it logs and skips it instead of sending stale registry to CLI.
- Only cache `params.registry` into `providerRegistryByWorkspaceKey` and `providerRegistrySyncByWorkspaceKey.revision` when `result.appliedProviderRevision === params.registry.revision`. If agent ignored this request as stale and returned a different applied revision, do not cache the stale input.

This helper is a delivery/cache optimization and a session preflight. It is not the final stale snapshot correctness guard.

- [ ] **Step 5: Add local-only ensure helper**

Add:

```ts
async function ensureLocalProviderRegistrySynced(params: {
  client: PixCodeProtocolClient;
  includeWorkspaceState?: boolean;
  reason: string;
  workspace: PixCodeAgentWorkspaceTarget;
}): Promise<void> {
  if (!providerRegistrySource) {
    return;
  }
  const registry = await providerRegistrySource.getProviderRegistrySnapshot();
  // Bugfix: The local desktop CLI does not read the app provider store; before session create/resume/read
  // The complete registry must be injected first, otherwise the subagent profile referencing an unselected provider will be provider_not_found.
  await syncProviderRegistrySnapshotToClient({
    client: params.client,
    includeWorkspaceState: params.includeWorkspaceState,
    registry,
    reason: params.reason,
    workspace: params.workspace,
  });
}
```

This helper must return immediately when `providerRegistrySource` is absent or the target is a desktop-attached remote workspace. That keeps desktop-attached remote behavior on the existing remote sync path.

- [ ] **Step 6: Guard public updateProviderRegistry cache**

In `async updateProviderRegistry(params)`, keep the direct protocol request so the method still returns the protocol result to the caller. After the response, only update local pushed-registry cache when the agent actually applied this input revision.

Low-risk implementation:

```ts
const result = await client.request(
  pixcodeProtocolMethods.workspaceUpdateProviderRegistry,
  {
    workspace: buildWorkspaceRef(params),
    registry: params.registry,
    ...(typeof params.includeWorkspaceState === "boolean"
      ? { includeWorkspaceState: params.includeWorkspaceState }
      : {}),
  },
  pixcodeWorkspaceUpdateProviderRegistryResultSchema,
);
if (result.appliedProviderRevision === params.registry.revision) {
  providerRegistryByWorkspaceKey.set(resolveWorkspaceKey(params), params.registry);
  providerRegistrySyncByWorkspaceKey.set(resolveWorkspaceKey(params), {
    client,
    revision: params.registry.revision,
  });
}
```

Do not change this method's external contract.

---

## Phase 3: Wire Local Sync Into Session Read/Create/Resume

**Files:**

- Modify: `packages/services/src/pixcode-agent/pixcodeAgentService.ts`

**Interfaces:**

- Consumes: `ensureLocalProviderRegistrySynced(...)`.
- Produces: local CLI has full provider registry before session creation, session resume, session read, and workspace state reads.

- [ ] **Step 1: Sync before session/create**

In `createSession`, after:

```ts
const client = await getClient(params);
```

add:

```ts
await ensureLocalProviderRegistrySynced({
  client,
  reason: "session_create",
  workspace: params,
});
```

Keep this before `resolveRuntimeModelConfig(...)` so `session/create` and runtime model fallback both see a CLI workspace whose catalog has already been updated.

- [ ] **Step 2: Sync before session/resume**

In `resumeSession`, after `const client = await getClient(params);`, add:

```ts
await ensureLocalProviderRegistrySynced({
  client,
  reason: "session_resume",
  workspace: params,
});
```

Keep `allowDefaultModelForSession: false` unchanged. The registry sync must not make old sessions silently fall back to a different current workspace model.

- [ ] **Step 3: Sync before readSession and readWorkspaceState**

In `readSession`, after `const client = await getClient(params);`, add:

```ts
await ensureLocalProviderRegistrySynced({
  client,
  reason: "session_read",
  workspace: params,
});
```

In `readWorkspaceState`, after `const client = await getClient(params);`, add:

```ts
await ensureLocalProviderRegistrySynced({
  client,
  includeWorkspaceState: false,
  reason: "workspace_read_state",
  workspace: params,
});
```

Do not add this to `respondProviderRuntimeHeaders`. Do not add a blanket sync to every `sendPrompt`.

- [ ] **Step 4: Run service tests**

Run:

```bash
pnpm exec vitest run packages/services/test/pixcodeAgentService.providerRegistry.test.ts
```

Expected: PASS.

---

## Phase 4: Hot Push Local Provider Registry Changes

**Files:**

- Modify: `packages/services/src/pixcode-agent/pixcodeAgentService.ts`
- Test: `packages/services/test/pixcodeAgentService.providerRegistry.test.ts`

**Interfaces:**

- Consumes: `providerRegistrySource.onDidChangeProviderRegistry`.
- Produces: active local workspace clients receive full registry updates when provider config changes.

- [ ] **Step 1: Extract existing runtimeModel event work into an async function**

Replace the current inline event body with a call:

```ts
let providerRegistrySubscription = providerRegistrySource?.onDidChangeProviderRegistry?.(
  (event) => {
    void handleProviderRegistryChanged(event).catch((error) => {
      console.warn(
        formatLogPrefix("pixcode-agent", process.pid),
        "provider registry hot sync failed",
        { message: error instanceof Error ? error.message : String(error) },
      );
    });
  },
);
```

- [ ] **Step 2: Implement `handleProviderRegistryChanged`**

Add this function near the subscription:

```ts
async function handleProviderRegistryChanged(event: ModelProviderRegistryChangedEvent) {
  if (providerRegistrySource) {
    await Promise.all(
      Array.from(activeClientsByWorkspaceKey.entries()).map(async ([workspaceKey, active]) => {
        await syncProviderRegistrySnapshotToClient({
          client: active.client,
          registry: event.snapshot,
          reason: event.reason,
          workspace: active.workspace,
        });
        logger.info(
          undefined,
          "provider registry changes have been pushed to the local active workspace",
          {
            providerCount: event.snapshot.providers.length,
            reason: event.reason,
            revision: event.snapshot.revision,
            workspaceKey,
            workspacePath: active.workspace.workspacePath,
          },
        );
      }),
    );
  }

  for (const [key, previousRuntimeModel] of runtimeModelConfigBySessionKey) {
    const target = runtimeModelSessionTargetByKey.get(key);
    if (!target) {
      continue;
    }
    const active = activeClientsByWorkspaceKey.get(resolveWorkspaceKey(target));
    if (!active) {
      continue;
    }
    const runtimeModel = createRuntimeModelConfig({
      model: previousRuntimeModel.model,
      providerRegistry: event.snapshot,
      thoughtLevel: previousRuntimeModel.thoughtLevel,
    });
    if (!runtimeModel || runtimeModel.revision === previousRuntimeModel.revision) {
      continue;
    }
    await updateRuntimeModelConfigOnClient({ ...target, runtimeModel }, active.client);
  }
}
```

If `ModelProviderRegistryChangedEvent` is not imported in this file, import it from the existing model-provider type source instead of using `any`.

- [ ] **Step 3: Keep failure isolation**

If one workspace fails to update, it should not prevent other active workspaces from receiving the new registry. If the direct `Promise.all` in Step 2 is too brittle for existing conventions, use:

```ts
await Promise.allSettled(
  Array.from(activeClientsByWorkspaceKey.entries()).map(async ([workspaceKey, active]) => {
    try {
      await syncProviderRegistrySnapshotToClient({
        client: active.client,
        registry: event.snapshot,
        reason: event.reason,
        workspace: active.workspace,
      });
    } catch (error) {
      logger.warn(undefined, "Provider registry changes failed to be pushed to active workspace", {
        message: error instanceof Error ? error.message : String(error),
        reason: event.reason,
        revision: event.snapshot.revision,
        workspaceKey,
        workspacePath: active.workspace.workspacePath,
      });
      throw error;
    }
  }),
);
```

Pick one style and keep tests aligned. Prefer `Promise.allSettled` if the product expectation is "Failure to synchronize one workspace will not affect other workspaces".

- [ ] **Step 4: Run focused tests again**

Run:

```bash
pnpm exec vitest run packages/services/test/pixcodeAgentService.providerRegistry.test.ts
```

Expected: PASS.

---

## Phase 5: Remote Workspace Guard

**Files:**

- Read/Guard: `packages/ui/src/lib/remoteWorkspaceProviderSync.ts`
- Read/Guard: `packages/ui/test/remoteWorkspaceProviderSync.test.ts`
- Read/Guard: `packages/ui/test/pixcodeSessionPromptControl.test.ts`
- Read/Guard: `packages/ui/src/lib/pixcodeSessionPromptControl.ts`

**Interfaces:**

- Consumes: existing remote provider registry preflight.
- Produces: evidence that remote subagent users remain covered and remote helper semantics were not changed.

- [ ] **Step 1: Do not modify remote sync implementation**

Keep these exports and their behavior unchanged:

```ts
syncAppGlobalStateToRemoteWorkspace(...)
syncWorkspaceModelProvidersToAgent(...)
syncWorkspaceModelProvidersToRemote(...)
```

Remote workspace remains responsible for receiving full app provider registry from desktop host before prepare/create/resume/send. This is still required because remote host does not have local `providerRegistrySource`.

- [ ] **Step 2: Run remote sync tests**

Run:

```bash
pnpm exec vitest run packages/ui/test/remoteWorkspaceProviderSync.test.ts
```

Expected: PASS.

- [ ] **Step 3: Run prompt-control preflight ordering tests**

Run:

```bash
pnpm exec vitest run packages/ui/test/pixcodeSessionPromptControl.test.ts
```

Expected: PASS, including tests that verify remote/replayable create/resume/send call `syncAppGlobalStateBeforeRemoteSession` before agent commands.

- [ ] **Step 4: Inspect changed files**

Run:

```bash
git diff -- packages/ui/src/lib/remoteWorkspaceProviderSync.ts packages/ui/src/lib/pixcodeSessionPromptControl.ts
```

Expected:

```text
no diff for packages/ui/src/lib/remoteWorkspaceProviderSync.ts
```

If remote helper changed, stop and explain why the change is necessary before continuing.

---

## Phase 6: E2E Acceptance

**Files:**

- Test: `packages/desktop/test/e2e/conversation-session/subagents/conversation-session-subagent-provider-registry-cold-start.test.ts`
- Fixture: `packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-subagent-provider-registry-cold-start.json`
- Modify after green: `docs/testing/conversation-session-e2e-coverage-matrix.md`

**Interfaces:**

- Consumes: local service provider registry preflight.
- Produces: provider-visible child subagent request using alternate provider model.

- [ ] **Step 1: Re-run fixture check**

Run:

```bash
pnpm --filter @pixcode/desktop e2e:fixture:check -- --spec ./test/e2e/conversation-session/subagents/conversation-session-subagent-provider-registry-cold-start.test.ts
```

Expected: PASS with the known title fixture warning.

- [ ] **Step 2: Run case-local replay**

Run:

```bash
PIXCODE_DESKTOP_AGENT_BUILD_MODE=pnpm \
E2E_PROVIDER_REPLAY_FIXTURE_PATH=packages/desktop/test/e2e/fixtures/upstream/common.json,packages/desktop/test/e2e/fixtures/upstream/conversation-session/conversation-session-subagent-provider-registry-cold-start.json \
pnpm --filter @pixcode/desktop exec wdio run wdio.conf.ts --spec './test/e2e/conversation-session/subagents/conversation-session-subagent-provider-registry-cold-start.test.ts'
```

Expected after fix: PASS.

Acceptance evidence:

```text
child subagent request model = deepseek-v4-pro
parent continuation request model = deepseek-v4-flash
Agent tool block status = completed
session state = idle
queueCount = 0
```

- [ ] **Step 3: If E2E still fails, inspect runtime evidence**

Run:

```bash
rg "workspace/updateProviderRegistry|provider_not_found|e2e-deepseek-alt|deepseek-v4-pro" \
  packages/desktop/.e2e-home/.pixcode/cli/log \
  packages/desktop/.e2e-artifacts
```

Expected after fix:

```text
workspace/updateProviderRegistry appears before child subagent request
no provider_not_found for e2e-deepseek-alt
```

- [ ] **Step 4: Update matrix only after E2E is green**

In `docs/testing/conversation-session-e2e-coverage-matrix.md`, change I14 from:

```markdown
| I14 | failing | SR | Official E2E reproduces the current defect: the CLI only has primary runtime/config during cold start, and the subagent profile is bound to the alternate provider; the current implementation does not capture the alternate child request, and it should eventually be idle after repair |
```

to:

```markdown
| I14 | covered | SR | During cold start, the CLI only has the primary runtime/config, and the subagent profile is bound to the alternate provider; the child subagent requests to use the alternate provider and finally becomes idle |
```

Do not mark `covered` before the replay passes.

---

## Phase 7: Repository Gates And Commit

**Files:**

- Existing changed files only.

**Interfaces:**

- Consumes: passing unit tests and E2E.
- Produces: a Conventional Commit containing only this bugfix and doc status update.

- [ ] **Step 1: Run required gates**

Run:

```bash
pnpm --filter @pixcode/desktop typecheck:e2e
pnpm typecheck
pnpm lint
git diff --check
```

Expected:

```text
typecheck:e2e exits 0
typecheck exits 0
lint exits 0
git diff --check exits 0
```

If lint exits 0 with warnings, record the warning count and verify no warning was introduced by this fix.

- [ ] **Step 2: Check staged surface**

Run:

```bash
git status --short
git diff --stat
```

Expected changed files:

```text
packages/services/src/pixcode-agent/pixcodeAgentService.ts
packages/services/test/pixcodeAgentService.providerRegistry.test.ts
docs/testing/conversation-session-e2e-coverage-matrix.md
```

`packages/ui/src/lib/remoteWorkspaceProviderSync.ts` should not appear unless a separate approved remote fix was added.

- [ ] **Step 3: Commit**

Run:

```bash
git add \
  packages/services/src/pixcode-agent/pixcodeAgentService.ts \
  packages/services/test/pixcodeAgentService.providerRegistry.test.ts \
  docs/testing/conversation-session-e2e-coverage-matrix.md
git commit -m "fix(desktop): sync provider registry before local agent sessions"
```

Omit `docs/testing/conversation-session-e2e-coverage-matrix.md` from `git add` if E2E is still red and I14 remains `failing`.

---

## Final Checklist

- [ ] Local desktop session create/resume/read/readWorkspaceState sync complete provider registry before CLI session operations.
- [ ] Provider config changes hot-push complete registry to active local workspace clients.
- [ ] Remote workspace provider registry sync implementation remains unchanged.
- [ ] Remote preflight tests still pass.
- [ ] Runtime headers path does not trigger workspace registry hot-sync.
- [ ] `Agent` tool schema and provider-visible request shape are unchanged.
- [ ] Formal E2E captures child subagent request model `deepseek-v4-pro`.
- [ ] I14 is marked `covered` only after E2E passes.
- [ ] Required typecheck/lint/diff gates pass.

## Rollback Plan

If local provider registry sync introduces startup latency or repeated protocol calls:

1. Revert only `packages/services/src/pixcode-agent/pixcodeAgentService.ts`.
2. Keep the failing E2E and tests as evidence.
3. Re-run `packages/services/test/pixcodeAgentService.providerRegistry.test.ts` to confirm the red local sync expectation returns.
4. Reconsider a narrower public `workspace/prepareProviderRegistry` protocol call, but keep remote helper untouched unless remote evidence requires a separate fix.
