import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { clearAppData, DEFAULT_WORKSPACE, getE2EAppDataPaths } from "#e2e/helpers/desktop-app";
import {
  getPluginReferenceCatalog,
  restartPluginLifecycleApp,
} from "#e2e/helpers/plugin-management-lifecycle";
import {
  captureArtifactAdvertisesToolName,
  findUpstreamRequestContaining,
  PLUGIN_MCP_PLUGIN_ID,
  PLUGIN_MCP_TOOL_NAME,
} from "#e2e/helpers/plugin-mcp-skill";
import { waitForToolCallBlockByToolName } from "#e2e/helpers/conversation-session-tool";
import {
  prepareV4ConversationE2E,
  selectV4TaskById,
  sendV4Prompt,
  waitForV4AssistantMessageContaining,
  getV4PaneSnapshot,
} from "#e2e/helpers/v4-conversation";
import { startDraftFromProject } from "#e2e/helpers/project-sidebar";
import { waitForUpstreamRequestContaining } from "#e2e/helpers/conversation-session-network";
import { ensureToolCrossProductFullAccessMode } from "#e2e/helpers/conversation-session-tool-cross-product";

const RESIDENT_MARKER = "E2E_WPL_008_RESIDENT_ENABLED";
const NEW_SESSION_MARKER = "E2E_WPL_008_NEW_SESSION_DISABLED";
const COLD_RESUME_MARKER = "E2E_WPL_008_COLD_RESUME_DISABLED";
const RESIDENT_REPLY = "wpl-008-resident-ok";
const NEW_SESSION_REPLY = "wpl-008-new-session-ok";
const COLD_RESUME_REPLY = "wpl-008-cold-resume-ok";

describe("WPL-008 Workspace Plugin resident freeze and cold resume E2E", () => {
  after(async () => {
    await browser.electron.restoreAllMocks();
    await clearAppData();
  });

  it("freezes resident S1, reloads new S2, and cold-resumes S1 with the new config", async function () {
    this.timeout(300000);

    await prepareV4ConversationE2E();
    await ensureToolCrossProductFullAccessMode();
    // An empty draft of the project has been entered in the preparation phase; setting permissions and then creating a new project will lose the full-access selection of the draft.
    await sendV4Prompt(
      `${RESIDENT_MARKER}: Call ${PLUGIN_MCP_TOOL_NAME} exactly once, then reply with exactly ${RESIDENT_REPLY}.`,
    );
    await assertPluginToolAdvertisementAndCompletion(RESIDENT_MARKER, RESIDENT_REPLY);

    const residentSessionId = (await getV4PaneSnapshot()).sessionId;
    expect(residentSessionId).not.toBeNull();
    if (!residentSessionId) return;

    const residentCatalog = await getPluginReferenceCatalog({ sessionId: residentSessionId });
    expect(residentCatalog.authority).toBe("session");
    expectPluginCatalogState(residentCatalog.plugins, true);

    await disableWorkspacePlugin();

    const workspaceCatalog = await getPluginReferenceCatalog();
    expect(workspaceCatalog.authority).toBe("workspace");
    expectPluginCatalogState(workspaceCatalog.plugins, false);

    // The Session-owned catalog of the same resident App does not hot load new configurations.
    const stillResidentCatalog = await getPluginReferenceCatalog({ sessionId: residentSessionId });
    expectPluginCatalogState(stillResidentCatalog.plugins, true);

    await startDraftFromProject(DEFAULT_WORKSPACE);
    await sendV4Prompt(
      `${NEW_SESSION_MARKER}: Do not call tools; reply with exactly ${NEW_SESSION_REPLY}.`,
    );
    await assertPluginToolNotAdvertised(NEW_SESSION_MARKER);
    await waitForV4AssistantMessageContaining(NEW_SESSION_REPLY);

    // Completely restart Desktop/Host/CLI and then open S1 to prove that cold resume reads the current Workspace configuration when rebuilding the app.
    await restartPluginLifecycleApp();
    await selectV4TaskById(residentSessionId);
    await browser.waitUntil(
      async () => (await getV4PaneSnapshot()).sessionId === residentSessionId,
      { timeout: 60000, timeoutMsg: `S1 did not restore after cold resume: ${residentSessionId}` },
    );
    const coldCatalog = await waitForSessionPluginReferenceCatalog(residentSessionId);
    expect(coldCatalog.authority).toBe("session");
    expectPluginCatalogState(coldCatalog.plugins, false);

    await sendV4Prompt(
      `${COLD_RESUME_MARKER}: Do not call tools; reply with exactly ${COLD_RESUME_REPLY}.`,
    );
    await assertPluginToolNotAdvertised(COLD_RESUME_MARKER);
    await waitForV4AssistantMessageContaining(COLD_RESUME_REPLY);
  });
});

