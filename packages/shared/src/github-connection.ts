/**
 * GitHub connection state shared by desktop main, preload, and renderer.
 *
 * The connection is owned by the GitHub CLI (`gh`) keyring on the user's
 * computer. PixCode never reads, stores, or transports the GitHub token;
 * only the connection state and the signed-in login name cross IPC.
 */

export type GitHubConnectionState = "not-connected" | "connecting" | "connected" | "error";

export interface GitHubConnectionStatus {
  state: GitHubConnectionState;
  /** Signed-in GitHub login name when connected. Never a token. */
  login?: string;
  /** One-time device code to enter on GitHub's authorize page while connecting. */
  userCode?: string;
  /** GitHub authorize page opened in the browser while connecting. */
  verificationUrl?: string;
  /** English, user-safe explanation for error states. */
  message?: string;
}

export const GITHUB_DEVICE_VERIFICATION_URL = "https://github.com/login/device" as const;
