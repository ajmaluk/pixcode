import { describe, expect, it } from "vitest";
import { createModelId, createModelProviderId, type ModelInputMessage } from "@pixcode/contracts";
import { normalizeReasoningHistory } from "../src/model/reasoning-history-normalization.js";

const MODEL_ID = createModelId("GLM-5.3");
// PixCode no longer registers the built-in account package Provider group (REASONING_PROVIDER_GROUPS is empty),
// Inference replay only considers "exactly the same providerId" as compatible; here the use case is pinned according to this semantics.
const PROVIDER_IDS = [
  "builtin:pixcode-coding-plan",
  "account:pixcode-individual-coding-plan",
  "account:pixcode-team-coding-plan",
  "builtin:account-provider-coding-plan",
  "custom-a",
];
const compatiblePairs = PROVIDER_IDS.map((id) => [id, id] as const);

describe("reasoning replay provider identity", () => {
  it.each(compatiblePairs)("preserves history and cache metadata: %s -> %s", (source, target) => {
    const messages = history(source);
    const before = structuredClone(messages);
    expect(normalizeReasoningHistory(messages, identity(target))).toBe(messages);
    expect(messages).toEqual(before);
  });

  it.each([
    ["builtin:pixcode-coding-plan", "account:pixcode-individual-coding-plan"],
    ["builtin:account-provider-coding-plan", "account:pixcode-team-coding-plan"],
    ["account:pixcode-individual-coding-plan", "account:pixcode-team-coding-plan"],
    ["custom-a", "custom-b"],
    ["custom-coding-plan", "account:pixcode-individual-coding-plan"],
    ["account:pixcode-team-coding-plan-extra", "account:pixcode-team-coding-plan"],
    ["builtin:pixcode-unknown-plan", "account:pixcode-team-coding-plan"],
    ["account:pixcode-start-plan", "account:pixcode-team-coding-plan"],
    ["account:pixcode-off-peak", "account:pixcode-team-coding-plan"],
    ["acme-api", "account:pixcode-team-coding-plan"],
  ])("keeps distinct providers isolated: %s -> %s", (source, target) => {
    expectStripped(history(source), identity(target));
    expectStripped(history(target), identity(source));
  });

  it.each([["builtin:pixcode-coding-plan", "builtin:pixcode-coding-plan"]] as const)(
    "still strips across model IDs: %s -> %s",
    (source, target) => {
      expectStripped(history(source), { ...identity(target), modelId: createModelId("GLM-5.2") });
    },
  );

  it("keeps identical custom provider identities compatible", () => {
    const messages = history("custom-a");
    expect(normalizeReasoningHistory(messages, identity("custom-a"))).toBe(messages);
  });
});

function identity(providerId: string) {
  return { providerId: createModelProviderId(providerId), modelId: MODEL_ID };
}

function history(providerId: string): ModelInputMessage[] {
  return [
    { role: "user", content: "Read the file" },
    {
      role: "assistant",
      ...identity(providerId),
      cacheControl: { type: "ephemeral" },
      content: [
        {
          type: "reasoning",
          text: "signed",
          providerOptions: { anthropic: { signature: " sig\n" } },
        },
        { type: "reasoning", text: "", providerOptions: { anthropic: { redactedData: "opaque" } } },
        { type: "reasoning", text: "unsigned" },
        { type: "text", text: "Reading" },
      ],
      toolCalls: [{ id: "read", name: "Read", input: { file_path: "file.txt" } }],
    },
    { role: "tool", toolCallId: "read", toolName: "Read", content: "File contents" },
    { role: "user", content: "Continue" },
  ];
}

function expectStripped(messages: ModelInputMessage[], target: ReturnType<typeof identity>) {
  const before = structuredClone(messages);
  const projected = normalizeReasoningHistory(messages, target);
  expect(projected).toEqual([
    messages[0],
    {
      ...messages[1],
      content: [
        { type: "reasoning", text: "unsigned" },
        { type: "text", text: "Reading" },
      ],
    },
    ...messages.slice(2),
  ]);
  expect(messages).toEqual(before);
}
