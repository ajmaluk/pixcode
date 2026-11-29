# Dynamic Mid-conversation System Projection implementation plan

> **Execution Constraints:** When implementing this plan, advance according to Phase. After each Phase is completed, you must first run unit tests, do code reviews, generate prompt-trajectory/provider-visible evidence, and then wait for user confirmation before entering the next Phase. Do not automatically submit commits unless explicitly requested by the user.

**Goal:** Based on the current model/provider capabilities, dynamically decide whether the final projection of the runtime system-reminder attachment is mid-conversation `role: "system"` or legacy `role: "user"` + `<system-reminder>` wrapper.

**Core architecture:** All reminder producers continue to produce source-aware runtime attachment entries and do not fork at the producer. Add a new general capability resolver, construct the complete decision context from the current `ModelRef` and resolved `ModelConnectionInfo`, and then return `useMidConversationSystem` boolean. The final provider request builder only consumes this boolean; if MCS is closed, the legacy user system-reminder shape is restored, and the legacy attachment-like reminder bubble-up sorting is restored.

**Technology stack:** TypeScript, Vitest, `@pixcode/contracts`, `@pixcode/core`, prompt-trajectory, model-io trajectory converter.

## Global constraints

- By default, static/user configuration switches are not added; when CLI override is not explicitly passed, whether to enable MCS must be dynamically calculated by the runtime provider/model environment.
- CLI can set runtime override through the single-run parameter `--force-mcs` in the `--prompt`, `--target` or `tui` runtime path; other commands must report an error to avoid users mistakenly thinking that non-runtime prompt commands such as `app-server` / `doctor` / `plugins` will inherit this switch. This override only skips the fast-supported model / baseURL host gate, and does not skip `providerKind === "anthropic"`, connection resolve, source/position projection constraints; non-Anthropic providers must still turn off MCS to avoid projecting incompatible provider requests into mid-history `role: "system"`.
- The capability judgment function must receive the complete context instead of just `baseURL` and `providerKind`. Subsequently, it is necessary to be able to read the current model name, provider id, provider type, provider URL, role, source, variant, request source and other information in the same function.
- Enabling conditions: `providerKind` of resolved connection must first be `anthropic`; under this premise, if the current model name hits fast-supported model lookup (currently only covering the `claude-opus-4-8` boundary complete fragment of Opus 4.8), MCS will be enabled directly; other Anthropic models, including `glm-5.2` / `GLM-5.2` Other case variations still require `baseURL` to hit the MCS allowlist. Here we do not rely on baseURL to determine fast-supported model, only based on the model name string.
- Do not add or modify any provider header / Anthropic beta header in this plan.
- producer does not fork: `skills_listing`, `todo_reminder`, `output_style`, `prompt_attachment`, etc. still only produce source-aware attachment entries.
- The capability helper can receive the complete `ModelConnectionInfo`, but it may contain sensitive fields such as `apiKey` and `headers`; these sensitive fields such as log, snapshot and persist are prohibited, and the decision context returned to the caller must remove `apiKey` / `headers`.
- When MCS is turned off, MCS-capable attachments must render as legacy `role: "user"` + `<system-reminder>` and participate in legacy attachment-like bubble-up ordering.
- request-level `context_prefix`, real user input, tool-result warning, goal verification auxiliary prompt do not enter MCS.
- The acceptance interface only looks at the provider-visible request body that is finally sent to the model provider.

## Current code facts

- provider-visible projection bounds in `buildProviderRequestMessages(...)` in `apps/pixcode-cli/packages/core/src/runtime/helpers/provider-request-messages.ts`.
- The current implementation calls `projectMidConversationSystemEntries(...)` by default, with no provider capability input.
- The source static classification is in `apps/pixcode-cli/packages/core/src/system-reminder/source.ts`, and the entry is `isMidConversationSystemSource(...)`.
- legacy render logic already exists: runtime attachment entries not consumed by MCS projector will become `role: "user"` + `wrapSystemReminderForSource(...)` through `renderProjectedEntryToModelMessage(...)`.
- Currently attachment reorder excludes MCS-capable sources because `isAttachmentLikeUserEntry(...)` returns false for `isMidConversationSystemSource(source)`.
- WebSearch already has a reference provider/baseURL dynamic capability mode:
  - `apps/pixcode-cli/packages/core/src/tool/handlers/websearch-support.ts`
  - `apps/pixcode-cli/packages/contracts/src/tools/websearch.ts`
  - The runtime side obtains the resolved connection through `modelConnectionPort.resolveConnection(this.defaultModelRef)`.

