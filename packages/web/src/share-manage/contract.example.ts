/**
 * Standard web-share-manage usage example: revoke a share and replace the local row with the server-returned view.
 */
import type { ConversationShareManagedItem } from "@pixcode/shared";
import type { ConversationShareManageApi } from "./contract.js";

export async function exampleRevokeShare(
  api: ConversationShareManageApi,
  accessToken: string,
  items: readonly ConversationShareManagedItem[],
  shareId: string,
): Promise<ConversationShareManagedItem[]> {
  const updated = await api.revoke(accessToken, shareId);
  return items.map((item) => (item.share_id === shareId ? updated : item));
}
