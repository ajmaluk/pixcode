import type { ReactElement } from "react";
import type { PixCodeTaskMeta } from "@pixcode/shared";

/**
 * Input contract for conversation line floating card.
 *
 * The card is read-only and does not modify the task, workspace or Git status; the caller provides the task facts and inline display name,
 * The card itself queries the one-time Git snapshot according to task cwd.
 */
export interface TaskRowIdentityHoverCardProps {
  /** The task fact corresponding to the session row; worktree labels, paths, and recent activities are all derived from it. */
  task: PixCodeTaskMeta;
  /** The name of the workspace currently displayed in the session row;worktree The task will be listed in the card `<Warehouse name> · <bucket>` cover. */
  workspaceLabel: string;
  /** Host session of the remote session; used to route home abbreviations and Git queries to the remote end. */
  remoteSessionId?: string;
  /**
   * The current surface should not be explicitly disabled when hovering cards appear (e.g. grouped rows for a web remote).
   * Remote Not Connected is not a disabling condition: the card still shows known paths and active times, only RPCs are skipped.
   */
  disabled?: boolean;
  /** The trigger must be an element to which the Radix HoverCardTrigger will be merged. */
  children: ReactElement;
}