## Target behavior

### MCS ON

Given runtime entries:

```text
user "Summarize this"
attachment prompt_attachment "Called the Read tool..."
assistant ...
attachment todo_reminder "The TodoWrite tool hasn't..."
```

The final provider-visible messages should maintain the MCS shape:

```json
[
  { "role": "user", "content": "Summarize this" },
  { "role": "system", "content": "Called the Read tool..." },
  { "role": "assistant", "content": "..." },
  { "role": "system", "content": "The TodoWrite tool hasn't..." }
]
```

### MCS OFF

The same set of runtime entries should be downgraded to legacy user system-reminder messages; if the attachment-like reminder is originally behind the real user query, it needs to be bubbled in front of the real user query:

```json
[
  {
    "role": "user",
    "content": "<system-reminder>\nCalled the Read tool...\n</system-reminder>"
  },
  { "role": "user", "content": "Summarize this" },
  { "role": "assistant", "content": "..." },
  {
    "role": "user",
    "content": "<system-reminder>\nThe TodoWrite tool hasn't...\n</system-reminder>"
  }
]
```

The specific position after the assistant/tool-result boundary continues to follow the existing bubble-stop rules of `reorderAttachmentLikeEntries(...)`.

## File Responsibilities

| document                                                                                    | Responsibilities                                                                            |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `apps/pixcode-cli/packages/contracts/src/model/mid-conversation-system.ts` | MCS baseURL allowlist and fast-supported model lookup pure functions.                   |
| `apps/pixcode-cli/packages/contracts/src/model/index.ts` | Export MCS baseURL/fast-supported model helper.                               |
| `apps/pixcode-cli/packages/contracts/tests/mid-conversation-system.test.ts` | Override allowlisted / denied baseURL parsing and fast-supported model judgment.            |
| `apps/pixcode-cli/packages/core/src/runtime/helpers/mid-conversation-system.ts` | Construct the complete MCS capability context and return the capability decision.                   |
| `apps/pixcode-cli/packages/core/src/runtime/helpers/provider-request-messages.ts` | Consume `useMidConversationSystem`, switch MCS projection and legacy reorder.        |
| `apps/pixcode-cli/packages/core/src/runtime/helpers/runtime-provider-request-messages.ts` | Runtime packaging layer: parse capability, and then call provider request builder.              |
| `apps/pixcode-cli/packages/cli/src/run.ts` | Parse and verify `--force-mcs`, only allow `--prompt` / `--target` / `tui` runtime paths. |
| `apps/pixcode-cli/packages/cli/src/prompt-command.ts` | headless prompt runtimeConfig writes MCS force override.                        |
| `apps/pixcode-cli/packages/cli/src/tui-command.ts` / `tui-prompt-handler.ts` | TUI runtimeConfig writes MCS force override.                                    |
| `apps/pixcode-cli/packages/core/src/runtime/methods/turn-loop.ts` | main turn requests the use of the runtime wrapper.                                            |
| `apps/pixcode-cli/packages/core/src/runtime/methods/compact.ts` | compact sizing using runtime wrapper.                                           |
| `apps/pixcode-cli/packages/core/src/runtime/methods/compact-active.ts` | compact summary/token accounting uses the same capability decision.               |
| `apps/pixcode-cli/packages/core/src/runtime/methods/compact-active-helpers.ts` | compact summary request builder Receives `useMidConversationSystem`.               |
| `apps/pixcode-cli/packages/core/src/runtime/helpers/compact.ts` | runtime-entry token estimation/microcompact accepts `useMidConversationSystem`. |
| `apps/pixcode-cli/packages/core/src/runtime/methods/target-completion-verification.ts` | target verification requests the use of the runtime wrapper.                                  |
| `apps/pixcode-cli/packages/core/tests/provider-request-messages.test.ts` | Override MCS to turn on/off the projected shape.                                                  |
| `apps/pixcode-cli/packages/core/tests/runtime-mcs-capability.test.ts` | Covers the capability judgment of the complete model/provider context.                            |
| `apps/pixcode-cli/tools/prompt-trajectory/testcases/` | E2E fixture for validating provider-visible shape.                                  |

