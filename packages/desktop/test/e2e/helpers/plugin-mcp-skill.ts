// Plugin MCP skill lifecycle e2e helper.
// Only in conversation-session/manual-review/pending/conversation-session-plugin-mcp-skill-*.test.ts
// These specs are used; before wdio starts, the corresponding
// The plugin installation record falls into <E2E_HOME>/.pixcode/cli/plugins/, and patch cli config.
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Reason for repair: URL.pathname on Windows is `/C:/...`, and becomes `C:\C:\...` after resolve.
// It is inconsistent with the real plug-in path written by wdio into the workspace configuration; fileURLToPath must be used to convert the local path.
const FIXTURES_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "fixtures",
  "plugin-mcp-skill",
);
const PLUGIN_ROOT = join(FIXTURES_ROOT, "e2e-plugin-mcp-ping");

export const PLUGIN_MCP_FIXTURE_DIR = FIXTURES_ROOT;
export const PLUGIN_MCP_PLUGIN_ROOT = PLUGIN_ROOT;
export const PLUGIN_MCP_PLUGIN_ID = "e2e-plugin-mcp-ping@e2e-fixture";
// Bugfix: When the agent adapter injects the MCP tool, the namespaced server name (`plugin:<name>:<server>`)
// Rewrite it into `mcp__plugin_<name>_<server>__<tool>` that conforms to the model API tool name constraints. This is the name actually sent to the model.
// See `apps/pixcode-cli/packages/adapters/src/mcp/descriptor.ts` with
// `apps/pixcode-cli/packages/adapters/src/mcp/index.ts:normalizeMcpToolDescriptor`.
export const PLUGIN_MCP_TOOL_NAME = "mcp__plugin_e2e-plugin-mcp-ping_ping__ping";
export const PLUGIN_MCP_MARKER_PREFIX = "E2E_PLUGIN_MCP_PING";
const TITLE_REQUEST_MARKER = "Generate a concise title";

/**
 * Read the request record captured by upstream replay, traverse the tools array, and assert whether the specified tool name is registered.
 * Strong evidence: Only when the plugin MCP server is actually listedTools, the agent will
 * `mcp__plugin_e2e-plugin-mcp-ping_ping__ping` is added to `body.tools[]` and sent to the model.
 */
export function captureArtifactAdvertisesToolName(requestJson: unknown, toolName: string): boolean {
  if (!requestJson || typeof requestJson !== "object") return false;
  const tools = (requestJson as { tools?: unknown }).tools;
  if (!Array.isArray(tools)) return false;
  return tools.some(
    (tool) =>
      tool !== null && typeof tool === "object" && (tool as { name?: unknown }).name === toolName,
  );
}

/**
 * Find the last capture request containing marker and export requestJson to the caller to continue asserting.
 * Go one step further than `countUpstreamRequests`: return record for easy reading of tools array.
 */
export async function findUpstreamRequestContaining(
  marker: string,
  timeoutMs = 30000,
  options?: { advertisedToolName?: string },
): Promise<{ method: string; path: string; requestJson: unknown } | null> {
  const capturePath = process.env.E2E_PROVIDER_CAPTURE_PATH?.trim();
  if (!capturePath) return null;
  const deadline = Date.now() + timeoutMs;
  let latest: { method: string; path: string; requestJson: unknown } | null = null;
  while (Date.now() < deadline) {
    const artifact = await readCaptureArtifact(capturePath);
    if (artifact) {
      for (const record of artifact.records) {
        if (
          containsText(record.requestJson, marker) &&
          !containsText(record.requestJson, TITLE_REQUEST_MARKER) &&
          (!options?.advertisedToolName ||
            captureArtifactAdvertisesToolName(record.requestJson, options.advertisedToolName))
        ) {
          latest = {
            method: record.method,
            path: record.path,
            requestJson: record.requestJson,
          };
        }
      }
    }
    // Reason for repair: The same initial prompt will trigger the main request and the title request concurrently, both of which contain markers.
    // But only the main request carries MCP tools and plug-in runtime content. Title request (system is Generate a concise title)
    // All are excluded. You must wait until the main request is placed, otherwise the title request may be obtained first and subsequent assertions may not be able to read the plug-in content.
    if (latest) return latest;
    await sleep(250);
  }
  return latest;
}

async function readCaptureArtifact(capturePath: string): Promise<{
  records: Array<{ method: string; path: string; requestJson: unknown }>;
} | null> {
  try {
    const raw = await readFile(capturePath, "utf-8");
    const parsed = JSON.parse(raw) as {
      records?: Array<{ method: string; path: string; requestJson?: unknown }>;
    };
    if (!parsed || !Array.isArray(parsed.records)) return null;
    return {
      records: parsed.records.map((record) => ({
        method: record.method,
        path: record.path,
        requestJson: record.requestJson ?? null,
      })),
    };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "ENOENT"
    ) {
      return null;
    }
    throw error;
  }
}

function containsText(value: unknown, expected: string): boolean {
  if (typeof value === "string") return value.includes(expected);
  if (Array.isArray(value)) return value.some((item) => containsText(item, expected));
  if (!value || typeof value !== "object") return false;
  return Object.values(value).some((child) => containsText(child, expected));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}
