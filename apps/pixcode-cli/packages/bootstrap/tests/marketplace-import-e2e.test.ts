// E2E: Verify the latest commit of "custom marketplace import" (feat: add custom marketplace source import popover)
// The actual agent link reached.
//
// UI side link: AddMarketplacePopover -> PluginsSection.onAddMarketplace
//   -> pluginManagementStore.addMarketplace(source) -> agentService.addPluginMarketplace
//   -> Protocol plugins/marketplace/add -> server.ts dispatch -> Facade verified by this document.
//
// This test directly drives the agent side facade addPixCodePluginMarketplace and feeds the "free text string" that the popover will deliver as it is.
// Override parseMarketplaceSourceInput -> loadMarketplaceFromSource (read manifest / real git clone) -> drop disk,
// Use getPixCodePluginsOverview to review again (equivalent to UI refresh after the popover is closed to see the new market).
// Each use case has independent temporary storageRoot isolation. For real external network import use cases, see marketplace-import-network.test.ts.
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { addViaFacade } from "./marketplace-import-e2e-fixture.js";

describe("marketplace custom import E2E (real agent facade)", () => {
  it("Illegal source: facade throws an error (drives store failed branch -> returns false -> popover retains input), and does not accidentally place the disk", async () => {
    const base = await mkdtemp(join(tmpdir(), "pixcode-e2e-invalid-"));
    const storageRoot = join(base, "storage");
    try {
      // A non-existent local path was randomly typed in the popover.
      await expect(
        addViaFacade("./definitely-not-a-real-marketplace-xyz", storageRoot, base),
      ).rejects.toThrow();
      // Should not be written on failure known_marketplaces.json.
      expect(existsSync(join(storageRoot, "known_marketplaces.json"))).toBe(false);
    } finally {
      await rm(base, { force: true, recursive: true });
    }
  });
});
