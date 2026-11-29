# AnalyzeImage Client Wrapper Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers: subagent-driven-development (recommended) or superpowers: executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** New PixCode client-side `AnalyzeImage` Tools, internal request via separate model only provider-native `analyze_image` Tools to avoid provider spontaneous output `analyze_image` Transcript is mistook as normal PixCode Tool implementation.

**Architecture:** Open tool surfaces are exposed only `AnalyzeImage` No, no, no. provider-native `analyze_image` Exposure to Lord turn. `AnalyzeImage` Handler repeats the existing photo reading/compression capability and sends local pictures and user problems to `querySource: "analyze_image_tool"` (b) Internal flow model requests; The only tool that you're asking for is the name of the tool. `analyze_image` , and then project function tools into provider-native `analyze_image`. Unrequested in main turn `server_tool_use analyze_image` Still isolated, without access to Bash or any local tools.

**Tech Stack:** TypeScript, Zod, Vercel AI SDK v6,`@pixcode/contracts`,`@pixcode/core` Tool runtime, Vitast, existing model-io/fake-fetch Validation link.

---

## Design boundaries

- `AnalyzeImage` Yes. PixCode client-side built-in Tool, model with visible name: `AnalyzeImage`.
- `analyze_image` Yes. provider-native name of server tool, only allowed to appear `AnalyzeImage` Internal side request.
- v1 Enter a visible local image path: `image_path` and optional `prompt`. Do not achieve the hidden image selection "Automated guess of current picture from history" in v1, avoiding propt attack, Read image result, MCP Three sources are mixed.
- Picture Read-Appendix `apps/pixcode-cli/packages/core/src/tool/handlers/read-image.ts` It's... `inferImageMimeFromPath()` and `readImageFile()`, inherits the current cross-platform file reading, size limits, compression and incorrect syntax.
- enabled Logical Alignment `WebSearch`: content only for the projectr condition `providerKind === "anthropic"` and baseURL The main tool pool is exposed only when you hit an allowlist. `AnalyzeImage`.
- provider-visible The acceptance face is final. HTTP No, request body, not center. `ModelToolContract`:
  - Lord turn `request.body.tools` Organisation `AnalyzeImage` Function tool, does not contain provider-native `analyze_image`.
  - `querySource: "analyze_image_tool"` Internal requests `request.body.tools` Include only `{"type":"analyze_image","name":"analyze_image"}`.
  - main unauthorised output `server_tool_use analyze_image` Do not create enforceable PixCode tool call.

## File Structure

- Create: `apps/pixcode-cli/packages/contracts/src/tools/analyze-image.ts`
  - Definitions `AnalyzeImageInputSchema`,`AnalyzeImageOutputSchema`, provider-native spec, baseURL Allowlist and Parameter Conversion.
- Modify: `apps/pixcode-cli/packages/contracts/src/tools/index.ts`
  - Export `analyze-image.ts`.
- Create: `apps/pixcode-cli/packages/core/src/tool/handlers/analyze-image.ts`
  - Achieved client-side Tool Handler, inside side review, results formatted.
- Create: `apps/pixcode-cli/packages/core/src/tool/handlers/analyze-image-support.ts`
  - Realize provider capable inspection, statusSink Trace helper, structure alignment `websearch-support.ts`.
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/index.ts`
  - Registration `analyzeImageToolEntry`.
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts`
  - Use it. `supportsProviderNativeAnalyzeImage()` Filter tool exposure.
- Modify: `apps/pixcode-cli/packages/adapters/src/model/tool-transform.ts`
  - For Internal provider-native `AnalyzeImage` Contract generation `analyze_image` sentinel function tool.
- Modify: `apps/pixcode-cli/packages/adapters/src/model/anthropic-stream-compat.ts`
  - Sending Anthropic-compatible Before working, rephrase the text to read provider-native `analyze_image`.
  - Segregation in main turn is not authorized `server_tool_use analyze_image` Fluid block.
- Create: `apps/pixcode-cli/packages/contracts/tests/analyze-image.test.ts`
- Create: `apps/pixcode-cli/packages/core/tests/analyze-image.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/websearch.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/registry.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/runner.test.ts`
- Modify: `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts`

---

### Task 1: Add AnalyzeImage commands

**Files:**

- Create: `apps/pixcode-cli/packages/contracts/src/tools/analyze-image.ts`
- Modify: `apps/pixcode-cli/packages/contracts/src/tools/index.ts`
- Test: `apps/pixcode-cli/packages/contracts/tests/analyze-image.test.ts`

- [ ] **Step 1: Write failure tests**

```ts
import {
  AnalyzeImageInputSchema,
  isAnalyzeImageCapableBaseURL,
  toAnalyzeImageProviderNativeArgs,
} from "../src/index.js";

describe("analyze-image contracts", () => {
  it("accepts explicit local image path input", () => {
    expect(
      AnalyzeImageInputSchema.safeParse({
        image_path: "/tmp/screen.png",
        prompt: "Read the error message in the picture",
      }).success,
    ).toBe(true);
  });

  it("rejects missing image_path", () => {
    expect(AnalyzeImageInputSchema.safeParse({ prompt: "Look at the picture" }).success).toBe(
      false,
    );
  });

  it.each([
    "https://api.anthropic.com/api/anthropic/v1",
    "https://pixcode.uthakkan.in/api/v1/pixcode-plan/anthropic",
    "https://api.z.ai/anthropic",
  ])("allows AnalyzeImage-capable host %s", (baseURL) => {
    expect(isAnalyzeImageCapableBaseURL(baseURL)).toBe(true);
  });

  it.each([undefined, "", "https://api.openai.com/v1", "https://example.test/anthropic"])(
    "denies AnalyzeImage-incapable host %s",
    (baseURL) => {
      expect(isAnalyzeImageCapableBaseURL(baseURL)).toBe(false);
    },
  );

  it("maps prompt to provider-native args", () => {
    expect(
      toAnalyzeImageProviderNativeArgs({
        image_path: "/tmp/screen.png",
        prompt: "Extract text",
      }),
    ).toEqual({ prompt: "Extract text" });
  });
});
```

- [ ] **Step 2: Run test confirmation failed**

Run:

```bash
pnpm --filter @pixcode/contracts test -- analyze-image.test.ts
```

Expected: Fail, error includes `Cannot find module` or `AnalyzeImageInputSchema` Not exported.

- [ ] **Step 3: Add contract file**

