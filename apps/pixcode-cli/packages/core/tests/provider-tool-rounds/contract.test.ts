import { describe, expect, it } from "vitest";
import type { ModelToolCall } from "@pixcode/contracts";
import {
  createProviderToolRoundEntries,
  hasProviderToolRoundContent,
  isProviderExecutedToolPartMetadata,
  providerToolOutputText,
  providerToolRoundsCompactGroupKey,
  withCompactGroupKey,
  type ProviderToolRound,
} from "../../src/runtime/provider-tool-rounds/contract.js";

const toolCall: ModelToolCall = {
  id: "call_image",
  name: "analyze_image",
  input: { imageSource: "https://cdn.example.test/shot.png" },
  providerExecuted: true,
};

// For end-to-end behavior (streaming rounds, drop disks, card events, cold recovery), see adapters/tests/provider-builtin-tool-rounds.test.ts.
describe("provider-tool-rounds contract", () => {
  it("replays a completed round as assistant tool_use followed by its tool result", () => {
    const round: ProviderToolRound = {
      messageId: "msg_provider_round",
      reasoning: [],
      text: "look at the image",
      toolCall,
      result: { output: "Order Console", isError: false },
    };
    const entries = createProviderToolRoundEntries([round]);
    expect(entries.map((entry) => "message" in entry && entry.message.role)).toEqual([
      "assistant",
      "tool",
    ]);
    expect(entries[0]).toMatchObject({
      message: { content: "look at the image", toolCalls: [{ id: "call_image", name: "analyze_image" }] },
    });
    expect(entries[1]).toMatchObject({
      message: { toolCallId: "call_image", content: "Order Console", isError: false },
    });
  });

  it("replays an interrupted round without a dangling tool_use", () => {
    const entries = createProviderToolRoundEntries([
      { messageId: "msg_provider_round", reasoning: [], text: "look at the image", toolCall },
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ message: { role: "assistant", content: "look at the image" } });
    expect("message" in entries[0]! && entries[0].message.toolCalls).toBeUndefined();
  });

  it("normalizes provider tool output and recognizes the persisted marker", () => {
    expect(
      providerToolOutputText([
        { type: "text", text: "a" },
        { type: "text", text: "b" },
      ]),
    ).toBe("ab");
    expect(isProviderExecutedToolPartMetadata({ providerExecuted: true })).toBe(true);
    expect(isProviderExecutedToolPartMetadata({})).toBe(false);
    expect(hasProviderToolRoundContent([])).toBe(false);
  });

  it("tags every assistant entry of one stored response with the same compact group key", () => {
    const round: ProviderToolRound = {
      messageId: "msg_provider_round",
      reasoning: [],
      text: "look at the image",
      toolCall,
      result: { output: "Order Console", isError: false },
    };
    const key = providerToolRoundsCompactGroupKey([round]);
    // The key is a persistent message ID, not a tool call ID that is unique within a single response.
    expect(key).toBe("msg_provider_round");
    expect(providerToolRoundsCompactGroupKey([])).toBeUndefined();
    const entries = withCompactGroupKey(createProviderToolRoundEntries([round]), key);
    expect(entries.map((entry) => "compactGroupKey" in entry && entry.compactGroupKey)).toEqual([
      key,
      false,
    ]);
    // There will be no keystrokes when there is no round, and each assistant will remain in its own group.
    expect(withCompactGroupKey(entries, undefined)).toEqual(entries);
  });
});
