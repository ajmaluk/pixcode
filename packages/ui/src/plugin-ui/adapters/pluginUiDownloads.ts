import type { PluginUiHostScope } from "@/plugin-ui/app/pluginUiHostController.js";
import type { PluginUiInteractionCallbacks } from "@/plugin-ui/app/pluginUiInteractionPorts.js";
import type { PluginUiPresentation } from "@/plugin-ui/contract.js";
import type { IPluginUiBridgeService, PluginUiReadResourceResult } from "@pixcode/services";
import type { IPlatformService, SaveFileRequest, SaveFileResult } from "@pixcode/shared";
import type { McpAppsDownloadFileItem } from "@pixcode/shared/mcp-apps";
import { MCP_APPS_DOWNLOAD_FILE_MAX_BYTES } from "@pixcode/shared/mcp-apps";
import {
  decodedBase64Length,
  planPluginUiDownload,
  resolvePluginUiDownloadFileName,
} from "../domain/pluginUiDownloadFile.js";

export interface PluginUiDownloadHandlerDeps {
  /** Desktop IPlatformService.saveFile: native save as dialog box; do another 50 MiB and file name verification on the main side. */
  saveFile(payload: SaveFileRequest): Promise<SaveFileResult>;
  /** Items with only uri (ResourceLink / EmbeddedResource without content) are first read by the same plug-in server. */
  readResource(uri: string): Promise<PluginUiReadResourceResult>;
}

const rpcError = (code: number, message: string) => Object.assign(new Error(message), { code });

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value.replace(/\s+/g, ""));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/**
 * Host implementation of `ui/download-file { contents }`. Analyze the content one by one → pop up the save box one by one (multiple items multiple times),
 * No user gesture is required (it's agreed: the save box itself is the confirmation). Any item cancellation/writing failure → `{ isError: true }` (official SDK semantics),
 * Parameter-level error (exceeding 50 MiB, illegal blob, link resource has no content) → -32602; failure to read the resource will be thrown to the page with -32603.
 */
/**
 * DownloadFile interaction of the host instance: only provided by the platform with native saveFile (desktop); the link item is read through the readResource of the plug-in server.
 * Returning undefined means that this instance does not declare the downloadFile capability, and the port returns -32601 (the same rule as other interactive callbacks).
 */
export function createPluginUiDownloadInteraction(input: {
  platform: Pick<IPlatformService, "saveFile"> | null;
  bridge: Pick<IPluginUiBridgeService, "readResource">;
  scope: PluginUiHostScope;
  getInstance(): import("@pixcode/shared/mcp-apps").McpAppInstance;
  presentation: Pick<PluginUiPresentation, "pluginId" | "serverName">;
}): Required<Pick<PluginUiInteractionCallbacks, "onDownloadFile">> | undefined {
  const saveFile = input.platform?.saveFile;
  if (!saveFile) return undefined;
  const { scope, presentation } = input;
  return {
    onDownloadFile: createPluginUiDownloadHandler({
      saveFile: (payload) => saveFile.call(input.platform, payload),
      readResource: (uri) =>
        input.bridge.readResource({
          instance: input.getInstance(),
          workspacePath: scope.workspacePath,
          ...(scope.workspaceIdentity ? { workspaceIdentity: scope.workspaceIdentity } : {}),
          sessionId: scope.sessionId,
          pluginId: presentation.pluginId,
          serverName: presentation.serverName,
          uri,
        }),
    }),
  };
}

export function createPluginUiDownloadHandler(deps: PluginUiDownloadHandlerDeps) {
  const resolveBytes = async (
    plan: ReturnType<typeof planPluginUiDownload>,
  ): Promise<{ data: ArrayBuffer; name: string }> => {
    const source = plan.source;
    if (source.kind === "text") {
      return { data: toArrayBuffer(new TextEncoder().encode(source.text)), name: plan.name };
    }
    if (source.kind === "blob") {
      if (decodedBase64Length(source.blob) > MCP_APPS_DOWNLOAD_FILE_MAX_BYTES) {
        throw rpcError(
          -32602,
          `file_too_large: ${plan.name} exceeds ${MCP_APPS_DOWNLOAD_FILE_MAX_BYTES} bytes`,
        );
      }
      try {
        return { data: toArrayBuffer(decodeBase64(source.blob)), name: plan.name };
      } catch {
        throw rpcError(-32602, `invalid_blob: ${plan.name} is not valid base64`);
      }
    }
    const result = await deps.readResource(source.uri);
    const content = result.contents.find((entry) => entry.uri === source.uri) ?? result.contents[0];
    if (!content || (typeof content.text !== "string" && typeof content.blob !== "string")) {
      throw rpcError(-32602, `resource_not_found: ${source.uri} has no downloadable content`);
    }
    // The file name/mimeType of the linked item is based on the read resource and the extension is completed.
    const name = resolvePluginUiDownloadFileName(
      { name: plan.name, mimeType: plan.mimeType ?? content.mimeType },
      0,
    );
    return resolveBytes({
      name,
      mimeType: plan.mimeType ?? content.mimeType,
      source:
        typeof content.text === "string"
          ? { kind: "text", text: content.text }
          : { kind: "blob", blob: content.blob as string },
    });
  };

  return async (contents: McpAppsDownloadFileItem[]): Promise<{ isError?: boolean }> => {
    let failed = false;
    for (const [index, item] of contents.entries()) {
      const { data, name } = await resolveBytes(planPluginUiDownload(item, index));
      if (data.byteLength === 0 || data.byteLength > MCP_APPS_DOWNLOAD_FILE_MAX_BYTES) {
        throw rpcError(
          -32602,
          `file_too_large: ${name} must be 1..${MCP_APPS_DOWNLOAD_FILE_MAX_BYTES} bytes`,
        );
      }
      const saved = await deps.saveFile({ data, suggestedName: name });
      if (!saved.success) failed = true;
    }
    return failed ? { isError: true } : {};
  };
}