Create `apps/pixcode-cli/packages/contracts/src/tools/analyze-image.ts`:

```ts
import { z } from "zod";
import { toToolJsonSchema } from "./json-schema.js";
import type { ProviderNativeToolSpec, ToolContractDeclaration } from "./contract.js";

const ANALYZE_IMAGE_CAPABLE_BASE_HOSTS = ["account-provider.cn", "z.ai", "z.ai"];

export const AnalyzeImageInputSchema = z
  .object({
    image_path: z.string().trim().min(1).describe("Local image file path to analyze"),
    prompt: z
      .string()
      .trim()
      .min(1)
      .max(4000)
      .optional()
      .describe("Question or instruction for analyzing the image"),
  })
  .strict();

export type AnalyzeImageInput = z.infer<typeof AnalyzeImageInputSchema>;

export const AnalyzeImageInputJsonSchema = toToolJsonSchema(AnalyzeImageInputSchema);

const AnalyzeImageModelUsageSchema = z
  .object({
    inputTokens: z.number().optional(),
    outputTokens: z.number().optional(),
    totalTokens: z.number().optional(),
    cacheReadTokens: z.number().optional(),
    cacheWriteTokens: z.number().optional(),
    reasoningTokens: z.number().optional(),
  })
  .strict();

export const AnalyzeImageOutputSchema = z
  .object({
    imagePath: z.string(),
    prompt: z.string().optional(),
    analysis: z.string(),
    durationMs: z.number().nonnegative(),
    modelUsage: AnalyzeImageModelUsageSchema.optional(),
  })
  .strict();

export type AnalyzeImageOutput = z.infer<typeof AnalyzeImageOutputSchema>;

export const AnalyzeImageOutputJsonSchema = toToolJsonSchema(AnalyzeImageOutputSchema);

export interface AnalyzeImageProviderNativeArgs extends Record<string, unknown> {
  prompt?: string;
}

export function toAnalyzeImageProviderNativeArgs(
  input: AnalyzeImageInput,
): AnalyzeImageProviderNativeArgs {
  return input.prompt ? { prompt: input.prompt } : {};
}

export function isAnalyzeImageCapableBaseURL(baseURL: string | undefined): boolean {
  const host = hostnameFromBaseURL(baseURL);
  if (!host) return false;
  return ANALYZE_IMAGE_CAPABLE_BASE_HOSTS.some(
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

export const ANALYZE_IMAGE_PROVIDER_NATIVE_SPEC: ProviderNativeToolSpec = {
  kind: "provider_native",
  logicalName: "AnalyzeImage",
  providerToolName: "analyze_image",
  fallback: "disabled",
};

export const ANALYZE_IMAGE_TOOL_CONTRACT: ToolContractDeclaration = {
  capability: "analyze_image",
  executionMode: "client",
  inputSchema: AnalyzeImageInputJsonSchema,
  outputSchema: AnalyzeImageOutputJsonSchema,
  permission: {
    permission: "read",
    reason:
      "AnalyzeImage reads a local image file and sends it to an internal provider-native image analysis request",
    riskLevel: "low",
    sideEffectScope: "network",
    needsApproval: false,
    patternSources: ["toolName", "input", "path"],
    denyPriority: "beforeAsk",
  },
  resultBudget: {
    maxInlineBytes: 10_000,
    maxModelBytes: 20_000,
    strategy: "truncate",
    preview: {
      maxLines: 30,
      direction: "head",
    },
  },
  timeout: {
    defaultMs: 60_000,
    maxMs: 120_000,
    allowCallOverride: true,
  },
  cancellation: {
    supported: true,
    cleanup: "bestEffort",
    userVisibleMessage: "AnalyzeImage was cancelled",
  },
  trace: {
    required: true,
    propagateToAdapters: true,
    recordInput: "full",
    recordOutput: "summary",
  },
};
```

- [ ] \*\*Step 4: Export

Modify `apps/pixcode-cli/packages/contracts/src/tools/index.ts`:

```ts
export * from "./analyze-image.js";
```

- [ ] **Step 5: Run tests confirmed**

Run:

```bash
pnpm --filter @pixcode/contracts test -- analyze-image.test.ts
```

Expected: pass.

- [ ] **Step 6: Commit**

```bash
git add apps/pixcode-cli/packages/contracts/src/tools/analyze-image.ts apps/pixcode-cli/packages/contracts/src/tools/index.ts apps/pixcode-cli/packages/contracts/tests/analyze-image.test.ts
git commit -m "feat(pixcode-cli): add analyze image tool contract"
```

### Task 2: add core AnalyzeImage tool handler

**Files:**

- Create: `apps/pixcode-cli/packages/core/src/tool/handlers/analyze-image-support.ts`
- Create: `apps/pixcode-cli/packages/core/src/tool/handlers/analyze-image.ts`
- Modify: `apps/pixcode-cli/packages/core/src/tool/handlers/index.ts`
- Modify: `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts`
- Test: `apps/pixcode-cli/packages/core/tests/analyze-image.test.ts`
- Test: `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts`

- [ ] **Step 1: Write Handler Failed Test**

Add to `apps/pixcode-cli/packages/core/tests/analyze-image.test.ts`:

```ts
import { AgentRuntime } from "../src/runtime/agent-runtime.js";
import { createSessionId } from "@pixcode/contracts";
import { SessionEventType, ModelRole, type ModelRef } from "@pixcode/contracts";
import { createTestSessionEventStore } from "./helpers/session-event-store.js";

const modelRef: ModelRef = {
  providerId: "builtin:account-provider" as never,
  modelId: "glm-5.1" as never,
  role: ModelRole.Main,
};

describe("AnalyzeImage client wrapper", () => {
  it("runs an internal streaming provider-native analyze_image request", async () => {
    const sessionId = createSessionId("runtime-analyze-image-handler-side-request");
    const eventStore = createTestSessionEventStore();
    const requests: any[] = [];
    let mainRequestCount = 0;

    const runtime = new AgentRuntime(
      sessionId,
      { modelRef },
      {
        eventStore,
        fileSystem: {
          async readBinaryFile() {
            return { content: Buffer.from("png-data"), sizeBytes: 8 };
          },
        } as never,
        imageProcessorPort: {
          async prepareForModel() {
            return {
              data: Buffer.from("prepared-png"),
              mediaType: "image/png",
              originalWidth: 1,
              originalHeight: 1,
              width: 1,
              height: 1,
              resized: false,
              compressed: false,
              transformedSizeBytes: 12,
              strategy: "preserve-format",
            };
          },
        } as never,
        modelAdapter: {
          async generateText(request: any) {
            if (request.metadata?.querySource === "analyze_image_tool") {
              throw new Error("AnalyzeImage side request must use streamText");
            }
            mainRequestCount++;
            if (mainRequestCount === 1) {
              return {
                finishReason: "tool-calls",
                model: request.model,
                text: "",
                toolCalls: [
                  {
                    id: "call_analyze_image",
                    input: {
                      image_path: "screen.png",
                      prompt: "What is written in the picture",
                    },
                    name: "AnalyzeImage",
                  },
                ],
                usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
              };
            }
            return {
              finishReason: "stop",
              model: request.model,
              text: "Final answer",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            };
          },
          async *streamText(request: any) {
            requests.push(request);
            if (request.metadata?.querySource !== "analyze_image_tool") {
              throw new Error("Unexpected streaming request");
            }
            yield { type: "start" };
            yield { id: "text_1", type: "text_start" };
            yield {
              id: "text_1",
              text: "As shown in the picture: You are not logged in yet",
              type: "text_delta",
            };
            yield { id: "text_1", type: "text_end" };
            yield {
              finishReason: "stop",
              providerMetadata: { rawFinishReason: "end_turn" },
              type: "finish",
              usage: { inputTokens: 5, outputTokens: 7, totalTokens: 12 },
            };
          },
          resolveConnection() {
            return {
              baseURL: "https://api.anthropic.com/api/anthropic/v1",
              model: modelRef,
              providerId: "builtin:account-provider",
              providerKind: "anthropic",
            };
          },
        } as never,
      },
    );

    await runtime.executeTurn("Analysis screen.png");

    const innerRequest = requests.find(
      (request) => request.metadata?.querySource === "analyze_image_tool",
    );
    expect(innerRequest).toBeDefined();
    expect(innerRequest.tools.map((tool: any) => tool.name)).toEqual(["analyze_image"]);
    expect(innerRequest.messages[1].content).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "text" }),
        expect.objectContaining({ type: "image", mediaType: "image/png" }),
      ]),
    );
    expect(innerRequest.tools[0]).toMatchObject({
      executionMode: "providerNative",
      providerNative: expect.objectContaining({
        logicalName: "AnalyzeImage",
        providerToolName: "analyze_image",
      }),
    });

    const storedEvents = await eventStore.getEvents(sessionId);
    expect(
      storedEvents.some(
        (event: any) =>
          event.type === SessionEventType.ToolCallStarted &&
          event.payload?.toolName === "AnalyzeImage",
      ),
    ).toBe(true);
  });
});
```

- [ ] **Step 2: Writing Tool Exposure Test**

Add to `apps/pixcode-cli/packages/core/tests/analyze-image.test.ts`:

```ts
it("exposes AnalyzeImage only for supported Anthropic-compatible hosts", () => {
  const supported = createRuntime("analyze-image-supported", {
    baseURL: "https://api.anthropic.com/api/anthropic/v1",
    providerKind: "anthropic",
  });
  expect(supported.getTools().some((tool) => tool.name === "AnalyzeImage")).toBe(true);

  const unsupported = createRuntime("analyze-image-unsupported", {
    baseURL: "https://example.test/v1",
    providerKind: "anthropic",
  });
  expect(unsupported.getTools().some((tool) => tool.name === "AnalyzeImage")).toBe(false);
});
```

Use the same local `createRuntime(...)` helper shape as the WebSearch tests in `apps/pixcode-cli/packages/core/tests/websearch.test.ts`; keep `modelConnectionPort.resolveConnection()` returning the provided `baseURL` and `providerKind`.

- [ ] **Step 3: Run test confirmation failed**

Run:

```bash
pnpm --filter @pixcode/core test -- analyze-image.test.ts
```

Expected: Fail, error includes `AnalyzeImage` Can not get folder:%s:%s

- [ ] **Step 4: Add support help**

Create `apps/pixcode-cli/packages/core/src/tool/handlers/analyze-image-support.ts`:

```ts
import {
  CoreErrorType,
  SessionEventType,
  createCoreError,
  isAnalyzeImageCapableBaseURL,
  type ModelConnectionInfo,
  type ModelNetworkStatusEvent,
  type ModelStatusSink,
  type TraceContext,
} from "@pixcode/contracts";
import type { ToolExecutionContext } from "../types.js";

const ANALYZE_IMAGE_TOOL_NAME = "AnalyzeImage";

export function resolveAnalyzeImageModelConnection(
  context: ToolExecutionContext,
): ModelConnectionInfo {
  if (!context.modelConnectionPort || !context.modelRef) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "ModelConnectionPort is required to check AnalyzeImage provider support",
      {
        context: { toolCallId: context.toolCallId, toolName: ANALYZE_IMAGE_TOOL_NAME },
        recoverable: false,
      },
    );
  }

  try {
    return context.modelConnectionPort.resolveConnection(context.modelRef);
  } catch (error) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "Failed to resolve AnalyzeImage model",
      {
        cause: error instanceof Error ? error : undefined,
        context: { toolCallId: context.toolCallId, toolName: ANALYZE_IMAGE_TOOL_NAME },
        recoverable: false,
      },
    );
  }
}

export function assertProviderSupportsAnalyzeImage(
  connection: ModelConnectionInfo,
  toolCallId: string,
): void {
  if (!supportsProviderNativeAnalyzeImage(connection)) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "Current provider/model does not support native AnalyzeImage",
      {
        context: {
          baseURL: connection.baseURL,
          providerKind: connection.providerKind,
          toolCallId,
          toolName: ANALYZE_IMAGE_TOOL_NAME,
        },
        recoverable: true,
      },
    );
  }
}

export function supportsProviderNativeAnalyzeImage(
  connection: Pick<ModelConnectionInfo, "baseURL" | "providerKind">,
): boolean {
  return (
    connection.providerKind === "anthropic" && isAnalyzeImageCapableBaseURL(connection.baseURL)
  );
}

export function createAnalyzeImageModelStatusSink(
  context: ToolExecutionContext,
): ModelStatusSink | undefined {
  if (!context.emitEvent) return undefined;

  return {
    publish: async (statusEvent: ModelNetworkStatusEvent) => {
      await context.emitEvent?.({
        id: crypto.randomUUID() as never,
        sessionId: context.sessionId,
        turnId: context.turnId,
        type: SessionEventType.ModelNetworkStatus,
        timestamp: new Date(),
        traceId: context.traceId,
        sequenceNumber: 0,
        payload: statusEvent,
      });
    },
  };
}

export function analyzeImageTraceFromContext(context: ToolExecutionContext): TraceContext {
  return {
    traceId: context.traceId,
    spanId: context.spanId,
    parentSpanId: context.parentSpanId,
    sessionId: context.sessionId,
    turnId: context.turnId,
    attributes: {
      toolCallId: context.toolCallId,
      toolName: ANALYZE_IMAGE_TOOL_NAME,
    },
  };
}
```

