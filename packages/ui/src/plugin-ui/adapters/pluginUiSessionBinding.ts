import type {
  PluginUiSessionScope,
  PluginUiSessionActions,
  PluginUiSessionCommandPort,
} from "@/plugin-ui/contract.js";
import { buildPluginUiImageFileName } from "../domain/pluginUiImageBlocks.js";

/** Session actions are uniformly translated into ACK; status and sending configuration are always managed by the original session entrance. */
export function createPluginUiSessionActions(
  _scope: PluginUiSessionScope,
  port: PluginUiSessionCommandPort,
): PluginUiSessionActions {
  return {
    async sendFollowUp({ prompt, source, images }) {
      // S3: Upload the picture first and get the ref (same link as pasting the screenshot). If the upload fails, the entire picture will not be sent.
      const attachments = [];
      for (const [index, image] of (images ?? []).entries()) {
        attachments.push(
          await port.uploadAttachment({
            fileName: buildPluginUiImageFileName(
              source.kind === "pluginUi" ? source.pluginId : "gen-ui",
              index,
              image.mimeType,
            ),
            mime: image.mimeType,
            dataBase64: image.dataBase64,
          }),
        );
      }
      const result = await port.sendText(prompt, {
        source,
        ...(attachments.length > 0 ? { attachments } : {}),
      });
      // Repair: The original sending entry returns undefined after normal ACK; the sent message cannot be mistakenly reported as failure.
      if (result === "blocked" || result === "confirmationRequired")
        throw new Error("Session is not ready to accept input");
    },
  };
}
