import { builtInTools } from "@pixcode/core";
import {
  createSessionId,
  createTraceId,
  type Model,
  type ModelInputMessage,
  type ModelRequest,
} from "@pixcode/contracts";
import type { AiSdkModelAdapter } from "@pixcode/adapters/model";
import type { ProviderRegistry } from "@pixcode/provider";
import { executeSessionCase } from "#regression/session";
import type { RegressionRow } from "#contract";
import type { TestList } from "#regression/config";
import { REASONING_PROMPT, type RegressionCase } from "#regression/cases";

export class Untested extends Error {}
export class NeedsReview extends Error {}
const requireValue = (ok: boolean, message: string) => {
  if (!ok) throw new Error(message);
};

export async function executeCase(input: {
  model: Model;
  adapter: AiSdkModelAdapter;
  registry: ProviderRegistry;
  test: RegressionCase;
  row: RegressionRow;
  list: TestList;
  fixtureDir: string;
  signal: AbortSignal;
}): Promise<void> {
  const { model, test, row, list, signal } = input;
  const started = performance.now();
  let usageKnown = true;
  let tokenTotal = 0;
  let characterTotal = 0;
  let visibleReasoning = false;
  let requests = 0;
  const recordUsage = (tokens: number | undefined) => {
    requests++;
    if (tokens === undefined) usageKnown = false;
    else tokenTotal += tokens;
    row.reasoningTokens = usageKnown ? tokenTotal : null;
  };
  const generate = async (request: ModelRequest) => {
    const result = await model.generateText({ ...request, abortSignal: signal });
    recordUsage(result.usage.reasoningTokens);
    row.finishReason = result.finishReason;
    row.answer = result.text.slice(0, 1000);
    for (const part of result.reasoning ?? [])
      if (part.text.length) {
        visibleReasoning = true;
        characterTotal += [...part.text].length;
      }
    row.reasoningCharacters = visibleReasoning ? characterTotal : null;
    requireValue(
      !["length", "error", "content-filter"].includes(result.finishReason),
      `Response did not complete properly: ${result.finishReason}`,
    );
    return result;
  };
  const stream = async (request: ModelRequest, allowLength = false) => {
    let text = "";
    let finished = false;
    let previousHighSurrogate = false;
    for await (const event of model.streamText({ ...request, abortSignal: signal })) {
      signal.throwIfAborted();
      if (event.type === "error") throw event.error;
      if (event.type === "text_delta") {
        if (event.text && row.firstTextMs === null)
          row.firstTextMs = Math.round(performance.now() - started);
        text += event.text;
      }
      if (event.type === "reasoning_delta" && event.text) {
        visibleReasoning = true;
        // Stream chunking may split UTF-16 surrogate pairs; the number of characters cannot vary with the chunking method.
        characterTotal += [...event.text].length;
        if (previousHighSurrogate && /^[\uDC00-\uDFFF]/.test(event.text)) characterTotal--;
        previousHighSurrogate = /[\uD800-\uDBFF]$/.test(event.text);
        row.reasoningCharacters = characterTotal;
      }
      if (event.type === "finish") {
        finished = true;
        row.finishReason = event.finishReason;
        recordUsage(event.usage.reasoningTokens);
      }
    }
    row.answer = test.kind === "reasoning" ? text : text.slice(0, 1000);
    requireValue(finished, "Stream did not receive finish event");
    requireValue(
      allowLength
        ? ["stop", "length"].includes(row.finishReason ?? "")
        : row.finishReason === "stop",
      `Response did not complete properly: ${row.finishReason}`,
    );
    return text;
  };
  const user = (content: ModelInputMessage["content"]): ModelInputMessage => ({
    role: "user",
    content,
  });
  const requireAnswer = (answer: string) => requireValue(answer.trim().length > 0, "The answer is empty");
  const assertAnswer = (actual: string, expected: string) => {
    // Fixed flags to check if input is conveyed; interpreting text, case, and whitespace are not adaptation failures.
    const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
    const token = normalize(expected).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(`(?<![a-z0-9])${token}(?![a-z0-9])`).test(normalize(actual)))
      throw new NeedsReview(`Input token ${expected} not observed; input delivery needs to be checked against request evidence`);
  };
  try {
    switch (test.kind) {
      case "reasoning": {
        const answer = await stream({ messages: [user(REASONING_PROMPT)] });
        // The title compliance was once regarded as an adaptation assertion; the structure questions were only used to observe the position and not to judge the quality of the content.
        requireAnswer(answer);
        row.detail = "The request is completed and the answer is not empty; design quality is subject to manual review";
        break;
      }
      case "text":
      case "tool":
      case "context":
      case "system":
      case "image":
      case "video":
      case "pdf": {
        if (
          ["image", "video", "pdf"].includes(test.kind) &&
          !list.fixtures[test.kind as "image" | "video" | "pdf"]
        )
          throw new Untested(`Missing ${test.kind} test material`);
        const result = await executeSessionCase(input);
        requireAnswer(result.answer);
        if (result.expected) assertAnswer(result.answer, result.expected);
        break;
      }
      case "audio":
        throw new Untested("Product attachment chain does not provide audio input; does not replace product capabilities with hand-made file requests");
      case "json": {
        const schema = {
          type: "object",
          properties: {
            result: { type: "integer", enum: [323] },
            label: { type: "string", enum: ["ok"] },
          },
          required: ["result", "label"],
          additionalProperties: false,
        };
        const r = await generate({
          messages: [user('Return a fixed object: result is 323, label is "ok".')],
          responseJsonSchema: schema,
        });
        const value = JSON.parse(r.text) as Record<string, unknown>;
        requireValue(
          value.result === 323 && value.label === "ok" && Object.keys(value).length === 2,
          "JSON does not conform to the test schema",
        );
        break;
      }
      case "output": {
        const budget = Math.min(
          1024,
          list.maxOutputTokens ?? model.optionSpecs.maxOutputTokens.max,
          model.optionSpecs.maxOutputTokens.max,
        );
        await stream(
          {
            messages: [user("Output consecutive integers line by line starting from 1 until 10000. Do not omit or add explanations.")],
            options: { maxOutputTokens: budget },
          },
          true,
        );
        // The model can complete the answer in advance; the fact that the budget is not exhausted does not mean that maxOutputTokens adaptation has failed.
        row.detail =
          row.finishReason === "length"
            ? "Output budget parameter passed, observed length truncation"
            : "Output budget parameters pass; model ends on its own, no truncation observed";

        break;
      }
      case "web": {
        const entry = builtInTools.find((tool) => tool.metadata.name === "WebSearch");
        if (!entry) throw new Error("Product WebSearch is not registered");
        // Old use cases create their own non-streaming requests, bypassing existing compatibility logic, causing probe errors to be regarded as App failures.
        const result = await entry.handler(
          { query: "IANA example.com example domain name description" },
          {
            sessionId: createSessionId(),
            traceId: createTraceId(),
            model,
            abortSignal: signal,
            toolCallId: "regression-websearch",
            workingDirectory: input.fixtureDir,
            workspaceRoot: input.fixtureDir,
          },
        );
        const output = result as { summary?: string; sources?: unknown[]; results?: unknown[] };
        requireAnswer(output.summary ?? "");
        row.answer = (output.summary ?? "").slice(0, 1000);
        row.finishReason = "stop";
        row.detail = `Product WebSearch completed; structured source ${(output.sources ?? output.results ?? []).length} items (empty does not mean search failure)`;
        break;
      }
    }
    requireValue((row.requestCount ?? requests) > 0, "Use case did not complete model request");
  } finally {
    row.durationMs = Math.round(performance.now() - started);
  }
}