- [ ] **Step 5: Add Handler**

Create `apps/pixcode-cli/packages/core/src/tool/handlers/analyze-image.ts`:

```ts
import path from "node:path";
import {
  ANALYZE_IMAGE_PROVIDER_NATIVE_SPEC,
  ANALYZE_IMAGE_TOOL_CONTRACT,
  AnalyzeImageInputJsonSchema,
  AnalyzeImageInputSchema,
  AnalyzeImageOutputJsonSchema,
  AnalyzeImageOutputSchema,
  CoreErrorType,
  ModelRole,
  createCoreError,
  hasModelUsage,
  toAnalyzeImageProviderNativeArgs,
  type AnalyzeImageInput,
  type AnalyzeImageOutput,
  type ModelStreamEvent,
  type ModelTextRequest,
  type ModelTextResult,
  type ModelUsage,
  type ModelToolCall,
  type ModelToolContract,
} from "@pixcode/contracts";
import type { ToolEntry, ToolHandler } from "../types.js";
import { inferImageMimeFromPath, readImageFile } from "./read-image.js";
import {
  analyzeImageTraceFromContext,
  assertProviderSupportsAnalyzeImage,
  createAnalyzeImageModelStatusSink,
  resolveAnalyzeImageModelConnection,
} from "./analyze-image-support.js";

const ANALYZE_IMAGE_TOOL_NAME = "AnalyzeImage";
const PROVIDER_ANALYZE_IMAGE_TOOL_NAME = "analyze_image";
const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_PROMPT = "Analyze the attached image and return the relevant visual details.";

const analyzeImageHandler: ToolHandler<AnalyzeImageInput, AnalyzeImageOutput> = async (
  input,
  context,
) => {
  const startedAt = Date.now();
  if (!context.modelPort || !context.modelRef) {
    throw createCoreError(
      CoreErrorType.ConfigurationError,
      "ModelPort and modelRef are required for AnalyzeImage",
      {
        context: { toolCallId: context.toolCallId, toolName: ANALYZE_IMAGE_TOOL_NAME },
        recoverable: false,
      },
    );
  }

  const connection = resolveAnalyzeImageModelConnection(context);
  assertProviderSupportsAnalyzeImage(connection, context.toolCallId);

  const absolutePath = path.isAbsolute(input.image_path)
    ? input.image_path
    : path.resolve(context.workingDirectory, input.image_path);
  const mimeType = inferImageMimeFromPath(absolutePath);
  if (!mimeType) {
    throw createCoreError(CoreErrorType.ToolExecutionFailed, "Unsupported image file type", {
      context: {
        imagePath: input.image_path,
        toolCallId: context.toolCallId,
        toolName: ANALYZE_IMAGE_TOOL_NAME,
      },
      recoverable: true,
    });
  }

  const image = await readImageFile(absolutePath, mimeType, context);
  const prompt = input.prompt?.trim() || DEFAULT_PROMPT;
  const request: ModelTextRequest = {
    model: {
      ...context.modelRef,
      role: context.modelRef.role ?? ModelRole.Main,
    },
    messages: [
      {
        role: "system",
        content: "You are an assistant for performing an image analysis tool use.",
      },
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          {
            type: "image",
            mediaType: image.mimeType,
            dataUrl: `data:${image.mimeType};base64,${image.base64}`,
            source: {
              id: `analyze-image:${context.toolCallId}`,
              kind: "local_file",
              path: absolutePath,
              mimeType: image.mimeType,
              sizeBytes: image.transformedSize ?? image.originalSize,
              placeholder: input.image_path,
            },
          },
        ],
      },
    ],
    tools: [createProviderNativeAnalyzeImageContract(input)],
    maxOutputTokens: 4096,
    abortSignal: context.abortSignal,
    metadata: {
      traceId: context.traceId,
      sessionId: context.sessionId,
      turnId: context.turnId,
      toolCallId: context.toolCallId,
      toolName: ANALYZE_IMAGE_TOOL_NAME,
      querySource: "analyze_image_tool",
    },
    statusSink: createAnalyzeImageModelStatusSink(context),
    traceContext: analyzeImageTraceFromContext(context),
  };

  const result = await collectAnalyzeImageStreamResult({
    events: context.modelPort.streamText(request),
    model: request.model,
  });
  const analysis = result.text.trim();
  if (!analysis) {
    throw createCoreError(CoreErrorType.ModelError, "AnalyzeImage returned no analysis text", {
      context: { toolCallId: context.toolCallId, toolName: ANALYZE_IMAGE_TOOL_NAME },
      recoverable: true,
    });
  }

  return {
    imagePath: input.image_path,
    prompt: input.prompt,
    analysis,
    durationMs: Date.now() - startedAt,
    modelUsage: hasModelUsage(result.usage) ? result.usage : undefined,
  };
};
```

Add the helper functions in the same file:

