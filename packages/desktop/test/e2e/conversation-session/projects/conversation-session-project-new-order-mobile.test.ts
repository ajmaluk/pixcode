// PRO02 is independent as spec: it will create a new project, switch the current workspace and open the remote control pop-up window, and will not restore these states if it fails midway.
// Originally, it shared the same file with VP13. If PRO02 fails, VP13 will not be able to wait for the default workspace and will fail;
// Standalone specs reset the isolated HOME by beforeSession, no longer needing to restore state for subsequent use cases.
import { clearAppData } from "#e2e/helpers/desktop-app";
import { verifyNewProjectOrderOnMobile } from "#e2e/helpers/project-new-order";
import { restoreHandoffProbes } from "#e2e/helpers/remote-project-handoff-probe";

describe("Virtual project mobile shared-host new project sorting", () => {
  after(async () => {
    await restoreHandoffProbes();
    await clearAppData();
  });
  it("PRO02: New projects are inserted before desktop and mobile phones, retaining the old manual sequence and reload results", async function () {
    this.timeout(180_000);
    await verifyNewProjectOrderOnMobile();
  });
});
