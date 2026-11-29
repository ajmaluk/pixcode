/**
 * Public contract for web-share-manage: server operations required by the share management page. Shared by real HTTP and dev mock implementations.
 * All methods treat the server response as the single source of truth; callers must not perform optimistic updates.
 */
import type {
  ConversationShareManagedItem,
  ConversationShareManagedList,
  ConversationShareManagedUpdateRequest,
  ConversationShareTtlOptions,
} from "@pixcode/shared";

export { CONVERSATION_SHARE_MANAGE_PAGE_SIZE } from "@pixcode/shared";

export interface ConversationShareManageApi {
  /** Read server-declared TTL bounds; returns undefined if undeclared, hiding TTL options on the management page. */
  ttlOptions(accessToken: string): Promise<ConversationShareTtlOptions | undefined>;
  /** List non-expired active/revoked shares for the signed-in user; pass next_cursor back verbatim. */
  list(accessToken: string, cursor?: string): Promise<ConversationShareManagedList>;
  /** Update access settings and/or TTL (ttl_ms measured from now); include at least one field. Returns the updated server view. */
  update(
    accessToken: string,
    shareId: string,
    change: ConversationShareManagedUpdateRequest,
  ): Promise<ConversationShareManagedItem>;
  /** Revoke a share; idempotent for already-revoked shares. */
  revoke(accessToken: string, shareId: string): Promise<ConversationShareManagedItem>;
  /** Restore a revoked share without changing TTL; idempotent for active shares. */
  restore(accessToken: string, shareId: string): Promise<ConversationShareManagedItem>;
  /** Delete a share permanently; idempotent on repeated deletion. */
  remove(accessToken: string, shareId: string): Promise<void>;
}
