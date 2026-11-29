import { HISTORY_NAVIGATION_UPDATE_TAG } from "./editorUpdateTags.js";

/**
 * Determine whether the update listener of SlashCommandPlugin should handle this editor update.
 *
 * Return false when historical navigation is backfilled to prevent the panel from registering the direction key handler with COMMAND_PRIORITY_CRITICAL
 * And swallow up the subsequent history browsing keys. All other updates (user input, other programmatic updates) return true.
 */
export function shouldSlashPanelProcessUpdate(tags: ReadonlySet<string>): boolean {
  return !tags.has(HISTORY_NAVIGATION_UPDATE_TAG);
}