## Phase 0: Baseline confirmation

**Goal:** Confirm current code paths and test baselines before implementation.

**User confirmation point:** Pause after completion and wait for user confirmation before entering Phase 1.

### Checklist

- [ ] Confirm current branch and worktree status.
- [ ] Confirm that `provider-request-messages.ts` currently enables MCS unconditionally.
- [ ] Confirm that there is currently no first-class disabled MCS path.
- [ ] Run focused baseline tests.

### Steps

1. Check git status:

```bash
git status --short --branch
```

Expectation: There are no extraneous dirty files on the target MCS working branch.

2. Run a baseline test:

```bash
pnpm --filter @pixcode/core exec vitest run tests/provider-request-messages.test.ts tests/prompt-attachments.test.ts tests/runtime-reminders.test.ts
```

Expectation: All passed before implementation. If it fails, check first and do not enter implementation.

## Phase 1: Added general MCS Capability Utility

**Goal:** Add dynamic capability judgment. It refers to the provider/baseURL pattern of WebSearch, but is designed to receive the complete model/provider context to avoid changing the projection layer again when a model-specific gate is added later.

**User confirmation point:** Pause after single test and review are completed.

### Task 1.1: contracts layer baseURL / fast-supported model lookup helper

**document:**

- Added: `apps/pixcode-cli/packages/contracts/src/model/mid-conversation-system.ts`
- Modified: `apps/pixcode-cli/packages/contracts/src/model/index.ts`
- Test: `apps/pixcode-cli/packages/contracts/tests/mid-conversation-system.test.ts`

**Output interface:**

```ts
export function isMidConversationSystemCapableBaseURL(
  baseURL: string | undefined,
): boolean;

export function isFastSupportedModel(modelId: string | undefined): boolean;
```

**test:**

```ts
import { describe, expect, it } from "vitest";
import {
  isFastSupportedModel,
  isMidConversationSystemCapableBaseURL,
} from "../src/model/mid-conversation-system.js";

describe("isMidConversationSystemCapableBaseURL", () => {
  it.each([
    "https://account-provider.cn/api/anthropic",
    "https://api.anthropic.com/api/anthropic",
    "https://api.anthropic.com/api/anthropic",
    "https://z.ai/api/anthropic",
    "https://api.z.ai/api/anthropic",
    "https://deepseek.com/anthropic",
    "https://api.deepseek.com/anthropic",
    "https://z.ai/api/anthropic",
    "https://pixcode.uthakkan.in/api/anthropic",
    "api.z.ai/api/anthropic",
  ])("allows %s", (baseURL) => {
    expect(isMidConversationSystemCapableBaseURL(baseURL)).toBe(true);
  });

  it.each([
    undefined,
    "",
    "https://provider.example/anthropic",
    "https://account-provider.cn.example/anthropic",
    "https://z.ai.example/anthropic",
    "https://deepseek.com.example/anthropic",
    "https://z.ai.example/anthropic",
    "https://example.com/anthropic?redirect=https://api.z.ai",
  ])("rejects %s", (baseURL) => {
    expect(isMidConversationSystemCapableBaseURL(baseURL)).toBe(false);
  });
});

describe("isFastSupportedModel", () => {
  it.each([
    "claude-opus-4-8",
    " claude-opus-4-8 ",
    "CLAUDE-OPUS-4-8",
    "anthropic.claude-opus-4-8",
    "us.anthropic.claude-opus-4-8",
    "bedrock/us.anthropic.claude-opus-4-8",
    "claude-opus-4-8-cc[1m]",
    " claude-opus-4-8-cc[1m] ",
    "claude-opus-4-8-cc",
    "claude-opus-4-8[1m]",
    "claude-opus-4-8-preview",
    "claude-opus-4-8-latest",
  ])("matches %s", (modelId) => {
    expect(isFastSupportedModel(modelId)).toBe(true);
  });

  it.each([
    undefined,
    "",
    "claude-opus-4-7",
    "claude-opus-4-80",
    "claude-sonnet-4-8",
    "not-claude-opus-4-8",
    "my_claude-opus-4-8",
    "glm-5.2",
    " GLM-5.2 ",
    "zai/glm-5.2",
    "z.ai/glm-5.2",
    "account-provider/glm-5.2-latest",
    "glm-5.1",
    "glm-5.20",
    "not-glm-5.2",
    "my_glm-5.2",
  ])("rejects %s", (modelId) => {
    expect(isFastSupportedModel(modelId)).toBe(false);
  });
});
```

