import { describe, expect, it } from "vitest";

import { workspaceMcpTrustModule } from "./module.js";

// The contract test only imports the contract and module, and does not know who implements it; the same test should run both the real implementation and the cross-process agent.
describe("workspace-mcp-trust contract", () => {
  it("declares its module manifest", () => {
    expect(workspaceMcpTrustModule.id).toBe("workspace-mcp-trust");
  });
});
