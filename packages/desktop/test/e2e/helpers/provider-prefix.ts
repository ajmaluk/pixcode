import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";

export interface CapturedPrompt {
  model?: unknown;
  system?: unknown;
  tools?: unknown;
  messages: Array<{ role: string; content: unknown }>;
}

/** All parent requests are checked one by one for tool pairing, and adjacent requests can only append history and keep cache tags. */
export function assertParentRequestHistory(requests: CapturedPrompt[]): void {
  for (const [index, request] of requests.entries()) {
    assertCompleteToolHistory(request);
    if (index) assertProviderPrefix(requests[index - 1]!, request);
    else assertRequestCacheBreakpoint(request);
  }
}

function withoutCache(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutCache);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== "cache_control")
      .map(([key, nested]) => [key, withoutCache(nested)]),
  );
}

/** Historical and static tools remain stable; asynchronous MCP directories allow updates in ordinary steps. */
export function assertProviderPrefix(previous: CapturedPrompt, next: CapturedPrompt): void {
  assert.deepEqual(
    next.model,
    previous.model,
    "The parent model must not change when the subagent config changes",
  );
  assert.deepEqual(
    next.system,
    previous.system,
    "The parent system prompt and its cache markers must stay stable",
  );
  assertProviderToolContracts(previous.tools, next.tools);
  assertProviderMessageHistory(previous, next);
  assertRequestCacheBreakpoint(previous);
  assertRequestCacheBreakpoint(next);
}

export function assertProviderToolContracts(previous: unknown, next: unknown): void {
  const before = withoutCache(previous);
  const after = withoutCache(next);
  assert.ok(
    Array.isArray(before) && Array.isArray(after),
    "The request must include the tool list",
  );
  // MCP background connections and cold restores change members; remaining definitions and tools of the same name that are still visible cannot be overwritten by this.
  const isStatic = (tool: { name: string }) =>
    !tool.name.startsWith("mcp__") && tool.name !== "WaitForMcpServers";
  assert.deepEqual(
    after.filter(isStatic),
    before.filter(isStatic),
    "Built-in tool definitions must stay stable",
  );
  for (const tool of before) {
    const current: unknown = after.find((candidate) => candidate.name === tool.name);
    if (current)
      assert.deepEqual(
        current,
        tool,
        `The definition of existing tool ${tool.name} must stay stable`,
      );
  }
}

/** Child configuration changes allow headers to be changed, and existing conversation messages must still be kept intact. */
export function assertProviderMessageHistory(previous: CapturedPrompt, next: CapturedPrompt): void {
  assert.ok(next.messages.length >= previous.messages.length, "History messages must not shrink");
  for (const [index, before] of previous.messages.entries()) {
    const after = next.messages[index]!;
    if (isDeepStrictEqual(withoutCache(before), withoutCache(after))) continue;
    // Adjacent users will be merged by the provider, and only blocks are allowed to be appended to the end of the original last user.
    assert.equal(index, previous.messages.length - 1, `History message ${index} was rewritten`);
    assert.equal(before.role, "user", "Only the last user message may be extended");
    assert.equal(after.role, "user");
    assert.ok(Array.isArray(before.content) && Array.isArray(after.content));
    assert.ok(after.content.length > before.content.length, "Only user blocks may be appended");
    assert.deepEqual(
      withoutCache(after.content.slice(0, before.content.length)),
      withoutCache(before.content),
    );
  }
}

export function assertRequestCacheBreakpoint(request: CapturedPrompt): void {
  const lastIndex = request.messages.findLastIndex((message) => message.role !== "system");
  assert.ok(lastIndex >= 0);
  const content = request.messages[lastIndex]!.content;
  assert.ok(Array.isArray(content) && content.length > 0);
  assert.deepEqual(
    content.at(-1)?.cache_control,
    { type: "ephemeral" },
    "The cache breakpoint must be preserved at the end of the last non-system message",
  );
}

export function assertCompleteToolHistory(request: CapturedPrompt): void {
  const pending = new Set<string>();
  for (const message of request.messages) {
    if (message.role === "system")
      assert.equal(pending.size, 0, "MCS must not insert an incomplete tool batch");
    if (!Array.isArray(message.content)) continue;
    for (const block of message.content) {
      if (block.type === "tool_use") {
        assert.ok(!pending.has(block.id), "Duplicate tool_use");
        pending.add(block.id);
      }
      if (block.type === "tool_result")
        assert.ok(pending.delete(block.tool_use_id), "tool_result is missing tool_use");
    }
  }
  assert.equal(pending.size, 0, "The provider request has a missing tool_result");
}