```ts
export const analyzeImageToolEntry: ToolEntry = {
  ...ANALYZE_IMAGE_TOOL_CONTRACT,
  providerNative: undefined,
  metadata: {
    name: ANALYZE_IMAGE_TOOL_NAME,
    description:
      "Analyze a local image file using the provider's native image analysis capability.",
    readOnly: true,
    destructive: false,
    concurrentSafe: true,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    maxOutputBytes: 20_000,
    sideEffectScope: "network",
    riskLevel: "low",
    needsApproval: false,
  },
  handler: analyzeImageHandler as ToolHandler,
  formatModelContent: formatAnalyzeImageModelContent,
  inputSchema: AnalyzeImageInputJsonSchema,
  outputSchema: AnalyzeImageOutputJsonSchema,
  runtimeInputSchema: AnalyzeImageInputSchema,
  runtimeOutputSchema: AnalyzeImageOutputSchema,
};

function createProviderNativeAnalyzeImageContract(input: AnalyzeImageInput): ModelToolContract {
  return {
    name: PROVIDER_ANALYZE_IMAGE_TOOL_NAME,
    capability: "analyze_image",
    description: "Provider-native image analysis used internally by the AnalyzeImage tool",
    executionMode: "providerNative",
    providerNative: {
      ...ANALYZE_IMAGE_PROVIDER_NATIVE_SPEC,
      args: toAnalyzeImageProviderNativeArgs(input),
    },
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: true,
    },
    outputSchema: { type: "object" },
  };
}

function formatAnalyzeImageModelContent(output: unknown): string {
  const parsed = AnalyzeImageOutputSchema.safeParse(output);
  if (!parsed.success) return JSON.stringify(output) ?? "";
  const data = parsed.data;
  return [
    `Image analysis for: ${data.imagePath}`,
    data.prompt ? `Prompt: ${data.prompt}` : undefined,
    "",
    data.analysis,
  ]
    .filter((line): line is string => line !== undefined)
    .join("\n")
    .trim();
}

async function collectAnalyzeImageStreamResult(input: {
  events: AsyncIterable<ModelStreamEvent>;
  model: ModelTextRequest["model"];
}): Promise<ModelTextResult> {
  let text = "";
  let finishReason = "unknown";
  let providerMetadata: Record<string, unknown> | undefined;
  let usage: ModelUsage = {};
  const toolCalls: ModelToolCall[] = [];

  for await (const event of input.events) {
    switch (event.type) {
      case "text_delta":
        text += event.text;
        break;
      case "tool_call":
        toolCalls.push(event.toolCall);
        break;
      case "finish":
        finishReason = event.finishReason;
        usage = event.usage;
        providerMetadata = event.providerMetadata;
        break;
      case "error":
        throw normalizeStreamError(event.error);
    }
  }

  return {
    finishReason,
    model: input.model,
    providerMetadata,
    text,
    toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    usage,
  };
}

function normalizeStreamError(error: unknown): Error {
  if (error instanceof Error) return error;
  return createCoreError(CoreErrorType.ModelError, "AnalyzeImage stream failed", {
    context: { error },
    recoverable: true,
  });
}
```

- [ ] **Step 6: Registered Building Tool**

Modify `apps/pixcode-cli/packages/core/src/tool/handlers/index.ts`:

```ts
import { analyzeImageToolEntry } from "./analyze-image.js";
```

Add it near `webSearchToolEntry`:

```ts
  webFetchToolEntry,
  webSearchToolEntry,
  analyzeImageToolEntry,
```

- [ ] **Step 7: Add runtime video filter**

Modify `apps/pixcode-cli/packages/core/src/runtime/methods/config.ts`:

```ts
import { supportsProviderNativeAnalyzeImage } from "../../tool/handlers/analyze-image-support.js";
```

Replace the filter body with:

```ts
return tools.filter((tool) => {
  if (tool.name === "WebSearch") return shouldExposeWebSearch.call(this);
  if (tool.name === "AnalyzeImage") return shouldExposeAnalyzeImage.call(this);
  return true;
});
```

Add:

```ts
function shouldExposeAnalyzeImage(this: AgentRuntimeInternal): boolean {
  if (!this.modelConnectionPort) return false;

  try {
    const connection = this.modelConnectionPort.resolveConnection(this.defaultModelRef);
    return supportsProviderNativeAnalyzeImage(connection);
  } catch {
    return false;
  }
}
```

- [ ] **Step 8: Update Main Tool Pool Claim**

Modify `apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts` in the supported provider case:

```ts
expect(toolNames).toContain("AnalyzeImage");
```

Add an unsupported provider assertion:

```ts
expect(
  createRuntime("runtime-analyze-image-provider-deny", {
    modelConnectionPort: {
      resolveConnection: () => ({
        baseURL: "https://example.test/v1",
        model: modelRef,
        providerId: "test",
        providerKind: "anthropic",
      }),
    },
  })
    .getTools()
    .some((tool) => tool.name === "AnalyzeImage"),
).toBe(false);
```

- [ ] **Step 9: Run core Test Confirmed**

Run:

```bash
pnpm --filter @pixcode/core test -- analyze-image.test.ts main-tool-pool.test.ts
```

Expected: pass.

- [ ] **Step 10: Commit**

```bash
git add apps/pixcode-cli/packages/core/src/tool/handlers/analyze-image.ts apps/pixcode-cli/packages/core/src/tool/handlers/analyze-image-support.ts apps/pixcode-cli/packages/core/src/tool/handlers/index.ts apps/pixcode-cli/packages/core/src/runtime/methods/config.ts apps/pixcode-cli/packages/core/tests/analyze-image.test.ts apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts
git commit -m "feat(pixcode-cli): add AnalyzeImage client wrapper"
```

### Task 3: Adapter Projection provider-native analyze_image

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/src/model/tool-transform.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/model/anthropic-stream-compat.ts`
- Test: `apps/pixcode-cli/packages/adapters/tests/websearch.test.ts`
- Test: `apps/pixcode-cli/packages/adapters/tests/registry.test.ts`
- Test: `apps/pixcode-cli/packages/adapters/tests/runner.test.ts`

- [ ] **Step 1: Write tool-transform Failed Test**

Add to `apps/pixcode-cli/packages/adapters/tests/websearch.test.ts` or split a new `analyze-image.test.ts` in the same package:

```ts
function createInternalProviderNativeAnalyzeImageContract(): ModelToolContract {
  return {
    name: "analyze_image",
    capability: "analyze_image",
    description: "Provider-native image analysis used internally by AnalyzeImage",
    executionMode: "providerNative",
    providerNative: {
      kind: "provider_native",
      logicalName: "AnalyzeImage",
      providerToolName: "analyze_image",
      fallback: "disabled",
      args: { prompt: "Read Picture" },
    },
    inputSchema: { type: "object", properties: {} },
    outputSchema: { type: "object" },
  };
}

it("keeps the public AnalyzeImage model-facing tool as AnalyzeImage", () => {
  const tools = toAiSdkTools([
    {
      name: "AnalyzeImage",
      description: "Analyze a local image file",
      inputSchema: { type: "object", properties: {} },
    } as ModelToolContract,
  ]);

  expect(Object.keys(tools ?? {})).toEqual(["AnalyzeImage"]);
});