Run first and confirm failure:

```bash
pnpm --filter @pixcode/contracts exec vitest run tests/mid-conversation-system.test.ts
```

accomplish:

```ts
const MID_CONVERSATION_SYSTEM_CAPABLE_BASE_HOSTS = [
  "account-provider.cn",
  "z.ai",
  "deepseek.com",
  "z.ai",
] as const;

const FAST_SUPPORTED_MODEL_MARKERS = ["claude-opus-4-8"] as const;
const FAST_SUPPORTED_MODEL_PREFIX_BOUNDARIES = new Set([".", "/", ":"]);
const FAST_SUPPORTED_MODEL_SUFFIX_BOUNDARIES = new Set(["-", "[", ".", "/", ":", "@", "_"]);

export function isFastSupportedModel(modelId: string | undefined): boolean {
  const name = modelId?.trim().toLowerCase();
  if (!name) return false;

  return FAST_SUPPORTED_MODEL_MARKERS.some((marker) =>
    modelNameContainsFastSupportedMarker(name, marker),
  );
}

function modelNameContainsFastSupportedMarker(name: string, marker: string): boolean {
  let index = name.indexOf(marker);
  while (index !== -1) {
    const before = index === 0 ? undefined : name[index - 1];
    const afterIndex = index + marker.length;
    const after = afterIndex >= name.length ? undefined : name[afterIndex];

    if (
      (!before || FAST_SUPPORTED_MODEL_PREFIX_BOUNDARIES.has(before)) &&
      (!after || FAST_SUPPORTED_MODEL_SUFFIX_BOUNDARIES.has(after))
    ) {
      return true;
    }

    index = name.indexOf(marker, index + 1);
  }

  return false;
}

export function isMidConversationSystemCapableBaseURL(
  baseURL: string | undefined,
): boolean {
  const host = hostnameFromBaseURL(baseURL);
  if (!host) return false;
  return MID_CONVERSATION_SYSTEM_CAPABLE_BASE_HOSTS.some(
    (allowedHost) => host === allowedHost || host.endsWith(`.${allowedHost}`),
  );
}

function hostnameFromBaseURL(baseURL: string | undefined): string | undefined {
  const trimmed = baseURL?.trim();
  if (!trimmed) return undefined;
  try {
    return new URL(trimmed).hostname.toLowerCase();
  } catch {
    try {
      return new URL(`https://${trimmed}`).hostname.toLowerCase();
    } catch {
      return undefined;
    }
  }
}
```

Add export in `apps/pixcode-cli/packages/contracts/src/model/index.ts`:

```ts
export * from "./mid-conversation-system.js";
```

verify:

```bash
pnpm --filter @pixcode/contracts exec vitest run tests/mid-conversation-system.test.ts
```

### Task 1.2: Core layer complete capability context

**document:**

- Added: `apps/pixcode-cli/packages/core/src/runtime/helpers/mid-conversation-system.ts`
- Modification: `apps/pixcode-cli/packages/core/src/runtime/helpers/index.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-mcs-capability.test.ts`

**Output interface:**

```ts
export interface MidConversationSystemCapabilityContext {
  modelRef: ModelRef;
  connection: ModelConnectionInfo;
}

type SanitizedModelConnectionInfo = Omit<ModelConnectionInfo, "apiKey" | "headers">;

export interface ResolvedMidConversationSystemCapabilityContext {
  baseURL?: string;
  connection: SanitizedModelConnectionInfo;
  modelId: string;
  modelRef: ModelRef;
  providerId: string;
  providerKind: ModelConnectionInfo["providerKind"];
}

export type MidConversationSystemCapabilityReason =
  | "supported"
  | "missing_model_connection_port"
  | "resolve_connection_failed"
  | "unsupported_provider_kind"
  | "unsupported_base_url";

export interface MidConversationSystemCapabilityDecision {
  useMidConversationSystem: boolean;
  reason: MidConversationSystemCapabilityReason;
  context?: ResolvedMidConversationSystemCapabilityContext;
}

export function evaluateMidConversationSystemCapability(
  context: MidConversationSystemCapabilityContext,
): MidConversationSystemCapabilityDecision;

