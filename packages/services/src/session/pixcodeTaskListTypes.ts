import type { WorkspacePurpose, PixCodeTaskMeta } from "@pixcode/shared";

export type PixCodeTaskListKind = "pinned" | "archived" | "timeline" | "active";
export type PixCodeTaskListSortBy = "created" | "updated";

export interface PixCodeTaskListWorkspaceScope {
  workspacePath: string;
  workspaceIdentity?: string;
  workspacePurpose?: WorkspacePurpose;
}

export interface PixCodeTaskListQuery {
  kind: PixCodeTaskListKind | "all";
  /** The host is fully scoped by the storage owner and does not accept UI opened workspaces as history directories. */
  workspaceScopes: PixCodeTaskListWorkspaceScope[] | "host";
  sortBy: PixCodeTaskListSortBy;
  search?: string;
  limit?: number;
  /** Only these sessions are returned (for example, sharing management parses jump targets by source session ID); an empty array returns empty results. */
  taskIds?: readonly string[];
}

export type PixCodeTaskListItem = PixCodeTaskMeta & {
  searchSnippet?: string;
  searchSnippets?: string[];
};

export interface PixCodeTaskListResult {
  items: PixCodeTaskListItem[];
  total: number;
  hasMore: boolean;
}

export interface PixCodeWorkspaceEventSubscriptionParams {
  workspacePath: string;
  workspaceIdentity?: string;
}