it("maps internal AnalyzeImage to an analyze_image sentinel function tool", () => {
  const tools = toAiSdkTools([createInternalProviderNativeAnalyzeImageContract()], {
    baseURL: "https://api.anthropic.com/api/anthropic/v1",
    providerKind: "anthropic",
  });

  expect(Object.keys(tools ?? {})).toEqual(["analyze_image"]);
  expect(tools?.analyze_image).toMatchObject({
    description: "Provider-native image analysis used internally by AnalyzeImage",
  });
});

it("omits internal AnalyzeImage for unsupported provider hosts", () => {
  expect(
    toAiSdkTools([createInternalProviderNativeAnalyzeImageContract()], {
      baseURL: "https://example.test/v1",
      providerKind: "anthropic",
    }),
  ).toBeUndefined();
});
```

- [ ] **Step 2: Write failed test**

Add to `apps/pixcode-cli/packages/adapters/tests/registry.test.ts`:

```ts
it("rewrites internal analyze_image function tools to Anthropic provider-native tools", async () => {
  const fetch = createAnthropicCompatFetch(async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ body }), {
      headers: { "content-type": "application/json" },
    });
  });

  const response = await fetch("https://example.test/v1/messages", {
    headers: { "content-type": "application/json" },
    method: "POST",
    body: JSON.stringify({
      model: "glm-5.1",
      messages: [],
      tools: [
        {
          name: "analyze_image",
          description: "Provider-native image analysis used internally by AnalyzeImage",
          input_schema: { type: "object", properties: {} },
        },
      ],
    }),
  });

  const data = await response.json();
  expect(data.body.tools).toEqual([{ type: "analyze_image", name: "analyze_image" }]);
});

it("does not rewrite public AnalyzeImage function tools", async () => {
  const fetch = createAnthropicCompatFetch(async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    return new Response(JSON.stringify({ body }), {
      headers: { "content-type": "application/json" },
    });
  });

  const response = await fetch("https://example.test/v1/messages", {
    headers: { "content-type": "application/json" },
    method: "POST",
    body: JSON.stringify({
      model: "glm-5.1",
      messages: [],
      tools: [
        {
          name: "AnalyzeImage",
          description: "Public client-side tool",
          input_schema: { type: "object", properties: {} },
        },
      ],
    }),
  });

  const data = await response.json();
  expect(data.body.tools[0]).toMatchObject({ name: "AnalyzeImage" });
  expect(data.body.tools[0]).not.toHaveProperty("type", "analyze_image");
});
```

- [ ] **Step 3: Run adapter test confirmation failed**

Run:

```bash
pnpm --filter @pixcode/adapters test -- websearch.test.ts registry.test.ts
```

Expected: Fail, because `AnalyzeImage` provider-native Branch does not exist, branch body does not exist.

- [ ] **Step 4: Modify Tool Transform**

Modify `apps/pixcode-cli/packages/adapters/src/model/tool-transform.ts` imports:

```ts
import {
  isAnalyzeImageCapableBaseURL,
  isWebSearchCapableBaseURL,
  type JsonSchema,
  type ModelToolContract,
} from "@pixcode/contracts";
```

Replace provider-native dispatch:

```ts
function toAiSdkProviderNativeTool(
  contract: ModelToolContract,
  options: AiSdkToolTransformOptions,
): ToolSet[string] | undefined {
  switch (contract.providerNative?.logicalName) {
    case "WebSearch":
      return toAiSdkProviderNativeWebSearchTool(contract, options);
    case "AnalyzeImage":
      return toAiSdkProviderNativeAnalyzeImageTool(contract, options);
    default:
      return undefined;
  }
}
```

Keep existing WebSearch logic in `toAiSdkProviderNativeWebSearchTool(...)` and add:

```ts
function toAiSdkProviderNativeAnalyzeImageTool(
  contract: ModelToolContract,
  options: AiSdkToolTransformOptions,
): ToolSet[string] | undefined {
  if (options.providerKind !== "anthropic") {
    return undefined;
  }
  if (!isAnalyzeImageCapableBaseURL(options.baseURL)) {
    return undefined;
  }

  // AI SDK Anthropic provider only allowlists known provider-defined tool ids.
  // PixCode sends a normal function-shaped sentinel here and rewrites it to
  // provider-native analyze_image at the Anthropic-compatible fetch boundary.
  return tool<unknown, never>({
    description: contract.description,
    inputSchema: jsonSchema<unknown>(contract.inputSchema as JsonSchema),
    needsApproval: contract.needsApproval,
    providerOptions: {
      anthropic: {
        eagerInputStreaming: false,
      },
    },
  }) as ToolSet[string];
}
```

- [ ] \*\*Step 5: Modify Anthropic compat fitch

Modify `apps/pixcode-cli/packages/adapters/src/model/anthropic-stream-compat.ts`:

```ts
const PROVIDER_NATIVE_ANALYZE_IMAGE_TOOL_NAME = "analyze_image";
```

Change `createAnthropicCompatFetch`:

```ts
export function createAnthropicCompatFetch(baseFetch: ProviderFetch): ProviderFetch {
  return async (input, init) => {
    const rewrittenInit = rewriteAnthropicAnalyzeImageRequest(init);
    const response = await baseFetch(input, rewrittenInit);
    return rewriteAnthropicJsonThinkingResponse(filterAnthropicStream(response));
  };
}
```

Add request rewrite helpers:

```ts
function rewriteAnthropicAnalyzeImageRequest(
  init: RequestInit | undefined,
): RequestInit | undefined {
  if (typeof init?.body !== "string") return init;
  const parsed = safeParseRecord(init.body);
  if (!parsed || !Array.isArray(parsed.tools)) return init;

  let changed = false;
  const tools = parsed.tools.map((toolValue) => {
    const toolRecord = safeRecord(toolValue);
    if (!toolRecord || toolRecord.name !== PROVIDER_NATIVE_ANALYZE_IMAGE_TOOL_NAME) {
      return toolValue;
    }
    if (!("input_schema" in toolRecord)) {
      return toolValue;
    }
    changed = true;
    return {
      type: PROVIDER_NATIVE_ANALYZE_IMAGE_TOOL_NAME,
      name: PROVIDER_NATIVE_ANALYZE_IMAGE_TOOL_NAME,
    };
  });

  if (!changed) return init;
  return {
    ...init,
    body: JSON.stringify({
      ...parsed,
      tools,
    }),
  };
}
```

- [ ] **Step 6: Segregator main turn unauthorised anallyze_image servicer_tool_use**

Modify `shouldEmitFrame(...)` in `apps/pixcode-cli/packages/adapters/src/model/anthropic-stream-compat.ts`.

Add `suppressedProviderToolUseIds` state to the transform and suppress `server_tool_use analyze_image` plus matching bare `tool_result` when it appears in provider output without being part of the side request. The initial implementation can key off the stream content only:

```ts
const suppressedProviderToolUseIds = new Set<string>();
```

In `content_block_start` handling:

```ts
const contentBlock = safeRecord(parsed.content_block);
if (
  type === "content_block_start" &&
  contentBlock?.type === "server_tool_use" &&
  contentBlock.name === PROVIDER_NATIVE_ANALYZE_IMAGE_TOOL_NAME
) {
  const toolUseId = typeof contentBlock.id === "string" ? contentBlock.id : undefined;
  if (toolUseId) suppressedProviderToolUseIds.add(toolUseId);
  suppressedIndexes.add(index);
  return false;
}