export function resolveMidConversationSystemCapability(input: {
  modelConnectionPort?: ModelConnectionPort;
  modelRef: ModelRef;
}): MidConversationSystemCapabilityDecision;
```

**Key Design:**

- `evaluateMidConversationSystemCapability(...)` receives the full `ModelConnectionInfo`, so you can see:
  - `connection.model.modelId`
  - `connection.providerId`
  - `connection.providerKind`
  - `connection.baseURL`
  - `connection.providerOptions`
  - `modelRef.role`
  - `modelRef.source`
  - `modelRef.variant`
- The initial version only uses `providerKind` + `baseURL` to judge.
- `apiKey` / `headers` can exist in the input `connection`, but are not allowed to be output to logs or traces; the returned decision context only contains the desensitized connection.

**Test focus:**

- allowlisted anthropopic provider returns supported.
- Non-anthropic providers return unsupported.
- unknown baseURL returns unsupported.
- missing `modelConnectionPort` returns disabled decision.
- resolve connection throws an error and returns disabled decision.
- The complete current model/provider information can be read in the decision context.

Test snippet:

```ts
import { describe, expect, it } from "vitest";
import {
  ModelRefSource,
  ModelRole,
  createModelId,
  createModelProviderId,
  type ModelConnectionInfo,
  type ModelConnectionPort,
  type ModelRef,
} from "@pixcode/contracts";
import {
  evaluateMidConversationSystemCapability,
  resolveMidConversationSystemCapability,
} from "../src/runtime/helpers/mid-conversation-system.js";

const modelRef: ModelRef = {
  providerId: createModelProviderId("test"),
  modelId: createModelId("claude-opus-4-20250514"),
  role: ModelRole.Main,
  source: ModelRefSource.Config,
  variant: "first-party",
};

function connection(
  input: Partial<ModelConnectionInfo> = {},
): ModelConnectionInfo {
  return {
    apiKey: "secret-api-key",
    baseURL: "https://api.z.ai/api/anthropic",
    headers: { Authorization: "Bearer secret-token" },
    model: modelRef,
    providerId: "test",
    providerKind: "anthropic",
    ...input,
  } as ModelConnectionInfo;
}

describe("evaluateMidConversationSystemCapability", () => {
  it("enables MCS for anthropic providers on allowlisted baseURL", () => {
    expect(
      evaluateMidConversationSystemCapability({
        modelRef,
        connection: connection(),
      }),
    ).toMatchObject({
      reason: "supported",
      useMidConversationSystem: true,
    });
  });

  it("keeps safe current model/provider context available to the decision function", () => {
    const currentModelRef: ModelRef = {
      providerId: createModelProviderId("anthropic-provider"),
      modelId: createModelId("claude-opus-4-1-20260101"),
      role: ModelRole.Subagent,
      source: ModelRefSource.Session,
      variant: "first-party",
    };
    const currentConnection = connection({
      model: currentModelRef,
      providerId: "anthropic-provider",
      providerOptions: { routing: "first-party" },
    });

    const decision = evaluateMidConversationSystemCapability({
      modelRef: currentModelRef,
      connection: currentConnection,
    });

    expect(decision.useMidConversationSystem).toBe(true);
    if (!decision.context) throw new Error("expected capability context");
    expect(decision.context.modelRef).toBe(currentModelRef);
    expect(decision.context.connection).toEqual({
      baseURL: "https://api.z.ai/api/anthropic",
      model: currentModelRef,
      providerId: "anthropic-provider",
      providerKind: "anthropic",
      providerOptions: { routing: "first-party" },
    });
    expect("apiKey" in decision.context.connection).toBe(false);
    expect("headers" in decision.context.connection).toBe(false);
    expect(decision.context.modelId).toBe("claude-opus-4-1-20260101");
    expect(decision.context.providerId).toBe("anthropic-provider");
    expect(decision.context.providerKind).toBe("anthropic");
    expect(decision.context.baseURL).toBe("https://api.z.ai/api/anthropic");
  });
});
```

verify:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-mcs-capability.test.ts
```

## Phase 2: Make Provider Projection aware of Capability

**Target:** `buildProviderRequestMessages(...)` adds `useMidConversationSystem` parameter. When MCS is turned on, the current role system projection is maintained; when MCS is turned off, legacy user system-reminder is used and legacy bubble-up sorting is restored.

**User confirmation point:** Pause after single test and review are completed.