async function disableWorkspacePlugin(): Promise<void> {
  const { workspace } = getE2EAppDataPaths();
  const configPath = join(workspace, ".pixcode", "config.json");
  const config = JSON.parse(await readFile(configPath, "utf8")) as {
    plugins?: { enabledPlugins?: Record<string, boolean> };
  };
  await writeFile(
    configPath,
    `${JSON.stringify(
      {
        ...config,
        plugins: {
          ...config.plugins,
          enabledPlugins: {
            ...config.plugins?.enabledPlugins,
            [PLUGIN_MCP_PLUGIN_ID]: false,
          },
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
}

async function assertPluginToolAdvertisementAndCompletion(
  marker: string,
  expectedReply: string,
): Promise<void> {
  await waitForUpstreamRequestContaining(marker, 60000);
  const requestRecord = await findUpstreamRequestContaining(marker, 60000, {
    advertisedToolName: PLUGIN_MCP_TOOL_NAME,
  });
  expect(requestRecord).not.toBeNull();
  if (!requestRecord) return;
  expect(captureArtifactAdvertisesToolName(requestRecord.requestJson, PLUGIN_MCP_TOOL_NAME)).toBe(
    true,
  );
  // Both resident and cold recovery use cases must be able to observe collapsed tool records.
  await waitForToolCallBlockByToolName(PLUGIN_MCP_TOOL_NAME, 60000);
  await waitForV4AssistantMessageContaining(expectedReply);
}

function expectPluginCatalogState(
  plugins: Awaited<ReturnType<typeof getPluginReferenceCatalog>>["plugins"],
  enabled: boolean,
): void {
  const plugin = plugins.find((entry) => entry.pluginId === PLUGIN_MCP_PLUGIN_ID);
  expect(plugin).toBeDefined();
  expect(plugin?.enabled).toBe(enabled);
  if (!enabled) {
    expect(plugin?.mcpServerNames).toEqual([]);
  }
}

async function waitForSessionPluginReferenceCatalog(
  sessionId: string,
): Promise<Awaited<ReturnType<typeof getPluginReferenceCatalog>>> {
  let catalog: Awaited<ReturnType<typeof getPluginReferenceCatalog>> | undefined;
  await browser.waitUntil(
    async () => {
      try {
        catalog = await getPluginReferenceCatalog({ sessionId });
        return true;
      } catch (error) {
        // During cold resume, the Renderer will first restore the selected state, and the CLI App will then complete the session/resume;
        // Only treat this explicit transient state as not ready, other protocol errors are immediately exposed.
        if (
          error instanceof Error &&
          error.message.includes(`Session is not active: ${sessionId}`)
        ) {
          return false;
        }
        throw error;
      }
    },
    {
      interval: 250,
      timeout: 60000,
      timeoutMsg: `Plugin catalog was not ready after S1 cold resume: ${sessionId}`,
    },
  );
  if (!catalog) throw new Error(`Plugin catalog is missing after S1 cold resume: ${sessionId}`);
  return catalog;
}

async function assertPluginToolNotAdvertised(marker: string): Promise<void> {
  await waitForUpstreamRequestContaining(marker, 60000);
  const requestRecord = await findUpstreamRequestContaining(marker, 60000);
  expect(requestRecord).not.toBeNull();
  if (!requestRecord) return;
  expect(captureArtifactAdvertisesToolName(requestRecord.requestJson, PLUGIN_MCP_TOOL_NAME)).toBe(
    false,
  );
}
