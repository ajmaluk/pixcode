/**
 * GitLab connection state shared by desktop main, preload, and renderer.
 *
 * The connection is owned by the GitLab CLI (`glab`) on the user's computer.
 * PixCode never reads, stores, or transports the GitLab token; only the
 * connection state and the signed-in username cross IPC.
 */

export type GitLabConnectionState = "not-connected" | "connecting" | "connected" | "error";

export interface GitLabConnectionStatus {
  state: GitLabConnectionState;
  /** Signed-in GitLab username when connected. Never a token. */
  username?: string;
  /** English, user-safe explanation for error states. */
  message?: string;
}