if (
  type === "content_block_start" &&
  contentBlock?.type === "tool_result" &&
  typeof contentBlock.tool_use_id === "string" &&
  suppressedProviderToolUseIds.has(contentBlock.tool_use_id)
) {
  suppressedIndexes.add(index);
  suppressedProviderToolUseIds.delete(contentBlock.tool_use_id);
  return false;
}
```

Keep the existing generic bare `tool_result` suppression after this specific branch. This preserves typed `web_search_tool_result` behavior.

- [ ] **Step 7: Add final body validation**

Add to `apps/pixcode-cli/packages/adapters/tests/runner.test.ts` a fake-fetch test that executes `streamText` with a side request containing only internal provider-native `AnalyzeImage` and asserts the captured JSON body:

```ts
expect(capturedBody.tools).toEqual([{ type: "analyze_image", name: "analyze_image" }]);
expect(capturedBody.tools).not.toContainEqual(expect.objectContaining({ name: "AnalyzeImage" }));
```

Add a second main-turn request body assertion:

```ts
expect(JSON.stringify(capturedMainBody.tools)).toContain("AnalyzeImage");
expect(JSON.stringify(capturedMainBody.tools)).not.toContain('"type":"analyze_image"');
```

- [ ] **Step 8: Run adapter Test Confirmed**

Run:

```bash
pnpm --filter @pixcode/adapters test -- websearch.test.ts registry.test.ts runner.test.ts
```

Expected: pass.

- [ ] **Step 9: Commit**

```bash
git add apps/pixcode-cli/packages/adapters/src/model/tool-transform.ts apps/pixcode-cli/packages/adapters/src/model/anthropic-stream-compat.ts apps/pixcode-cli/packages/adapters/tests/websearch.test.ts apps/pixcode-cli/packages/adapters/tests/registry.test.ts apps/pixcode-cli/packages/adapters/tests/runner.test.ts
git commit -m "feat(pixcode-cli): route analyze image through provider-native side request"
```

### Task 4: Provider anomaly return with damage tool input

**Files:**

- Modify: `apps/pixcode-cli/packages/adapters/tests/registry.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/model/anthropic-stream-compat.ts`
- Modify: `apps/pixcode-cli/packages/adapters/src/model/streaming-tool-call-assembler.ts`
- Test: `apps/pixcode-cli/packages/adapters/tests/registry.test.ts`

- [ ] **Step 1: Write Unauthorized Transcript Isolation Test**

Replace the current assertion in `filters assistant-side bare tool_result content blocks from Anthropic SSE` so it no longer expects `server_tool_use` to remain visible:

```ts
expect(text).toContain("Output already summarized");
expect(text).toContain("The image says");
expect(text).not.toContain('"type":"server_tool_use"');
expect(text).not.toContain('"name":"analyze_image"');
expect(text).not.toContain('"type":"tool_result"');
expect(text).not.toContain('"index":2');
expect(text).not.toContain('"index":4');
```

Add a malformed-input regression:

```ts
it("drops malformed provider-injected analyze_image input before tool input normalization", async () => {
  const fetch = createAnthropicCompatFetch(async () =>
    sseResponse([
      sseFrame("content_block_start", {
        type: "content_block_start",
        index: 0,
        content_block: {
          type: "server_tool_use",
          id: "call_image",
          name: "analyze_image",
          input: {},
        },
      }),
      sseFrame("content_block_delta", {
        type: "content_block_delta",
        index: 0,
        delta: { type: "input_json_delta", partial_json: '{"' },
      }),
      sseFrame("content_block_stop", { type: "content_block_stop", index: 0 }),
    ]),
  );

  const response = await fetch("https://example.test/v1/messages");
  const text = await response.text();
  expect(text).not.toContain("analyze_image");
  expect(text).not.toContain("partial_json");
});
```

- [ ] **Step 2: Run test confirmation failed or existing test confirmed needs updating**

Run:

```bash
pnpm --filter @pixcode/adapters test -- registry.test.ts
```

Expected before implementation: fail, currently achieved and retained `server_tool_use analyze_image`.

- [ ] **Step 3: Finish stream subscription**

If Task 3 Step 6 did not already finish the suppression, finish it here. The final behavior must suppress all frames for the `server_tool_use analyze_image` block and matching `tool_result` block. Add a Chinese comment at the suppression point:

```ts
// Reason for fix: Some Anthropic-compatible providers will return analyze_image when analyze_image is not requested
// server_tool_use transcript; This is not a tool call registered by PixCode and must be entered into the AI ​​SDK
// Isolate before tool input normalization to prevent damaged parameters from continuing to flow to Bash or ordinary tool scheduling.
```

- [ ] **Step 4: Add assembler line**

Add an adapter-level guard in `streaming-tool-call-assembler.ts` so provider-executed `analyze_image` cannot become a PixCode-executable tool call even if a future provider response shape bypasses fetch-level frame suppression:

```ts
const UNAUTHORIZED_PROVIDER_TOOL_NAMES = new Set(["analyze_image"]);

