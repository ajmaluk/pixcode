import { expect, it } from "vitest";
import { ToolSearchDeliverySchema } from "@pixcode/contracts";
import {
  ToolSearchAnnouncementSchema,
  ToolSearchMcpDeltaSchema,
} from "../../src/tool/search/contract.js";
it("does not widen the names contract when adding independent MCP state", () => {
  expect(
    ToolSearchAnnouncementSchema.safeParse({
      addedNames: [],
      removedNames: [],
      readdedNames: [],
      mcp: {},
    }).success,
  ).toBe(false);
  expect(
    ToolSearchMcpDeltaSchema.safeParse({ mcp: { pending: ["example"], failed: [] } }).success,
  ).toBe(true);
});

it("reads MCP metadata written with retired fields", () => {
  // Development sessions may have deleted fields; the status metadata is not strict and unknown fields are discarded when reading.
  const parsed = ToolSearchMcpDeltaSchema.safeParse({
    mcp: {
      pending: [],
      failed: [{ name: "broken", blocked: true, willRetry: true }],
      revoked: ["gone"],
    },
    retractedNames: ["mcp__gone__ping"],
    toolOrigins: { mcp__gone__ping: "gone" },
  });
  expect(parsed.success).toBe(true);
  expect(parsed.data).toEqual({ mcp: { pending: [], failed: [{ name: "broken" }] } });
});

it("reads delivery records and retractions written by a newer version", () => {
  // Downgraded reading: The new version may add fields to the delivery record and add cancellation reasons. Before the fix, strict and closed enums caused the entire record to be discarded.
  // The frozen resident definition becomes invalid (the request byte changes), and the announcement will be repeated after the revocation fact is lost.
  const delivery = ToolSearchDeliverySchema.safeParse({
    definitions: [
      {
        tool: { name: "mcp__res__ping", inputSchema: { type: "object" }, examples: [] },
        mcp: { serverName: "res", toolName: "ping", origin: "future" },
        frozenAt: 1,
      },
    ],
    strippedReferences: [{ toolCallId: "call", toolName: "ToolSearch", reason: "future" }],
    version: 2,
  });
  expect(delivery.data).toEqual({
    definitions: [
      {
        tool: { name: "mcp__res__ping", inputSchema: { type: "object" } },
        mcp: { serverName: "res", toolName: "ping" },
      },
    ],
    strippedReferences: [{ toolCallId: "call", toolName: "ToolSearch" }],
  });
  expect(
    ToolSearchMcpDeltaSchema.safeParse({
      retractedTools: [{ name: "mcp__gone__ping", cause: "future_cause" }],
    }).data,
  ).toEqual({ retractedTools: [{ name: "mcp__gone__ping", cause: "future_cause" }] });
});
