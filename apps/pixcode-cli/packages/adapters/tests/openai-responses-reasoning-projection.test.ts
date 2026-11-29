import { describe, expect, it } from "vitest";
import type { ModelInputMessage } from "@pixcode/contracts";
import { toAiSdkMessages } from "../src/model/index.js";

type TransformOptions = NonNullable<Parameters<typeof toAiSdkMessages>[1]>;

const STATELESS_RESPONSES: TransformOptions = {
  providerKind: "openai",
  providerOptions: { apiFormat: "openai-responses", openai: { store: false } },
};

describe("OpenAI Responses reasoning playback projection", () => {
  it("Keep items with ciphertext by itemId, delete null and empty string ciphertext", () => {
    // Deleted blocks are sorted before output items, and the results do not rely on pruning of isolated reasoning.
    const parts = assistantParts(
      [
        // In streaming, only the last paragraph of summary has ciphertext: the previous paragraph of the same itemId must also be retained.
        reasoning(0, "rs_1", "r1 part 1"),
        reasoning(1, "rs_1", "r1 part 2", "enc_1"),
        // Old history and canceled streams do not have ciphertext; the empty string ciphertext SDK will not delete it and will send it out as it is.
        reasoning(3, "rs_0", "legacy", null),
        reasoning(4, "rs_e", "empty", ""),
        { type: "text", text: "answer", blockIndex: 5 },
        reasoning(6, "rs_2", "r2", "enc_2"),
      ],
      [toolCall("c1", 2), toolCall("c2", 7)],
      STATELESS_RESPONSES,
    );

    expect(parts).toEqual([
      reasoningPart("rs_1", "r1 part 1"),
      reasoningPart("rs_1", "r1 part 2", "enc_1"),
      toolCallPart("c1"),
      { type: "text", text: "answer" },
      reasoningPart("rs_2", "r2", "enc_2"),
      toolCallPart("c2"),
    ]);
  });

  it("When store is not false, reasoning with ciphertext is also deleted.", () => {
    const parts = assistantParts(
      [reasoning(0, "rs_1", "thought", "enc_1"), { type: "text", text: "answer", blockIndex: 1 }],
      [],
      { providerKind: "openai", providerOptions: { apiFormat: "openai-responses" } },
    );

    expect(parts).toEqual([{ type: "text", text: "answer" }]);
  });

  it("Delete reasoning without output items at the end of ordered entries", () => {
    const parts = assistantParts(
      [reasoning(0, "rs_a", "before call", "enc_a"), reasoning(2, "rs_b", "after call", "enc_b")],
      [toolCall("c1", 1)],
      STATELESS_RESPONSES,
    );

    expect(parts).toEqual([reasoningPart("rs_a", "before call", "enc_a"), toolCallPart("c1")]);
  });

  it("Delete all replies with only reasoning in the ordered entries.", () => {
    const parts = assistantParts(
      [reasoning(0, "rs_c", "part 1"), reasoning(1, "rs_c", "part 2", "enc_c")],
      [],
      STATELESS_RESPONSES,
    );

    expect(parts).toEqual([]);
  });

  it.each<[string, TransformOptions]>([
    ["Anthropic", { providerKind: "anthropic" }],
    [
      "OpenAI-compatible",
      {
        providerKind: "openai-compatible",
        providerOptions: { apiFormat: "openai-chat-completions" },
      },
    ],
    [
      "previousResponseId",
      {
        providerKind: "openai",
        providerOptions: {
          apiFormat: "openai-responses",
          openai: { previousResponseId: "resp_1" },
        },
      },
    ],
  ])("%s boundary does not clip the end of reasoning", (_name, options) => {
    const parts = assistantParts(
      [reasoning(0, "rs_a", "before call", "enc_a"), reasoning(2, "rs_b", "after call", "enc_b")],
      [toolCall("c1", 1)],
      options,
    );

    expect(parts.map((part) => part.type)).toEqual(["reasoning", "tool-call", "reasoning"]);
  });
});

function assistantParts(
  content: Extract<ModelInputMessage["content"], unknown[]>,
  toolCalls: NonNullable<ModelInputMessage["toolCalls"]>,
  options: TransformOptions,
): Array<{ type: string }> {
  const [assistant] = toAiSdkMessages([{ role: "assistant", content, toolCalls }], options);
  return assistant?.content as Array<{ type: string }>;
}

function reasoning(blockIndex: number, itemId: string, text: string, encrypted?: string | null) {
  return {
    type: "reasoning" as const,
    text,
    blockIndex,
    providerOptions: {
      openai: {
        itemId,
        ...(encrypted === undefined ? {} : { reasoningEncryptedContent: encrypted }),
      },
    },
  };
}

function reasoningPart(itemId: string, text: string, encrypted?: string) {
  return {
    type: "reasoning",
    text,
    providerOptions: {
      openai: {
        itemId,
        ...(encrypted === undefined ? {} : { reasoningEncryptedContent: encrypted }),
      },
    },
  };
}

function toolCall(id: string, blockIndex: number) {
  return { id, name: "Read", input: {}, blockIndex };
}

function toolCallPart(id: string) {
  return { type: "tool-call", toolCallId: id, toolName: "Read", input: {} };
}
