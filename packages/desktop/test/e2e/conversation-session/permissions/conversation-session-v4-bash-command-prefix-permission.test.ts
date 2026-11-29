// BPR01/BPR02: Bash projects always allow AST command prefix instead of full command string.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData } from "#e2e/helpers/desktop-app";
import { resolveE2ERuntimePath } from "#e2e/helpers/e2e-runtime-paths";
import {
  approveV4Permission,
  approveV4PermissionAlways,
  getV4PaneSnapshot,
  getV4PermissionRuleScopes,
  hasV4PermissionDialog,
  prepareV4ConversationE2E,
  sendV4Prompt,
  waitForV4PermissionDialog,
  waitForV4TimelineContaining,
} from "#e2e/helpers/v4-conversation";

const BPR_PROJECT_DIR = resolveE2ERuntimePath(
  "conversation-session-v4-bash-command-prefix-permission",
);

describe("v4 Bash command prefix project permissions", () => {
  before(async () => {
    // beforeSession has installed pnpm shim in the case directory; only the package fixture is added here, and the entire directory cannot be deleted.
    await mkdir(BPR_PROJECT_DIR, { recursive: true });
    await writeFile(
      join(BPR_PROJECT_DIR, "package.json"),
      JSON.stringify({
        private: true,
        scripts: {
          lint: "node -e \"console.log('lint-ok')\"",
          test: "node -e \"console.log('test-ok')\"",
        },
      }),
    );
  });

  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
    await rm(BPR_PROJECT_DIR, { recursive: true, force: true });
  });

  it("Display and persist script prefix; reuse with script, sibling script continues to ask", async () => {
    await prepareV4ConversationE2E();

    await sendV4Prompt("E2E_BPR_PREFIX_FIRST run the lint script");
    await waitForV4PermissionDialog();
    const firstScopes = await getV4PermissionRuleScopes();
    expect(firstScopes).toHaveLength(1);
    expect(firstScopes[0]?.kind).toBe("prefix");
    expect(firstScopes[0]?.text).toContain("pnpm run lint …");
    expect(await approveV4PermissionAlways()).toBe(true);
    await waitForV4TimelineContaining("E2E_BPR_PREFIX_FIRST_DONE", 60000);

    let sameScriptPrompted = false;
    await sendV4Prompt("E2E_BPR_PREFIX_SAME same script with different arguments");
    await browser.waitUntil(
      async () => {
        sameScriptPrompted ||= await hasV4PermissionDialog();
        return (await getV4PaneSnapshot()).timelineText.includes("E2E_BPR_PREFIX_SAME_DONE");
      },
      {
        timeout: 60000,
        timeoutMsg: "Same script with different arguments did not auto-execute and finish",
      },
    );
    expect(sameScriptPrompted).toBe(false);

    await sendV4Prompt("E2E_BPR_PREFIX_SIBLING run the sibling test script");
    await waitForV4PermissionDialog();
    const siblingScopes = await getV4PermissionRuleScopes();
    expect(siblingScopes[0]?.kind).toBe("prefix");
    expect(siblingScopes[0]?.text).toContain("pnpm run test …");
    expect(await approveV4Permission()).toBe(true);
    await waitForV4TimelineContaining("E2E_BPR_PREFIX_SIBLING_DONE", 60000);
  });
});