### Task 2.1: builder parameters and legacy reorder

**document:**

- Modified: `apps/pixcode-cli/packages/core/src/runtime/helpers/provider-request-messages.ts`
- Test: `apps/pixcode-cli/packages/core/tests/provider-request-messages.test.ts`

**Interface changes:**

```ts
export function buildProviderRequestMessages(input: {
  entries: readonly RuntimeMessageEntry[];
  applyCacheControl?: boolean;
  useMidConversationSystem?: boolean;
}): ProviderRequestMessageProjectionResult;
```

**test:**

```ts
it("projects MCS-capable attachments as system messages when MCS is enabled", () => {
  const entries = [
    entry(user("Summarize notes."), "real_user"),
    attachment(
      "prompt_attachment",
      "Called the Read tool with the following input: {}",
    ),
    attachment("output_style", "Terse output style is active."),
  ] satisfies RuntimeMessageEntry[];

  expect(
    buildProviderRequestMessages({
      entries,
      useMidConversationSystem: true,
    }).messages,
  ).toEqual([
    { role: "user", content: "Summarize notes." },
    {
      role: "system",
      content:
        "Called the Read tool with the following input: {}\n\nTerse output style is active.",
    },
  ]);
});

it("renders MCS-capable attachments as legacy user system reminders when MCS is disabled", () => {
  const entries = [
    entry(user("Summarize notes."), "real_user"),
    attachment(
      "prompt_attachment",
      "Called the Read tool with the following input: {}",
    ),
  ] satisfies RuntimeMessageEntry[];

  expect(
    buildProviderRequestMessages({
      entries,
      useMidConversationSystem: false,
    }).messages,
  ).toEqual([
    {
      role: "user",
      content:
        "<system-reminder>\nCalled the Read tool with the following input: {}\n</system-reminder>",
    },
    { role: "user", content: "Summarize notes." },
  ]);
});
```

**Implementation points:**

- Only call `projectMidConversationSystemEntries(...)` when `useMidConversationSystem === true`.
- MCS projector is not called when `useMidConversationSystem !== true`.
- `reorderAttachmentLikeEntries(...)` new parameters:

```ts
interface AttachmentReorderOptions {
  includeMidConversationSystemAttachments: boolean;
}
```

- MCS enabled: `includeMidConversationSystemAttachments: false`.
- MCS is turned off: `includeMidConversationSystemAttachments: true`, allowing the original MCS-capable attachments to return to legacy bubble-up sorting.

verify:

```bash
pnpm --filter @pixcode/core exec vitest run tests/provider-request-messages.test.ts tests/prompt-attachments.test.ts tests/message-history.test.ts
```

## Phase 3: Runtime accesses dynamic capabilities for all request paths

**Goal:** Main turn, compact, microcompact, token estimation, target verification all use the same capability decision to avoid provider-visible shape splitting in different request paths.

**User Confirmation Point:** Pause after focused tests and code review are completed.

### Task 3.1: Added runtime wrapper

**document:**

- Added: `apps/pixcode-cli/packages/core/src/runtime/helpers/runtime-provider-request-messages.ts`
- Modification: `apps/pixcode-cli/packages/core/src/runtime/helpers/index.ts`
- Test: `apps/pixcode-cli/packages/core/tests/runtime-mcs-capability.test.ts`

**Output interface:**

```ts
export function resolveRuntimeMidConversationSystemCapability(
  runtime: Pick<
    AgentRuntimeInternal,
    "defaultModelRef" | "modelConnectionPort"
  >,
): MidConversationSystemCapabilityDecision;

export function buildRuntimeProviderRequestMessages(
  runtime: Pick<
    AgentRuntimeInternal,
    "defaultModelRef" | "modelConnectionPort"
  >,
  input: {
    entries: readonly RuntimeMessageEntry[];
    applyCacheControl?: boolean;
  },
): ProviderRequestMessageProjectionResult;
```

**accomplish:**

