/** Common tags for programmatic updates (setText, setEditorStateJson, etc.) */
export const PROGRAMMATIC_UPDATE_TAG = "pixcode-programmatic";

/**
 * Special tag for historical navigation backfill.
 * Previously the PromptHistoryPlugin used the generic PROGRAMMATIC_UPDATE_TAG when backfilling history entries.
 * SlashCommandPlugin's update listener cannot distinguish between "the user is typing a slash query" and
 * "History navigation writes old entries containing / back to the editor", causing the panel to reopen with COMMAND_PRIORITY_CRITICAL
 * Register the arrow key handler to swallow all subsequent ArrowUp/ArrowDown, and the historical index cannot continue to be browsed.
 * After using independent tags, SlashCommandPlugin can accurately skip historical backfill updates without affecting the normal panel behavior when users manually input /.
 */
export const HISTORY_NAVIGATION_UPDATE_TAG = "pixcode-history-navigation";
