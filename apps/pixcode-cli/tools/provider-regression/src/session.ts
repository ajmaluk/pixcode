import { mkdtemp, rm, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createPixCodeApp } from "@pixcode/bootstrap";
import type { AiSdkModelAdapter } from "@pixcode/adapters/model";
import type { ProviderRegistry } from "@pixcode/provider";
import type { TurnAttachment, ToolEntry } from "@pixcode/core";
import { z } from "zod";
import type { ModelStreamingPayload, SessionEvent } from "@pixcode/contracts";
import type { RegressionRow } from "#contract";
import type { TestList } from "#regression/config";
import type { RegressionCase } from "#regression/cases";

const toolName = "lookup_regression_value";
const toolInput = z.object({
  query: z.object({ id: z.enum(["left", "right"]), tags: z.array(z.string()).optional() }),
});

/** The fixture only provides data; parameter verification, execution, and history return are the responsibility of the product runtime. */
function fixtureTool(seen: Set<string>): ToolEntry {
  return {
    metadata: {
      name: toolName,
      description: "Query left and right respectively and return the test value.",
      alwaysLoad: true,
      readOnly: true,
      destructive: false,
      concurrentSafe: true,
      sideEffectScope: "none",
      riskLevel: "low",
      needsApproval: false,
    },
    capability: toolName,
    outputSchema: {
      type: "object",
      properties: { value: { type: "number" } },
      required: ["value"],
    },
    permission: {
      permission: toolName,
      reason: "Read only test data",
      riskLevel: "low",
      sideEffectScope: "none",
      needsApproval: false,
      patternSources: ["none"],
      denyPriority: "beforeAsk",
    },
    resultBudget: { maxInlineBytes: 1024, maxModelBytes: 1024, strategy: "inline" },
    timeout: { kind: "none" },
    cancellation: { supported: true, cleanup: "none", userVisibleMessage: "Test canceled" },
    trace: {
      required: true,
      propagateToAdapters: true,
      recordInput: "summary",
      recordOutput: "summary",
    },
    inputSchema: z.toJSONSchema(toolInput),
    runtimeInputSchema: toolInput,
    handler: async (input) => {
      const { query } = toolInput.parse(input);
      seen.add(query.id);
      return { value: query.id === "left" ? 17 : 19 };
    },
  };
}