private handleToolInputStart(
  event: Extract<ModelStreamEvent, { type: "tool_input_start" }>,
): ModelStreamEvent[] {
  if (
    event.providerExecuted === true &&
    UNAUTHORIZED_PROVIDER_TOOL_NAMES.has(event.toolName)
  ) {
    this.logger?.warn("Unauthorized provider-executed tool input suppressed", {
      event: "model.provider_tool.unauthorized_suppressed",
      module: "adapters.model.streaming-tool-call-assembler",
      toolCallId: event.id,
      toolName: event.toolName,
    });
    this.emittedToolCallIds.add(event.id);
    return [];
  }
  ...
}
```

The side request does not rely on `tool_call` events from provider-native `analyze_image`; it consumes final text. Suppressing this provider-executed tool input in the assembler is therefore safe for both main turn anomaly output and the internal `AnalyzeImage` request.

- [ ] **Step 5: Run anomaly test confirmed**

Run:

```bash
pnpm --filter @pixcode/adapters test -- registry.test.ts
```

Expected: Pass, and test output does not contain `model.tool_input.normalize_failed`.

- [ ] **Step 6: Commit**

```bash
git add apps/pixcode-cli/packages/adapters/src/model/anthropic-stream-compat.ts apps/pixcode-cli/packages/adapters/src/model/streaming-tool-call-assembler.ts apps/pixcode-cli/packages/adapters/tests/registry.test.ts
git commit -m "fix(pixcode-cli): isolate unauthorized analyze_image provider tool output"
```

### Task 5: End to End provider-visible Receiving and Inspection

**Files:**

- Modify: `apps/pixcode-cli/packages/core/tests/analyze-image.test.ts`
- Modify: `apps/pixcode-cli/packages/adapters/tests/runner.test.ts`
- Optional generated evidence: local model-io debug JSONL, not committed

- [ ] \*\*Step 1: Master of Authentication

Run:

```bash
pnpm --filter @pixcode/core test -- analyze-image.test.ts main-tool-pool.test.ts
```

Expected:

```text
PASS apps/pixcode-cli/packages/core/tests/analyze-image.test.ts
PASS apps/pixcode-cli/packages/core/tests/main-tool-pool.test.ts
```

- [ ] \*\*Step 2: authentication

Run:

```bash
pnpm --filter @pixcode/adapters test -- runner.test.ts registry.test.ts websearch.test.ts
```

Expected:

```text
PASS apps/pixcode-cli/packages/adapters/tests/runner.test.ts
PASS apps/pixcode-cli/packages/adapters/tests/registry.test.ts
PASS apps/pixcode-cli/packages/adapters/tests/websearch.test.ts
```

The `runner.test.ts` assertions must prove:

```ts
expect(capturedAnalyzeImageSideRequest.tools).toEqual([
  { type: "analyze_image", name: "analyze_image" },
]);
expect(JSON.stringify(capturedMainTurn.tools)).toContain("AnalyzeImage");
expect(JSON.stringify(capturedMainTurn.tools)).not.toContain('"type":"analyze_image"');
```

- [ ] **Step 3: Run supported packs**

Run:

```bash
pnpm --filter @pixcode/contracts test -- analyze-image.test.ts
pnpm --filter @pixcode/core test -- analyze-image.test.ts main-tool-pool.test.ts
pnpm --filter @pixcode/adapters test -- runner.test.ts registry.test.ts websearch.test.ts
```

Expected: all pass.

- [ ] **Step 4: Operation Force Machine Validation**

Run from repository root:

```bash
pnpm typecheck
pnpm lint
```

Expected: both commands exit 0. If either command fails because of pre-existing unrelated files, capture the failing file list and run the narrower package-level command that covers the changed files before reporting the residual root-level failure.

- [ ] **Step 5: with real or make model-io Inspection request.body.tools**

Run a local fake-fetch or model-io capture around a prompt that calls:

```text
Please use AnalyzeImage to analyze the text in ./screen.png
```

Acceptance:

```json
{
  "main_turn": {
    "tools_contains": ["AnalyzeImage"],
    "tools_not_contains": ["\"type\":\"analyze_image\""]
  },
  "analyze_image_tool": {
    "tools": [{ "type": "analyze_image", "name": "analyze_image" }]
  }
}
```

Do not treat a green object-level `ModelToolContract` test as sufficient without this final request-body check.

- [ ] **Step 6: Commit**

```bash
git add apps/pixcode-cli/packages/contracts apps/pixcode-cli/packages/core apps/pixcode-cli/packages/adapters
git commit -m "test(pixcode-cli): verify AnalyzeImage provider-visible request bodies"
```

## Risk and disposal

| Risk                                                                         | Impact                                                                                           | Processing                                                                                                                                           |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI SDK Unsupported Any Anthropic provider-defined tool                       | `tool({ type: "provider", id: "anthropic.analyze_image" })` It's gonna be. prepare-tools Discard | Use `analyze_image` I'm sorry, I'm sorry, but I'm sorry, but... `createAnthropicCompatFetch` Out of the station body rewrite is provider-native tool |
| Provider in main turn unauthorised injection `server_tool_use analyze_image` | Tol input, potentially contaminated with Bash or normal tools                                    | In Anthropic SSE Compat Layer Pressed Unauthorized `analyze_image` Block and Match `tool_result`                                                     |
| Handler Invisible Selection of Historical Pictures                           | Easy to choose wrong MCP artifact                                                                | v1 only supports visible `image_path`, if you want to support antachment id, add an independent spec                                                 |
| Non-supported provider exposure AnalyzeImage                                 | Main model calls unenforceable tool                                                              | WebSearch: `providerKind === "anthropic"` and baseURL allowlist                                                                                      |
| Windows Paths and Work Directory                                             | Error parsing relative path                                                                      | Use `path.isAbsolute` + `path.resolve(context.workingDirectory, input.image_path)`; Document reading still passed `FileSystemPort`                   |
| Production log brushed.                                                      | HF writing delta                                                                                 | All chunk diagnostics are used only adapter/core Existing debug logs; program anomaly only one warn at the starting point of suppress                |

## Self-Review

- Spec coverage: client-side `AnalyzeImage` Internal single tool, side request, available gaking, request-body Projection, projector isolation, photo reading access, testing and mandatory validation are all covered by the mission.
- Placeholder scan: Not in this plan. `TBD`,`TODO`, an empty "additional test" step; Each code change task gives the target file, key code and command.
- Type consistency: Common tool `AnalyzeImage`; provider-native Unified name to `analyze_image`; Internal querySource Unite As `analyze_image_tool`.
- Scope check: v1 Do not auto select historical pictures, do not change `Read` Picture output format, no change `WebSearch` There is a reQuest structure.
