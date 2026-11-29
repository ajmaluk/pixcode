/** Only the read-only views required for parsing are described; the tab's life cycle is still managed by the window store. */
export interface ConversationWorkspaceTab {
  readonly kind: "workspace";
  readonly workspacePath: string;
  readonly workspaceIdentity?: string;
  readonly workspacePurpose?: "project" | "conversation";
  readonly remoteSessionId?: string;
  /** Only used to determine the remote tab; the old remote tab with only remoteTarget cannot unbind the project. */
  readonly remoteTarget?: unknown;
}

export interface ConversationWorkspaceTarget {
  workspacePath: string;
  /** Use the existing stable identity on the remote end; continue to use the workspacePath fallback locally. */
  workspaceIdentity?: string;
}

/** Root injects an existing operation; does not transfer ownership of the store, connection, or persistence. */
export interface ConversationWorkspaceTargetParams {
  getTabs: () => readonly (ConversationWorkspaceTab | { readonly kind: "settings" })[];
  activeWorkspacePath: string | null;
  activeWorkspaceIdentity: string | null;
  getRemoteSessionSourceServerId?: (remoteSessionId: string) => string | undefined;
  openRemoteConversation?: (remoteSessionId: string, sourceServerId?: string) => Promise<void>;
  resolveLocalConversationWorkspacePath: () => Promise<string>;
}

/**
 * Already returned directly during local conversation; the remote end refused to unbind the project.
 * Reject when the port fails, the source is unknown or the target is missing, and does not fall back to the local. Retries are taken over by opening the port;
 * The parser does not send events, does not write persistence, and does not save any request status.
 */
export type ResolveConversationWorkspaceTarget = (
  params: ConversationWorkspaceTargetParams,
) => Promise<ConversationWorkspaceTarget>;