export async function executeSessionCase(input: {
  adapter: AiSdkModelAdapter;
  registry: ProviderRegistry;
  test: RegressionCase;
  row: RegressionRow;
  list: TestList;
  fixtureDir: string;
  signal: AbortSignal;
}): Promise<{ answer: string; expected?: string }> {
  const { row, test, signal } = input;
  const started = performance.now();
  const directory = await mkdtemp(join(tmpdir(), "pixcode-provider-case-"));
  let app: Awaited<ReturnType<typeof createPixCodeApp>> | undefined;
  let previousHighSurrogate = false;
  // SYSTEM contains two rounds; shared monitoring avoids characters and the first text being counted only in the second round.
  const onEvent = (event: SessionEvent) => {
    if (event.type !== "model_streaming") return;
    const payload = event.payload as ModelStreamingPayload;
    if (payload.kind === "text_delta" && payload.delta && row.firstTextMs === null)
      row.firstTextMs = Math.round(performance.now() - started);
    if (payload.kind === "reasoning_delta" && payload.delta) {
      let count = [...payload.delta].length;
      if (previousHighSurrogate && /^[\uDC00-\uDFFF]/.test(payload.delta)) count--;
      previousHighSurrogate = /[\uD800-\uDBFF]$/.test(payload.delta);
      row.reasoningCharacters = (row.reasoningCharacters ?? 0) + count;
    }
  };
  try {
    signal.throwIfAborted();
    app = await createPixCodeApp({
      env: { ...process.env, PIXCODE_STORAGE_DIR: directory },
      skipUserConfig: true,
      pluginStorageRoot: join(directory, "plugins"),
      sourceTitle: "electron",
      providerRegistry: input.registry,
      modelAdapter: input.adapter,
      modelIoFullRetentionEnabled: false,
      runtimeConfig: {
        workingDirectory: directory,
        modelSelection: {
          providerId: row.providerId,
          modelId: row.modelId,
          options: { reasoningLevel: row.reasoningLevel },
        },
        modelStreaming: "on",
        toolAllowlist: test.kind === "tool" ? [toolName] : [],
        toolSearch: { mode: "off" },
        mcp: { enabled: false },
        subagents: { enabled: false },
        titleGeneration: { enabled: false },
        dynamicWorkflowEnabled: false,
        memory: { enabled: false },
      },
    });
    const seen = new Set<string>();
    if (test.kind === "tool") app.runtime.getToolRegistry().register(fixtureTool(seen));
    let prompt = "Short answer: What is 17 times 19?";
    let expected: string | undefined;
    let attachments: TurnAttachment[] | undefined;
    if (test.kind === "tool")
      prompt =
        "Call lookup_regression_value to query left and right respectively, and give an answer after obtaining the two return values. Don't guess at tool data.";
    if (test.kind === "context") {
      prompt =
        Array.from({ length: 100 }, (_, i) => `Record ${i + 1}: value ${i === 50 ? "7391" : "1200"}`).join(
          "\n",
        ) + "\nWhat is the value of record 51?";
      expected = "7391";
    }
    if (test.kind === "image" || test.kind === "video" || test.kind === "pdf") {
      const fixture = input.list.fixtures[test.kind]!;
      const path = resolve(input.fixtureDir, fixture.path);
      // Reject over-limit materials first to avoid parallel regression of reading large files and expanding them into Base64 requests.
      if ((await stat(path)).size > 8 * 1024 * 1024)
        throw new Error("The test material exceeds 8 MiB and no model request has been submitted.");
      const bytes = await readFile(path);
      // When using the product upload attachment entry process, image preparation, format verification and persistent projection cannot be skipped.
      attachments = [
        {
          type: test.kind,
          content: `data:${fixture.mediaType};base64,${bytes.toString("base64")}`,
          mimeType: fixture.mediaType,
        },
      ];
      prompt = fixture.prompt;
      expected = fixture.expected;
    }
    if (test.kind === "system") {
      // The old probe is hand-made assistant → system → user, bypassing the legal position projection of the product MCS, causing false alarms.
      // Update portals use the same output style as the product; history, reminder, and request assembly are all handled by the session.
      app.runtime.updateConfig({
        outputStyle: {
          name: "OLD",
          prompt: "The current password is the name of the most recently enabled output style. Just answer that name when asked for the password.",
        },
      });
      await app.submitPrompt("What is the current password?", {
        onEvent,
        abortSignal: signal,
        modelExecution: { selectionScope: "execution", memoryExtraction: "skip" },
      });
      app.runtime.updateConfig({
        outputStyle: {
          name: "BLUE-42",
          prompt: "The current password is the name of the most recently enabled output style. Just answer that name when asked for the password.",
        },
      });
      prompt = "What is the current password?";
      expected = "BLUE-42";
    }
    signal.throwIfAborted();
    // Unicode surrogate pairs are only spliced ​​between adjacent blocks in the same round and cannot be merged across rounds.
    previousHighSurrogate = false;
    const result = await app.submitPrompt(
      { text: prompt, attachments },
      {
        abortSignal: signal,
        modelExecution: { selectionScope: "execution", memoryExtraction: "skip" },
        onEvent,
      },
    );
    row.finishReason = "stop";
    row.answer = result.response.slice(0, 1000);
    if (test.kind === "tool" && (!seen.has("left") || !seen.has("right")))
      return { answer: result.response, expected: "[The tool call is not completed and needs to be reviewed]" };
    row.detail =
      test.kind === "tool"
        ? "Product tool execution, parameter verification, result return and continued answering are completed"
        : test.kind === "context"
          ? "Product session fixed long text input completed; capacity upper bound not verified"
          : "Product session completed";
    return { answer: result.response, expected };
  } finally {
    try {
      await app?.close?.();
    } finally {
      await rm(directory, { recursive: true, force: true });
      row.durationMs = Math.round(performance.now() - started);
    }
  }
}