```ts
import type { RuntimeMessageEntry } from "../../agent/message-history.js";
import type { AgentRuntimeInternal } from "../internal.js";
import {
  resolveMidConversationSystemCapability,
  type MidConversationSystemCapabilityDecision,
} from "./mid-conversation-system.js";
import {
  buildProviderRequestMessages,
  type ProviderRequestMessageProjectionResult,
} from "./provider-request-messages.js";

export function resolveRuntimeMidConversationSystemCapability(
  runtime: Pick<
    AgentRuntimeInternal,
    "defaultModelRef" | "modelConnectionPort"
  >,
): MidConversationSystemCapabilityDecision {
  return resolveMidConversationSystemCapability({
    modelConnectionPort: runtime.modelConnectionPort,
    modelRef: runtime.defaultModelRef,
  });
}

export function buildRuntimeProviderRequestMessages(
  runtime: Pick<
    AgentRuntimeInternal,
    "defaultModelRef" | "modelConnectionPort"
  >,
  input: {
    entries: readonly RuntimeMessageEntry[];
    applyCacheControl?: boolean;
  },
): ProviderRequestMessageProjectionResult {
  const decision = resolveRuntimeMidConversationSystemCapability(runtime);
  return buildProviderRequestMessages({
    ...input,
    useMidConversationSystem: decision.useMidConversationSystem,
  });
}
```

**Test focus:**

- Under allowlisted anthropic connection, `output_style` attachment is projected to `role: "system"`.
- Under non-anthropic connection, `output_style` attachment is projected to legacy user `<system-reminder>` and bubbled in front of the real user.

verify:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-mcs-capability.test.ts tests/provider-request-messages.test.ts
```

### Task 3.2: Replace runtime call sites

**document:**

- Modified: `apps/pixcode-cli/packages/core/src/runtime/methods/turn-loop.ts`
- Modified: `apps/pixcode-cli/packages/core/src/runtime/methods/compact.ts`
- Modified: `apps/pixcode-cli/packages/core/src/runtime/methods/compact-active.ts`
- Modified: `apps/pixcode-cli/packages/core/src/runtime/methods/compact-active-helpers.ts`
- Modified: `apps/pixcode-cli/packages/core/src/runtime/helpers/compact.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/target-completion-verification.ts`
- If there is an independent microcompact runtime method in the current code, modify the corresponding file synchronously.

**main turn:**

```ts
const providerProjection = buildRuntimeProviderRequestMessages(this, {
  entries: this.messageHistory.toRuntimeEntries(),
  applyCacheControl: true,
});
```

**compact sizing:**

```ts
const activeMessages = buildRuntimeProviderRequestMessages(this, {
  entries: this.messageHistory.toRuntimeEntries(),
  applyCacheControl: false,
}).messages;
```

**compact summary：**

```ts
const useMidConversationSystem =
  resolveRuntimeMidConversationSystemCapability(this).useMidConversationSystem;
```

Then pass in `useMidConversationSystem`:

```ts
estimateRuntimeEntryTokens(activeEntries, { useMidConversationSystem });
buildCompactSummaryRequestMessages(entriesForSummary, compactPrompt, {
  useMidConversationSystem,
});
estimateRuntimeEntryTokens(postCompactEntries, { useMidConversationSystem });
```

**microcompact:**

```ts
const useMidConversationSystem =
  resolveRuntimeMidConversationSystemCapability(this).useMidConversationSystem;
