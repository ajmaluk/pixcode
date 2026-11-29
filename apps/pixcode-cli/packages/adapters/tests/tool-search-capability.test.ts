import { describe, expect, it } from "vitest";
import { resolveToolSearchCapability } from "../src/model/tool-search.js";

describe("ToolSearch provider capability", () => {
  it.each([
    // The account-coding-plan-api-key access type has been removed in the Provider refactoring (the schema remains only api-key | account).

    [{ type: "account", mode: "individual-coding-plan" }, true],
    [{ type: "account", mode: "team-coding-plan" }, true],
    [{ type: "api-key" }, false],
    [{ type: "account", mode: "start-plan" }, false],
    [{ type: "account", mode: "off-peak" }, false],
  ])("derives policy from access %j", (access, enabled) => {
    expect(resolveToolSearchCapability("anthropic-messages", access)).toEqual({
      protocolSupported: true,
      defaultEnabled: enabled,
    });
    expect(resolveToolSearchCapability("openai-chat-completions", access)).toEqual({
      protocolSupported: false,
      defaultEnabled: false,
    });
  });
});