```

Then pass in `maybeLocalMicrocompactRuntimeEntries(...)`.

**target verification：**

```ts
const projection = buildRuntimeProviderRequestMessages(this, {
  entries,
  applyCacheControl: false,
});
```

verify:

```bash
pnpm --filter @pixcode/core exec vitest run tests/runtime-tool-loop.test.ts tests/runtime-compact.test.ts tests/microcompact.test.ts tests/provider-request-messages.test.ts tests/runtime-mcs-capability.test.ts
```

## Phase 4: Prompt-trajectory E2E verification

**Goal:** Use real provider-visible trajectory to prove that the same session/request will get the correct shape under different provider capabilities.

**User confirmation point:** After generating the E2E product, it is paused for user review.

### Checklist

- [ ] Prepare a fixture containing a real user prompt.
- [ ] fixture triggers at least one text file prompt attachment.
- [ ] The fixture triggers at least one runtime reminder, such as `output_style` or `todo_reminder`.
- [ ] Under allowlisted anthropic provider, verify reminder is `role: "system"`.
- [ ] Under unsupported provider, verify that the reminder is user `<system-reminder>`, and the attachment-like reminder bubble is in front of the real user.
- [ ] Output the product to `apps/pixcode-cli/out/` for review.

### Order

First build:

```bash
pnpm --filter @pixcode/contracts build
pnpm --filter @pixcode/core build
```

MCS-capable provider expected snippet:

```json
[
  { "role": "user", "content": "..." },
  { "role": "system", "content": "Called the Read tool..." }
]
```

unsupported provider expected fragment:

```json
[
  {
    "role": "user",
    "content": "<system-reminder>\nCalled the Read tool..."
  },
  { "role": "user", "content": "..." }
]
```

## Phase 5: Documentation, Worklog, final verification

**Goal:** Update MCS plan status and worklog, and complete final engineering verification.

### Checklist

- [x] Update related MCS plan status to indicate that it is currently a dynamic capability gate.
- [x] Updated `apps/pixcode-cli/worklogs/trajectory-align-log.md` to aggregate daily records of briefs, core change ideas, and effective scope.
- [x] Confirm that sensitive connection fields are not output.
- [x] Confirm that there is no producer layer fork.
- [x] Confirm disabled path has restored legacy bubble-up ordering.
- [x] Confirm enabled path maintains current MCS projection.

### Phase 5 execution record (2026-06-24)

- MCS plan documentation updated to dynamic capability gate caliber: MCS enabled path remains `role: "system"`; MCS disabled path falls back to legacy user `<system-reminder>`, and restores attachment-like bubble-up.
- Capability judgment only reads `ModelRef` and resolved `ModelConnectionInfo` in runtime wrapper/helper; provider request builder does not read provider/model information and only consumes `useMidConversationSystem` boolean.
- 2026-07-09 follow-up: Added CLI-only `--force-mcs` runtime override, which is used to force Anthropic provider to bypass the model/baseURL allowlist. This switch only allows `--prompt` / `--target` / `tui` runtime paths, does not drop persistent configuration, and does not affect the default automatic judgment; non-Anthropic providers still turn off MCS.
- The producer layer continues to only produce source-aware runtime attachment entries, without forking by provider.
- Sensitive connection field check: The new helper does not record, persist, or output `apiKey` / `headers`, and `decision.context.connection` will remove these two fields before returning.
- Prompt-trajectory evidence: `apps/pixcode-cli/out/mcs-dynamic-capability/enabled` versus `apps/pixcode-cli/out/mcs-dynamic-capability/disabled`. The reminder of the enabled case is mid-history `role: "system"`; the reminder of the disabled case is legacy user `<system-reminder>` and is located before the real user prompt.
- Verification: focused Vitest and `pnpm typecheck` passed; `pnpm lint` was executed, but was blocked by the existing max-lines / unused lint items in the warehouse, and the lint error of the newly added MCS helper file was not found.

### Final verification command

```bash
pnpm --filter @pixcode/contracts exec vitest run tests/mid-conversation-system.test.ts
pnpm --filter @pixcode/core exec vitest run tests/runtime-mcs-capability.test.ts tests/provider-request-messages.test.ts tests/prompt-attachments.test.ts tests/runtime-reminders.test.ts
pnpm typecheck
pnpm lint
```

For example, if `pnpm typecheck` or `pnpm lint` fails due to existing problems in the warehouse, a clear distinction needs to be made in the delivery instructions: problems introduced by this change vs. existing problems.

## Risk and Protection

| risk                                                    | protection                                                                               |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Provider capability judgment is scattered across multiple call sites | Only runtime wrapper is allowed to call capability resolver, and provider builder only receives boolean. |
| The subsequent model-specific gate needs to be refactored | The capability resolver receives the complete context, including `ModelRef` and `ModelConnectionInfo`.   |
| MCS disabled hour provider-visible shape and legacy inconsistent | `includeMidConversationSystemAttachments: true` recover legacy bubble-up.            |
| `apiKey` / `headers` leaked to logs or traces | decision can hold context, but any logging/snapshot must not output the full connection.     |
| compact/microcompact and main turn shape split | All request paths share `resolveRuntimeMidConversationSystemCapability(...)`.      |

## Self-check list

- [x] MCS enable conditions are only defined in capability resolver.
- [x] `buildProviderRequestMessages(...)` does not read provider/model information.
- [x] The producer does not change the entry generation method according to the provider.
- [x] enabled path provider-visible output role system.
- [x] disabled path provider-visible output user `<system-reminder>`.
- [x] disabled path restores attachment bubble-up.
- [x] prompt-trajectory can see the difference in shape between the two provider capabilities.
- [x] No automatic commit.
