/**
 * Manage all data-testids in one place and share this single source for UI components and E2E tests.
 * When adding testid, please add it in this file. Do not hardcode the string in the component.
 * And each requires Chinese comments
 */

// Login entry
/** Login trigger button in the upper right corner */
export const TID_LOGIN_TRIGGER = "login-trigger";
/** Login operation in user menu */
export const TID_LOGIN_MENU_ITEM = "login-menu-item";
/** The login page switches to the API Key login method button */
export const TID_LOGIN_USE_API_KEY_BUTTON = "login-use-api-key-button";
/** Login page domestic/overseas login area switching button */
export const TID_LOGIN_REGION_SWITCH = "login-region-switch";
/** API Key login provider selection trigger */
export const TID_LOGIN_API_KEY_PROVIDER_TRIGGER = "login-api-key-provider-trigger";
/** API Key login provider choice (dynamic suffix is ​​provider choice) */
export const TID_LOGIN_API_KEY_PROVIDER_ITEM = "login-api-key-provider-item";
/** API Key login key input box */
export const TID_LOGIN_API_KEY_INPUT = "login-api-key-input";
/** API Key login continue button */
export const TID_LOGIN_API_KEY_CONTINUE_BUTTON = "login-api-key-continue-button";
/** API Key login cancel button */
export const TID_LOGIN_API_KEY_CANCEL_BUTTON = "login-api-key-cancel-button";
/** API Key login temporary skip button */
export const TID_LOGIN_API_KEY_SKIP_BUTTON = "login-api-key-skip-button";
/** API Key login error message */
export const TID_LOGIN_API_KEY_ERROR = "login-api-key-error";
/** Login button in OAuth pop-up window */
export const TID_OAUTH_LOGIN_BUTTON = "oauth-login-button";
/** OAuth pop-up window cancel button */
export const TID_OAUTH_CANCEL = "oauth-cancel";
/** OAuth waiting state copy login link button */
export const TID_OAUTH_COPY_LOGIN_LINK = "oauth-copy-login-link";
/** OAuth error message text */
export const TID_OAUTH_ERROR = "oauth-error";

// App
/** Top navigation bar */
export const TID_APP_HEADER = "app-header";
/** Language switch button */
export const TID_LOCALE_TOGGLE = "locale-toggle";
/** Theme switching button */
export const TID_THEME_TOGGLE = "theme-toggle";
/** Log out button */
export const TID_LOGOUT_BUTTON = "logout-button";
/** Terminal visible and hidden switching button */
export const TID_TERMINAL_TOGGLE = "terminal-toggle";
export const TID_SIDE_PANE_TOGGLE = "side-pane-toggle";
/** Full view of Side Pane: enter/exit button, conversation tab, conversation host and floating window components */
export const TID_SIDE_PANE_FULL_VIEW_TOGGLE = "side-pane-full-view-toggle";
export const TID_SIDE_PANE_FULL_VIEW_CONVERSATION_TAB = "side-pane-full-view-conversation-tab";
export const TID_SIDE_PANE_FULL_VIEW_HOST = "side-pane-full-view-host";
export const TID_SIDE_PANE_FULL_VIEW_HEADER = "side-pane-full-view-floating-header";
export const TID_SIDE_PANE_FULL_VIEW_DRAWER = "side-pane-full-view-floating-drawer";
export const TID_SIDE_PANE_FULL_VIEW_EXPAND = "side-pane-full-view-floating-expand";
export const TID_SIDE_PANE_FULL_VIEW_RUNNING = "side-pane-full-view-floating-running";
export const TID_SIDE_PANE_FULL_VIEW_MINIMIZE = "side-pane-full-view-floating-minimize";
export const TID_SIDE_PANE_FULL_VIEW_HANDLE = "side-pane-full-view-floating-handle";
export const TID_SIDE_PANE_FULL_VIEW_BUBBLE = "side-pane-full-view-floating-bubble";
export const TID_SIDE_PANE_FULL_VIEW_ANSWER_BUBBLE = "side-pane-full-view-answer-bubble";
export const TID_SIDE_PANE_FULL_VIEW_ANSWER_BUBBLE_CLOSE =
  "side-pane-full-view-answer-bubble-close";
export const TID_SIDE_PANE_FULL_VIEW_MENU_OPEN_CONVERSATION =
  "side-pane-full-view-menu-open-conversation";
export const TID_SIDE_PANE_FULL_VIEW_MENU_MINIMIZE = "side-pane-full-view-menu-minimize";
/** Terminal panel close button */
export const TID_TERMINAL_CLOSE_BUTTON = "terminal-close-button";
/** Browser visible and hidden switching button */
export const TID_BROWSER_TOGGLE = "browser-toggle";
/** Git visible and hidden switch button */
export const TID_GIT_TOGGLE = "git-toggle";
/** Browser panel container */
export const TID_BROWSER_PANE = "browser-pane";
/** Browser panel close button */
export const TID_BROWSER_CLOSE_BUTTON = "browser-close-button";
/** Git panel container */
export const TID_GIT_PANE = "git-pane";
/** Git panel close button */
export const TID_GIT_CLOSE_BUTTON = "git-close-button";
/** Top Git commit or push main entrance */
export const TID_GIT_ACTION_TRIGGER = "git-action-trigger";
/** Git commit pop-up window */
export const TID_GIT_COMMIT_DIALOG = "git-commit-dialog";
/** Git submission information input box */
export const TID_GIT_COMMIT_MESSAGE_INPUT = "git-commit-message-input";
/** Git commit information generation button */
export const TID_GIT_COMMIT_GENERATE_BUTTON = "git-commit-generate-button";
/** Git commit pop-up window includes unstaged changes switch */
export const TID_GIT_COMMIT_INCLUDE_UNSTAGED = "git-commit-include-unstaged";
/** Git commit command action list at the bottom of the pop-up window */
export const TID_GIT_COMMIT_ACTION_COMMAND = "git-commit-action-command";
/** Git submit action item at the bottom of the pop-up window (dynamic suffix is ​​action id) */
export const TID_GIT_COMMIT_ACTION_ITEM = "git-commit-action-item";
/** Browser address bar input box */
export const TID_BROWSER_ADDRESS_INPUT = "browser-address-input";
/** Browser back button */
export const TID_BROWSER_BACK_BUTTON = "browser-back-button";
/** Browser forward button */
export const TID_BROWSER_FORWARD_BUTTON = "browser-forward-button";
/** Browser refresh button */
export const TID_BROWSER_REFRESH_BUTTON = "browser-refresh-button";
/** Browser free size mode button */
export const TID_BROWSER_RESPONSIVE_BUTTON = "browser-responsive-button";
/** Browser free size viewport */
export const TID_BROWSER_RESPONSIVE_VIEWPORT = "browser-responsive-viewport";
/** Browser free size top control bar */
export const TID_BROWSER_RESPONSIVE_TOOLBAR = "browser-responsive-toolbar";
/** Browser free size width input box */
export const TID_BROWSER_RESPONSIVE_WIDTH_INPUT = "browser-responsive-width-input";
/** Browser free size height input box */
export const TID_BROWSER_RESPONSIVE_HEIGHT_INPUT = "browser-responsive-height-input";
/** Browser free size zoom selector */
export const TID_BROWSER_RESPONSIVE_ZOOM_SELECT = "browser-responsive-zoom-select";
export const TID_BROWSER_RESPONSIVE_PRESET_SELECT = "browser-responsive-preset-select";
export const TID_BROWSER_RESPONSIVE_PRESET_OPTION = "browser-responsive-preset-option";
/** Browser free size zoom option (dynamic suffix is ​​zoom value) */
export const TID_BROWSER_RESPONSIVE_ZOOM_OPTION = "browser-responsive-zoom-option";
/** Canvas occupancy after browser free size scaling */
export const TID_BROWSER_RESPONSIVE_SCALED_FRAME = "browser-responsive-scaled-frame";
/** Browser free size left drag bar */
export const TID_BROWSER_RESPONSIVE_RESIZE_LEFT = "browser-responsive-resize-left";
/** Browser free size right drag bar */
export const TID_BROWSER_RESPONSIVE_RESIZE_WIDTH = "browser-responsive-resize-width";
/** Browser free size top drag bar */
export const TID_BROWSER_RESPONSIVE_RESIZE_TOP = "browser-responsive-resize-top";
/** Browser free-size bottom drag bar */
export const TID_BROWSER_RESPONSIVE_RESIZE_HEIGHT = "browser-responsive-resize-height";
/** Free size drag area in the upper left corner of the browser */
export const TID_BROWSER_RESPONSIVE_RESIZE_CORNER_TOP_LEFT =
  "browser-responsive-resize-corner-top-left";
/** Free size drag area in the upper right corner of the browser */
export const TID_BROWSER_RESPONSIVE_RESIZE_CORNER_TOP_RIGHT =
  "browser-responsive-resize-corner-top-right";
/** Free size drag area in the lower left corner of the browser */
export const TID_BROWSER_RESPONSIVE_RESIZE_CORNER_BOTTOM_LEFT =
  "browser-responsive-resize-corner-bottom-left";
/** Free size drag area in the lower right corner of the browser */
export const TID_BROWSER_RESPONSIVE_RESIZE_CORNER = "browser-responsive-resize-corner";
/** Browser web element selection button */
export const TID_BROWSER_ELEMENT_PICKER_BUTTON = "browser-element-picker-button";
/** More action buttons in the browser address bar */
export const TID_BROWSER_MORE_BUTTON = "browser-more-button";
/** The browser opens the menu item in the default browser */
export const TID_BROWSER_OPEN_EXTERNAL_ITEM = "browser-open-external-item";
/** Browser opens debugging tool button */
export const TID_BROWSER_DEVTOOLS_BUTTON = "browser-devtools-button";
export const TID_BROWSER_EXPORT_PNG_ITEM = "browser-export-png-item";
export const TID_BROWSER_EXPORT_PDF_ITEM = "browser-export-pdf-item";
export const TID_BROWSER_SITE_SETTINGS_ITEM = "browser-site-settings-item";
/** Browser design mode (docs/browser-use/2026-11-03-browser-design-mode-spec.md) */
export const TID_BROWSER_DESIGN_TOOLBAR = "browser-design-toolbar";
export const TID_BROWSER_DESIGN_PANEL_BUTTON = "browser-design-panel-button";
export const TID_BROWSER_DESIGN_VARIANT_SELECT = "browser-design-variant-select";
export const TID_BROWSER_DESIGN_VARIANT_OPTION = "browser-design-variant-option";
export const TID_BROWSER_DESIGN_SLIDE_PREV = "browser-design-slide-prev";
export const TID_BROWSER_DESIGN_SLIDE_NEXT = "browser-design-slide-next";
export const TID_BROWSER_DESIGN_SLIDE_COUNTER = "browser-design-slide-counter";
/** Properties panel on the right side of the canvas; fields with data-design-field (element attributes) or data-design-variable (page variables) */
export const TID_BROWSER_DESIGN_INSPECTOR = "browser-design-inspector";
export const TID_BROWSER_DESIGN_INSPECTOR_CLOSE = "browser-design-inspector-close";
export const TID_BROWSER_DESIGN_SELECT_PARENT = "browser-design-select-parent";
/** The line "Which file to write back to / why can't it be written back to" in the panel (data-writable) */
export const TID_BROWSER_DESIGN_SOURCE_STATUS = "browser-design-source-status";
/** The web element chip in the input box (data-count is the number of elements) */
export const TID_WEB_ELEMENT_CONTEXT_CHIP = "web-element-context-chip";
/** Browser web view */
export const TID_BROWSER_WEBVIEW = "browser-webview";
/** Browser blank page recently visited list */
export const TID_BROWSER_RECENT_VISITS = "browser-recent-visits";
/** Built-in browser permission confirmation bar container */
export const TID_BROWSER_PERMISSION_PROMPTS = "browser-permission-prompts";
/** Permission confirmation bar "Allow this time only" button */
export const TID_BROWSER_PERMISSION_ALLOW_ONCE = "browser-permission-allow-once";
/** Permission confirmation bar "Allow when accessing this website" button */
export const TID_BROWSER_PERMISSION_ALLOW_ALWAYS = "browser-permission-allow-always";
/** "Do not allow" button in the permission confirmation bar (rejected this time, not remembered) */
export const TID_BROWSER_PERMISSION_DENY = "browser-permission-deny";
export const TID_BROWSER_PERMISSION_DISMISS = "browser-permission-dismiss";
/** Readable error state when browser page fails to load */
export const TID_BROWSER_LOAD_ERROR = "browser-load-error";
/** Certificate release guidelines in browser loading failure error state */
export const TID_BROWSER_LOAD_ERROR_CERT_HINT = "browser-load-error-cert-hint";
/** Preview panel container */
export const TID_PREVIEW_PANE = "preview-pane";
/** Preview panel close button */
export const TID_PREVIEW_CLOSE_BUTTON = "preview-close-button";
/** Button on the preview panel */
export const TID_PREVIEW_PREV_BUTTON = "preview-prev-button";
/** Next section button in preview panel */
export const TID_PREVIEW_NEXT_BUTTON = "preview-next-button";
/** "View code" button in tool call */
export const TID_TOOL_CODE_VIEWER_BUTTON = "tool-code-viewer-button";
/** Tool call summary row trigger button (dynamic suffix is ​​toolId) */
export const TID_TOOL_SUMMARY_TRIGGER = "tool-summary-trigger";

// Terminal
/** Terminal container */
export const TID_TERMINAL = "terminal";

// SSHDialog
/** Open the trigger button of the SSH connection pop-up window */
export const TID_SSH_CONNECT_TRIGGER = "ssh-connect-trigger";
/** SSH connection pop-up container */
export const TID_SSH_DIALOG = "ssh-dialog";
/** Switch the remote connection method to SSH */
export const TID_REMOTE_KIND_SSH = "remote-kind-ssh";
/** Switch the remote connection mode to Server */
export const TID_REMOTE_KIND_SERVER = "remote-kind-server";
/** Switch the remote connection method to WSL */
export const TID_REMOTE_KIND_WSL = "remote-kind-wsl";
/** Switch the remote connection method to Docker */
export const TID_REMOTE_KIND_DOCKER = "remote-kind-docker";
/** SSH host address input box */
export const TID_SSH_HOST_INPUT = "ssh-host-input";
/** SSH port number input box */
export const TID_SSH_PORT_INPUT = "ssh-port-input";
/** SSH username input box */
export const TID_SSH_USERNAME_INPUT = "ssh-username-input";
/** SSH config alias select box */
export const TID_SSH_CONFIG_ALIAS_SELECT = "ssh-config-alias-select";
/** Set the entry "Import from SSH config" button. */
export const TID_SSH_CONFIG_IMPORT = "remote-ssh-config-import";
/** Label associated with SSH config Host. */
export const TID_SSH_CONFIG_ALIAS_CHIP = "remote-ssh-config-alias-chip";
/** Real-time target preview of the header of the new connection form. */
export const TID_REMOTE_NEW_CONNECTION_PREVIEW = "remote-new-connection-preview";
/** SSH password input box */
export const TID_SSH_PASSWORD_INPUT = "ssh-password-input";
/** SSH private key path input box */
export const TID_SSH_PRIVATE_KEY_INPUT = "ssh-private-key-input";
/** SSH authentication method: password */
export const TID_SSH_AUTH_PASSWORD = "ssh-auth-password";
/** SSH authentication method: private key */
export const TID_SSH_AUTH_PRIVATE_KEY = "ssh-auth-private-key";
/** WSL distribution selection box */
export const TID_WSL_DISTRO_SELECT = "wsl-distro-select";
/** WSL Linux user input box */
export const TID_WSL_USER_INPUT = "wsl-user-input";
/** Docker container selection box */
export const TID_DOCKER_CONTAINER_SELECT = "docker-container-select";
/** Docker container name/ID input box */
export const TID_DOCKER_CONTAINER_INPUT = "docker-container-input";
/** Server remote service URL input box */
export const TID_SERVER_URL_INPUT = "server-url-input";
/** Server remote service name input box */
export const TID_SERVER_NAME_INPUT = "server-name-input";
/** Server remote service token input box */
export const TID_SERVER_TOKEN_INPUT = "server-token-input";
/** Server remote default workspace path input box */
export const TID_SERVER_WORKSPACE_PATH_INPUT = "server-workspace-path-input";
/** SSH connection confirmation button */
export const TID_SSH_CONNECT_BUTTON = "ssh-connect-button";
/** SSH pop-up window cancel button */
export const TID_SSH_CANCEL_BUTTON = "ssh-cancel-button";

// Sidebar
/** Sidebar container */
export const TID_SIDEBAR = "sidebar";
/** Conversation secondary partition in project view */
export const TID_CONVERSATION_SECTION = "conversation-section";
/** Project secondary partition in project view */
export const TID_PROJECT_SECTION = "project-section";
/** New project button in project partition */
export const TID_VIRTUAL_PROJECT_ADD = "virtual-project-add";
/** New task button in task partition (new globally, cwd is the default execution directory) */
export const TID_VIRTUAL_PROJECT_NEW_TASK = "virtual-project-new-task";
/** Project row (parent section with data-project-id / data-project-name) */
export const TID_VIRTUAL_PROJECT_ROW = "virtual-project-row";
/** Project row expand/collapse trigger (aria-expanded indicates whether the task list is expanded) */
export const TID_VIRTUAL_PROJECT_TOGGLE = "virtual-project-toggle";
/** Item line folded unread indication */
export const TID_VIRTUAL_PROJECT_UNREAD = "virtual-project-unread";
/** Project line task list container */
export const TID_VIRTUAL_PROJECT_TASKS = "virtual-project-tasks";
/** Project row hover operation area */
export const TID_VIRTUAL_PROJECT_ACTIONS = "virtual-project-actions";
/** More menu triggers for item rows */
export const TID_VIRTUAL_PROJECT_MENU = "virtual-project-menu";
/** Open file tree button in project row (drop-down trigger when there are multiple roots) */
export const TID_VIRTUAL_PROJECT_FILES = "virtual-project-files";
/** New task button in project row (cwd = main project directory) */
export const TID_VIRTUAL_PROJECT_CREATE_TASK = "virtual-project-create-task";
/** Project line menu / right-click action prefix, see virtualProjectActionTestId */
export const TID_VIRTUAL_PROJECT_ACTION_PREFIX = "virtual-project";
/** Global top task area */
export const TID_PROJECT_PINNED_TASKS = "project-pinned-tasks";
/** Remote host group (data-host-id is host id) */
export const TID_REMOTE_PROJECT_HOST = "remote-project-host";
/** Composer workspace selection trigger */
export const TID_COMPOSER_WORKSPACE_TRIGGER = "composer-workspace-trigger";
/** Remote connection entry in Composer workspace menu */
export const TID_COMPOSER_REMOTE_CONNECTION = "composer-remote-connection";
/** Composer current project unbind button */
export const TID_COMPOSER_PROJECT_DETACH = "composer-project-detach";
/** Non-project work entry in Composer workspace menu */
export const TID_COMPOSER_WORK_OUTSIDE_PROJECT = "composer-work-outside-project";
// ChatView
/** Chat view container */
export const TID_CHAT_VIEW = "chat-view";
/** Chat message list */
export const TID_CHAT_MESSAGES = "chat-messages";
/** Error banner above chat input area */
export const TID_CHAT_ERROR_BANNER = "chat-error-banner";
/** Hook blocks the error details button */
export const TID_CHAT_ERROR_DETAILS_BUTTON = "chat-error-details-button";
/** Hook blocks the icon on the left side of the error banner */
export const TID_CHAT_ERROR_HOOK_ICON = "chat-error-hook-icon";
/** Chat empty status container */
export const TID_CHAT_EMPTY = "chat-empty";
/** Chat input box */
export const TID_CHAT_INPUT = "chat-input";
/** Chat attachment button */
export const TID_CHAT_ATTACHMENT_BUTTON = "chat-attachment-button";
/** Chat attachment menu item */
export const TID_CHAT_ATTACHMENT_MENU_ITEM = "chat-attachment-menu-item";
/** Chat send button */
export const TID_CHAT_SEND_BUTTON = "chat-send-button";
/** Chat stop button */
export const TID_CHAT_STOP_BUTTON = "chat-stop-button";
/** Chat loading indicator */
export const TID_CHAT_LOADING = "chat-loading";
/** Chat context compression timeline bars (dynamic suffix is ​​inputId or operationId) */
export const TID_CHAT_COMPACT_MARKER = "chat-compact-marker";
/** Retry button after chat context compression failure/interruption (dynamic suffix is ​​inputId or operationId) */
export const TID_CHAT_COMPACT_RETRY_BUTTON = "chat-compact-retry-button";
/** Chat goal verification timeline bar (dynamic suffix is ​​targetId:goalIteration or verificationId) */
export const TID_CHAT_GOAL_VERIFICATION_MARKER = "chat-goal-verification-marker";
/** Chat queue panel */
export const TID_CHAT_QUEUE_PANEL = "chat-queue-panel";
/** Chat queue item (dynamic suffix is ​​queueItemId) */
export const TID_CHAT_QUEUE_ITEM = "chat-queue-item";
/** Chat queue item content (dynamic suffix is ​​queueItemId) */
export const TID_CHAT_QUEUE_ITEM_CONTENT = "chat-queue-item-content";
/** Chat queue item send button immediately (dynamic suffix is ​​queueItemId) */
export const TID_CHAT_QUEUE_SEND_NOW_BUTTON = "chat-queue-send-now-button";
/** Chat queue item edit button (dynamic suffix is ​​queueItemId) */
export const TID_CHAT_QUEUE_EDIT_BUTTON = "chat-queue-edit-button";
/** Chat queue item editing input box (dynamic suffix is ​​queueItemId) */
export const TID_CHAT_QUEUE_EDIT_INPUT = "chat-queue-edit-input";
/** Chat queue item edit save button (dynamic suffix is ​​queueItemId) */
export const TID_CHAT_QUEUE_EDIT_SAVE_BUTTON = "chat-queue-edit-save-button";
/** Chat queue item editing cancel button (dynamic suffix is ​​queueItemId) */
export const TID_CHAT_QUEUE_EDIT_CANCEL_BUTTON = "chat-queue-edit-cancel-button";
/** Chat queue item delete button (dynamic suffix is ​​queueItemId) */
export const TID_CHAT_QUEUE_REMOVE_BUTTON = "chat-queue-remove-button";
/** Chat queue item drag handle (dynamic suffix is ​​queueItemId) */
export const TID_CHAT_QUEUE_DRAG_HANDLE = "chat-queue-drag-handle";
/** Chat user message container (dynamic suffix is ​​messageId) */
export const TID_CHAT_USER_MESSAGE = "chat-user-message";
/** Chat assistant message container (dynamic suffix is ​​messageId) */
export const TID_CHAT_ASSISTANT_MESSAGE = "chat-assistant-message";
/** Chat assistant message history folding trigger (dynamic suffix is ​​historyStateKey) */
export const TID_CHAT_ASSISTANT_HISTORY_TRIGGER = "chat-assistant-history-trigger";
/** Chat assistant message history folding content (dynamic suffix is ​​historyStateKey) */
export const TID_CHAT_ASSISTANT_HISTORY_CONTENT = "chat-assistant-history-content";
/** Task title of independent background result wheel (dynamic suffix is ​​turn key) */
export const TID_CHAT_BACKGROUND_RESULT_TITLE = "chat-background-result-title";
/** Chat tool call block container (dynamic suffix is ​​toolCallId) */
export const TID_CHAT_TOOL_CALL_BLOCK = "chat-tool-call-block";
/** Chat user message edit button (dynamic suffix is ​​messageId) */
export const TID_CHAT_MESSAGE_EDIT_BUTTON = "chat-message-edit-button";
/** Chat user message editing input box (dynamic suffix is ​​messageId) */
export const TID_CHAT_MESSAGE_EDIT_INPUT = "chat-message-edit-input";
/** Chat user message edit submit button (dynamic suffix is ​​messageId) */
export const TID_CHAT_MESSAGE_EDIT_SUBMIT = "chat-message-edit-submit";
/** Chat user message editing cancel button (dynamic suffix is ​​messageId) */
export const TID_CHAT_MESSAGE_EDIT_CANCEL = "chat-message-edit-cancel";
/** Chat assistant message fork button (dynamic suffix is ​​messageId) */
export const TID_CHAT_MESSAGE_FORK_BUTTON = "chat-message-fork-button";
/** Chat change summary undo/reapply button (dynamic suffix is ​​messageId) */
export const TID_CHAT_CHANGE_SUMMARY_TOGGLE_FILES_BUTTON =
  "chat-change-summary-toggle-files-button";
/** Chat input box prefix prompt panel */
export const TID_PROMPT_SUGGESTION_PANEL = "prompt-suggestion-panel";
/** Chat input box prefix prompt grouping (dynamic suffix is ​​group id) */
export const TID_PROMPT_SUGGESTION_SECTION = "prompt-suggestion-section";
/** Chat input box prefix prompt option (dynamic suffix is ​​option id) */
export const TID_PROMPT_SUGGESTION_OPTION = "prompt-suggestion-option";
/** Chat input box prefix prompt status line (dynamic suffix is ​​group id) */
export const TID_PROMPT_SUGGESTION_STATUS = "prompt-suggestion-status";

// TaskList
/** Task list container */
export const TID_TASK_LIST = "task-list";
/** New task button */
export const TID_TASK_NEW_BUTTON = "task-new-button";
/** Task list entry (dynamic suffix is ​​taskId) */
export const TID_TASK_ITEM = "task-item";
/** Task list is empty */
export const TID_TASK_EMPTY = "task-empty";
/** Task archive button (dynamic suffix is ​​taskId) */
export const TID_TASK_ARCHIVE = "task-archive";
/**Set an entry button below the task list */
export const TID_TASK_SETTINGS_BUTTON = "task-settings-button";

// Settings
/** Set page container */
export const TID_SETTINGS_PAGE = "settings-page";
/** Setting page return to workspace button */
export const TID_SETTINGS_BACK_BUTTON = "settings-back-button";
/** Set the section entry on the left side of the page (dynamic suffix is ​​section id) */
export const TID_SETTINGS_SECTION_NAV = "settings-section-nav";
/** Personalized (user-defined instructions) editor */
export const TID_SETTINGS_PERSONALIZATION_EDITOR = "settings-personalization-editor";
/** Personalized save button */
export const TID_SETTINGS_PERSONALIZATION_SAVE = "settings-personalization-save";
/** Personalized cancel button */
export const TID_SETTINGS_PERSONALIZATION_CANCEL = "settings-personalization-cancel";
/** Personalized content over-limit prompts */
export const TID_SETTINGS_PERSONALIZATION_SIZE_HINT = "settings-personalization-size-hint";
/** Enhanced Find/Grep switch in general settings */
export const TID_SETTINGS_TOOL_SEARCH_SELECT = "settings-tool-search-select";
export const TID_SETTINGS_TOOL_SEARCH_OPTION = "settings-tool-search-option";
export const TID_SETTINGS_NATIVE_SEARCH_SWITCH = "settings-native-search-switch";
/** Token budget reminder switch in behaviors and tools */
export const TID_SETTINGS_TOTAL_TOKENS_REMINDER_SWITCH = "settings-total-tokens-reminder-switch";
/** Agent in Behaviors and Tools always runs in the background switch */
export const TID_SETTINGS_AGENT_ALWAYS_BACKGROUND_SWITCH =
  "settings-agent-always-background-switch";
/** Agent reply language input box in Behaviors and Tools */
export const TID_SETTINGS_REPLY_LANGUAGE_INPUT = "settings-reply-language-input";
/** Read-only input box for data storage path in general settings */
export const TID_SETTINGS_DATA_BASE_DIR_INPUT = "settings-data-base-dir-input";
/** Data storage path directory selection button in general settings */
export const TID_SETTINGS_DATA_BASE_DIR_BROWSE = "settings-data-base-dir-browse";
/** Data storage path save button in general settings */
export const TID_SETTINGS_DATA_BASE_DIR_SAVE = "settings-data-base-dir-save";
/** Data storage path copy/pending restart/failure status in general settings */
export const TID_SETTINGS_DATA_BASE_DIR_STATUS = "settings-data-base-dir-status";
/** The top tab of the resource manager (suffix=cpu|memory|storage) */
export const TID_RESOURCE_MANAGER_TAB = "resource-manager-tab";
/** Resource Manager "Storage" tab: Partition container */
export const TID_RESOURCE_MANAGER_STORAGE_SECTION = "resource-manager-storage-section";
/** Resource Manager "Storage" tab: total occupied number */
export const TID_RESOURCE_MANAGER_STORAGE_TOTAL = "resource-manager-storage-total";
/** Resource Manager "Storage" tab: Scanning status (data-state=scanning|complete|cancelled|failed|idle) */
export const TID_RESOURCE_MANAGER_STORAGE_STATUS = "resource-manager-storage-status";
/** Explorer "Storage" tab: Recalculate button */
export const TID_RESOURCE_MANAGER_STORAGE_RESCAN = "resource-manager-storage-rescan";
/** Explorer "Storage" tab: clean every cleanable category with one confirmation */
export const TID_RESOURCE_MANAGER_STORAGE_CLEAN_ALL = "resource-manager-storage-clean-all";
/** Explorer "Storage" tab: disk card (suffix=volume key serial number) */
export const TID_RESOURCE_MANAGER_STORAGE_DISK_CARD = "resource-manager-storage-disk-card";
/** Explorer "Storage" tab: the root directory line in the disk card (suffix=rootId) */
export const TID_RESOURCE_MANAGER_STORAGE_ROOT = "resource-manager-storage-root";
/** Explorer "Storage" tab: category line (suffix=categoryId) */
export const TID_RESOURCE_MANAGER_STORAGE_CATEGORY_ROW = "resource-manager-storage-category-row";
/** Explorer "Storage" tab: Category row size (suffix=categoryId) */
export const TID_RESOURCE_MANAGER_STORAGE_CATEGORY_SIZE = "resource-manager-storage-category-size";
/** Explorer "Storage" tab: category cleanup button (suffix=categoryId) */
export const TID_RESOURCE_MANAGER_STORAGE_CATEGORY_CLEAN =
  "resource-manager-storage-category-clean";
/** Explorer "Storage" tab: Category details view */
export const TID_RESOURCE_MANAGER_STORAGE_DETAIL = "resource-manager-storage-detail";
/** Explorer "Storage" tab: Details return button */
export const TID_RESOURCE_MANAGER_STORAGE_DETAIL_BACK = "resource-manager-storage-detail-back";
/** Resource Manager "Storage" tab: Detailed entry row */
export const TID_RESOURCE_MANAGER_STORAGE_DETAIL_ENTRY = "resource-manager-storage-detail-entry";
/** Explorer "Storage" tab: Clean confirmation box */
export const TID_RESOURCE_MANAGER_STORAGE_CONFIRM_DIALOG =
  "resource-manager-storage-confirm-dialog";
/** Explorer "Storage" tab: Clean confirmation box confirmation button */
export const TID_RESOURCE_MANAGER_STORAGE_CONFIRM_ACCEPT =
  "resource-manager-storage-confirm-accept";
/** Explorer "Storage" tab: clear the confirmation box cancel button */
export const TID_RESOURCE_MANAGER_STORAGE_CONFIRM_CANCEL =
  "resource-manager-storage-confirm-cancel";
/** Memory setting master switch in the module */
export const TID_SETTINGS_MEMORY_SWITCH = "settings-memory-switch";
/** Memory setting module refresh button */
export const TID_SETTINGS_MEMORY_REFRESH = "settings-memory-refresh";
/** Memory Workspace Scope menu trigger */
export const TID_SETTINGS_MEMORY_SCOPE_TRIGGER = "settings-memory-scope-trigger";
/** Memory Workspace Scope icon */
export const TID_SETTINGS_MEMORY_SCOPE_ICON = "settings-memory-scope-icon";
/** Memory The number of current Workspace files */
export const TID_SETTINGS_MEMORY_COUNT = "settings-memory-count";
/** Memory file name search input box */
export const TID_SETTINGS_MEMORY_SEARCH_INPUT = "settings-memory-search-input";
/** Memory file name search clear button */
export const TID_SETTINGS_MEMORY_SEARCH_CLEAR = "settings-memory-search-clear";
/** Memory project file list return project list button */
export const TID_SETTINGS_MEMORY_BACK_PROJECTS = "settings-memory-back-projects";
/** Memory file text returns to project file list button */
export const TID_SETTINGS_MEMORY_BACK_MEMORIES = "settings-memory-back-memories";
/** Memory workspace line (dynamic suffix is ​​workspace id) */
export const TID_SETTINGS_MEMORY_WORKSPACE = "settings-memory-workspace";

/** Memory file line (dynamic suffix is ​​the file name) */
export const TID_SETTINGS_MEMORY_FILE = "settings-memory-file";
/** Memory file type icon (dynamic suffix is ​​the file name) */
export const TID_SETTINGS_MEMORY_FILE_ICON = "settings-memory-file-icon";
/** Memory file name (dynamic suffix is ​​the file name) */
export const TID_SETTINGS_MEMORY_FILE_NAME = "settings-memory-file-name";
/** Memory file update time (dynamic suffix is ​​file name) */
export const TID_SETTINGS_MEMORY_FILE_UPDATED_AT = "settings-memory-file-updated-at";
/** Memory file editor button group (dynamic suffix is ​​file name) */
export const TID_SETTINGS_MEMORY_FILE_EDITOR_ACTIONS = "settings-memory-file-editor-actions";
/** Memory original Markdown preview */
export const TID_SETTINGS_MEMORY_PREVIEW = "settings-memory-preview";
/** AskUserQuestion auto-continue switch in general settings */
export const TID_SETTINGS_ASK_USER_QUESTION_AUTO_RESOLUTION_SWITCH =
  "settings-ask-user-question-auto-resolution-switch";
/** Interface language drop-down trigger for the general section of the settings page */
export const TID_SETTINGS_LOCALE_SELECT_TRIGGER = "settings-locale-select-trigger";
/** Set the interface language drop-down item for the general section of the page (dynamic suffix is ​​locale preference) */
export const TID_SETTINGS_LOCALE_SELECT_ITEM = "settings-locale-select-item";
/** User/workspace MCP list line (dynamic suffixed with MCP runtime name) */
export const TID_MCP_SERVER_ROW = "mcp-server-row";
/** Plug-in MCP list line (dynamic suffix is ​​MCP runtime name) */
export const TID_PLUGIN_MCP_SERVER_ROW = "plugin-mcp-server-row";
/** MCP OAuth authorization button (dynamic suffix is ​​MCP runtime name) */
export const TID_MCP_OPEN_AUTHORIZATION_BUTTON = "mcp-open-authorization-button";
/** Sub-agent list row (dynamic suffix is ​​sub-agent name) */
export const TID_SUBAGENT_ROW = "subagent-row";
/** Built-in sub-agent model selection control (dynamic suffix is ​​the sub-agent name) */
export const TID_SUBAGENT_BUILT_IN_MODEL_TRIGGER = "subagent-built-in-model-trigger";
/** Set the page usage statistics top tab (dynamic suffix is ​​usage tab id) */
export const TID_SETTINGS_USAGE_TAB = "settings-usage-tab";
/** Sidebar avatar menu usage statistics entrance */
export const TID_SIDEBAR_CODING_PLAN_USAGE_BUTTON = "sidebar-coding-plan-usage-button";

// Model Provider Settings
/** Add button at the top of model supplier */
export const TID_MODEL_PROVIDER_ADD_PROVIDER_BUTTON = "model-provider-add-provider-button";
/** Model supplier Template selection page */
export const TID_MODEL_PROVIDER_TEMPLATE_PICKER = "model-provider-template-picker";
/** Model supplier Template selection (dynamic suffix is ​​templateId, custom means pure customization) */
export const TID_MODEL_PROVIDER_TEMPLATE_ITEM = "model-provider-template-item";
/** Button to return the current Provider details on the model supplier Template selection page */
export const TID_MODEL_PROVIDER_TEMPLATE_BACK_BUTTON = "model-provider-template-back-button";
/** Model supplier left navigation entry (dynamic suffix is ​​provider node key) */
export const TID_MODEL_PROVIDER_NAV_ITEM = "model-provider-nav-item";
/** Model supplier connection mode drop-down trigger */
export const TID_MODEL_PROVIDER_CONNECTION_MODE_TRIGGER = "model-provider-connection-mode-trigger";
/** The settings page now has a quick entry to the Start Plan quantity. */
export const TID_MODEL_PROVIDER_START_PLAN_COUNT_SHORTCUT =
  "model-provider-start-plan-count-shortcut";
export const TID_MODEL_PROVIDER_START_PLAN_SWITCH_PREFIX =
  "model-provider-start-plan-switch-prefix";
/** Model supplier connection mode drop-down item (dynamic suffix is ​​connection mode key) */
export const TID_MODEL_PROVIDER_CONNECTION_MODE_ITEM = "model-provider-connection-mode-item";
/** Model supplier details API Key input box */
export const TID_MODEL_PROVIDER_API_KEY_INPUT = "model-provider-api-key-input";
/** Model supplier name edit button */
export const TID_MODEL_PROVIDER_NAME_EDIT_BUTTON = "model-provider-name-edit-button";
/** Model supplier name editing input box */
export const TID_MODEL_PROVIDER_NAME_INPUT = "model-provider-name-input";
/** Model supplier Base URL input box */
export const TID_MODEL_PROVIDER_BASE_URL_INPUT = "model-provider-base-url-input";
/** Model provider API format drop-down trigger */
export const TID_MODEL_PROVIDER_API_FORMAT_TRIGGER = "model-provider-api-format-trigger";
/** Model supplier API format drop-down item (dynamic suffix is ​​API format) */
export const TID_MODEL_PROVIDER_API_FORMAT_ITEM = "model-provider-api-format-item";
/** Model supplier model input box (dynamic suffix is ​​model line number) */
export const TID_MODEL_PROVIDER_MODEL_INPUT = "model-provider-model-input";
/** Model supplier model delete button (dynamic suffix is ​​model line number) */
export const TID_MODEL_PROVIDER_MODEL_DELETE_BUTTON = "model-provider-model-delete-button";
/**Model supplier adds model button */
export const TID_MODEL_PROVIDER_ADD_MODEL_BUTTON = "model-provider-add-model-button";

// Chat Toolbar
/** Chat toolbar model selection button */
export const TID_CHAT_MODEL_SELECT_TRIGGER = "chat-model-select-trigger";
/** Guidance bubble on the model selection button (such as the prompt after server-side rules switch to draft models) */
export const TID_CHAT_MODEL_GUIDE = "chat-model-guide";
/** Close button of model guidance bubble */
export const TID_CHAT_MODEL_GUIDE_DISMISS = "chat-model-guide-dismiss";
/** Chat toolbar model supplier grouping (dynamic suffix is ​​provider group key) */
export const TID_CHAT_MODEL_SELECT_GROUP = "chat-model-select-group";
/** Chat toolbar model selection entry (dynamic suffix is ​​model value) */
export const TID_CHAT_MODEL_SELECT_ITEM = "chat-model-select-item";
/** Chat toolbar thinking depth selection button */
export const TID_CHAT_THOUGHT_LEVEL_SELECT_TRIGGER = "chat-thought-level-select-trigger";
/** Chat toolbar thinking depth selection entry (dynamic suffix is ​​thinking depth value) */
export const TID_CHAT_THOUGHT_LEVEL_SELECT_ITEM = "chat-thought-level-select-item";
/** Chat toolbar mode selection button (v4 switchCollaborationMode e2e anchor) */
export const TID_CHAT_MODE_SELECT_TRIGGER = "chat-mode-select-trigger";
/** Chat toolbar mode selection entry (dynamic suffix is ​​mode value) */
export const TID_CHAT_MODE_SELECT_ITEM = "chat-mode-select-item";
/** Chat toolbar context consumption button */
export const TID_CHAT_CONTEXT_USAGE_TRIGGER = "chat-context-usage-trigger";
/** Thinking block collapse trigger button */
export const TID_CHAT_REASONING_TRIGGER = "chat-reasoning-trigger";
/** Think block collapsible content container */
export const TID_CHAT_REASONING_CONTENT = "chat-reasoning-content";

// Workspace
/** Main content area header */
export const TID_WORKSPACE_HEADER = "workspace-header";
/** Workspace title */
export const TID_WORKSPACE_TITLE = "workspace-title";
/** Workspace path */
export const TID_WORKSPACE_PATH = "workspace-path";
/** Workspace Header more menu buttons */
export const TID_WORKSPACE_MORE_BUTTON = "workspace-more-button";
/** The question mark help menu trigger button in the upper right corner */
export const TID_WORKSPACE_HELP_MENU_TRIGGER = "workspace-help-menu-trigger";
/** The "Explorer" item in the question mark help menu (desktop only) */
export const TID_WORKSPACE_HELP_MENU_RESOURCE_MANAGER = "workspace-help-menu-resource-manager";
/** Workspace file tree panel */
export const TID_WORKSPACE_FILE_TREE_PANEL = "workspace-file-tree-panel";
/** Workspace file tree refresh button */
export const TID_WORKSPACE_FILE_TREE_REFRESH_BUTTON = "workspace-file-tree-refresh-button";
/** Workspace file tree entry (dynamic suffix is ​​the absolute path of the file) */
export const TID_WORKSPACE_FILE_TREE_ROW = "workspace-file-tree-row";
// SSH error message
/** SSH connection error message */
export const TID_SSH_ERROR = "ssh-error";
/**SSH connection success prompt */
export const TID_SSH_SUCCESS = "ssh-success";

// V4 session pane (protocol-v4 vertical cut; positioning protocol with paneId dimension: same as session double pane, distinguished by paneId suffix)
/** v4 session pane container (dynamic suffix is ​​paneId) */
export const TID_V4_SESSION_PANE = "v4-session-pane";
/** v4 message timeline container */
export const TID_V4_TIMELINE = "v4-timeline";
/** v4 projection row (dynamic suffix is ​​rowId) */
export const TID_V4_ROW = "v4-row";
/** v4 composer workspace Hook entry to be reviewed and unread points */
export const TID_V4_WORKSPACE_HOOK_PENDING_TRIGGER = "v4-workspace-hook-pending-trigger";
export const TID_V4_WORKSPACE_HOOK_PENDING_UNREAD = "v4-workspace-hook-pending-unread";
/** v4 workspace Hook pending review click floating layer */
export const TID_V4_WORKSPACE_HOOK_PENDING_POPOVER = "v4-workspace-hook-pending-popover";
/** v4 workspace Hook pending review floating layer "Go to review" button */
export const TID_V4_WORKSPACE_HOOK_PENDING_REVIEW = "v4-workspace-hook-pending-review";
/** v4 workspace Hook pending review floating layer "ignore" button */
export const TID_V4_WORKSPACE_HOOK_PENDING_DISMISS = "v4-workspace-hook-pending-dismiss";
/** v4 composer workspace MCP pending entry, unread points and click floating layer */
export const TID_V4_WORKSPACE_MCP_PENDING_TRIGGER = "v4-workspace-mcp-pending-trigger";
export const TID_V4_WORKSPACE_MCP_PENDING_UNREAD = "v4-workspace-mcp-pending-unread";
export const TID_V4_WORKSPACE_MCP_PENDING_POPOVER = "v4-workspace-mcp-pending-popover";
export const TID_V4_WORKSPACE_MCP_PENDING_REVIEW = "v4-workspace-mcp-pending-review";
export const TID_V4_WORKSPACE_MCP_PENDING_DISMISS = "v4-workspace-mcp-pending-dismiss";
/** v4 composer container */
export const TID_V4_COMPOSER = "v4-composer";
/** v4 composer text input */
export const TID_V4_COMPOSER_INPUT = "v4-composer-input";
/** v4 composer computer operation (CUA) resident entry button */
export const TID_V4_COMPOSER_CUA_ENTRY = "v4-composer-cua-entry";
/** v4 composer send button */
export const TID_V4_COMPOSER_SEND = "v4-composer-send";
/** v4 composer voice input button (data-voice-state tag idle / requesting / recording / finishing) */
export const TID_V4_COMPOSER_VOICE_INPUT = "v4-composer-voice-input";
/** v4 composer voice input volume dot matrix (data-voice-active-dots is the current number of volume points) */
export const TID_V4_COMPOSER_VOICE_WAVEFORM = "v4-composer-voice-waveform";
/** v4 composer microphone permission guide floating layer (data-voice-permission-phase is denied / restart-required) */
export const TID_V4_COMPOSER_VOICE_PERMISSION_GUIDE = "v4-composer-voice-permission-guide";
/** Microphone permission boot overlay: reauthorization (macOS only) */
export const TID_V4_COMPOSER_VOICE_PERMISSION_REAUTHORIZE =
  "v4-composer-voice-permission-reauthorize";
/**Microphone permission guide floating layer: open system settings */
export const TID_V4_COMPOSER_VOICE_PERMISSION_OPEN_SETTINGS =
  "v4-composer-voice-permission-open-settings";
/**Microphone permission guide floating layer: restart PixCode */
export const TID_V4_COMPOSER_VOICE_PERMISSION_RELAUNCH = "v4-composer-voice-permission-relaunch";
/** v4 pause queue sending confirmation: clear the queue and send */
export const TID_V4_COMPOSER_CLEAR_QUEUE_SEND = "v4-composer-clear-queue-send";
/** v4 pause queue sending confirmation: keep the queue and send */
export const TID_V4_COMPOSER_KEEP_QUEUE_SEND = "v4-composer-keep-queue-send";
/** v4 pause queue sending confirmation pop-up window */
export const TID_V4_PAUSED_QUEUE_SEND_DIALOG = "v4-paused-queue-send-dialog";
/** V4 composer attachment chip (dynamic suffix is ​​attachment id) */
export const TID_V4_ATTACHMENT = "v4-attachment";
/** V4 composer attachment upload progress (dynamic suffix is ​​attachment id) */
export const TID_V4_ATTACHMENT_UPLOAD_PROGRESS = "v4-attachment-upload-progress";
/** V4 composer attachment upload retry (dynamic suffix is ​​attachment id) */
export const TID_V4_ATTACHMENT_UPLOAD_RETRY = "v4-attachment-upload-retry";
/** v4 stop button */
export const TID_V4_STOP = "v4-stop";
/** v4 assistant row fork button (dynamic suffix is ​​rowId) */
export const TID_V4_FORK = "v4-fork";
/** v4 fork destination menu: fork in the current directory (dynamic suffix is ​​rowId) */
export const TID_V4_FORK_HERE = "v4-fork-here";
/** v4 fork destination menu: forked in new worktree (dynamic suffix is ​​rowId) */
export const TID_V4_FORK_TO_WORKTREE = "v4-fork-to-worktree";
/** Worktree checkbox in the new task composer header */
export const TID_WORKTREE_TOGGLE = "composer-worktree-toggle";
/** Worktree creates the progress card of the view (data-phase = creating / starting-session / failed) */
export const TID_WORKTREE_CREATION_CARD = "worktree-creation-card";
/**Creation failed: try again */
export const TID_WORKTREE_CREATION_RETRY = "worktree-creation-retry";
/** Creation failed: worktree not used */
export const TID_WORKTREE_CREATION_CONTINUE_LOCAL = "worktree-creation-continue-local";
/**Creation failed: give up */
export const TID_WORKTREE_CREATION_DISMISS = "worktree-creation-dismiss";
/** "Worktree created" mark in session history */
export const TID_WORKTREE_CREATED_MARKER = "worktree-created-marker";
/** The task row of the worktree being created in the sidebar */
export const TID_WORKTREE_CREATING_ROW = "worktree-creating-row";
/** worktree icon for sidebar task row */
export const TID_TASK_ROW_WORKTREE_ICON = "task-row-worktree-icon";
/** v4 assistant row retry button (dynamic suffix is ​​rowId) */
export const TID_V4_RETRY = "v4-retry";
/** v4 assistant row like button (dynamic suffix is ​​rowId) */
export const TID_V4_FEEDBACK_LIKE = "v4-feedback-like";
/** v4 assistant row click button (dynamic suffix is ​​rowId) */
export const TID_V4_FEEDBACK_DISLIKE = "v4-feedback-dislike";
/** v4 turn Hook details button (dynamic suffix is ​​product turnId) */
export const TID_V4_HOOK_DETAILS_TRIGGER = "v4-hook-details-trigger";
/** v4 turn Hook details Popover (dynamic suffix is ​​product turnId) */
export const TID_V4_HOOK_DETAILS_CONTENT = "v4-hook-details-content";
/** v4 user row edit button (dynamic suffix is ​​rowId) */
export const TID_V4_EDIT = "v4-edit";
/** v4 user query edit input box (dynamic suffix is ​​rowId) */
export const TID_V4_EDIT_INPUT = "v4-edit-input";
/** v4 user query edit submit button (dynamic suffix is ​​rowId) */
export const TID_V4_EDIT_SUBMIT = "v4-edit-submit";
/** v4 user query edit cancel button (dynamic suffix is ​​rowId) */
export const TID_V4_EDIT_CANCEL = "v4-edit-cancel";
/** v4 user query edit attachment delete button (dynamic suffix is ​​rowId-index) */
export const TID_V4_EDIT_ATTACHMENT_REMOVE = "v4-edit-attachment-remove";
export const TID_V4_EDIT_REWIND_WORKSPACE = "v4-edit-rewind-workspace";
/** v4 edit file conflict pop-up window */
export const TID_V4_EDIT_WORKSPACE_CONFLICT_DIALOG = "v4-edit-workspace-conflict-dialog";
/** v4 edit file downgraded to only crop dialogue after conflict */
export const TID_V4_EDIT_WORKSPACE_CONFLICT_CONVERSATION_ONLY =
  "v4-edit-workspace-conflict-conversation-only";
/**
 * v4 composer editing status bar. Attributes: data-edit-target-kind (userQuery|queueItem),
 * data-edit-target-id (rowId|queueItemId), data-edit-state (editing|invalid),
 * data-edit-invalid-reason(notLatest|queueItemRemoved|editLockLost)
 */
export const TID_V4_COMPOSER_EDIT_BAR = "v4-composer-edit-bar";
/** v4 composer edit mode "Cancel" button */
export const TID_V4_COMPOSER_EDIT_CANCEL = "v4-composer-edit-cancel";
/** Unsaved change confirmation pop-up window when switching targets in v4 composer editing mode (reuse ConfirmDialog, the confirmation button is TID_CONFIRM_DIALOG_CONFIRM) */
export const TID_V4_COMPOSER_EDIT_SWITCH_DIALOG = "v4-composer-edit-switch-dialog";
/** "Does it also apply to all queued messages" pop-up window after v4 composer edits and submits (reuse ConfirmDialog, confirm = apply to queued messages) */
export const TID_V4_COMPOSER_EDIT_APPLY_QUEUE_DIALOG = "v4-composer-edit-apply-queue-dialog";
/** v4 "Editing below" placeholder for the edited user row (dynamic suffix is ​​rowId) */
export const TID_V4_EDIT_IN_COMPOSER_HINT = "v4-edit-in-composer-hint";
/** v4 file digest "undo" takes over the outer layer of the hover prompt when the session lock is disabled */
export const TID_V4_FILE_SUMMARY_UNDO_LOCKED = "v4-file-summary-undo-locked";
/** The v4 file undo pop-up window "Undo File" takes over the outer layer of the hover prompt when the session lock is disabled */
export const TID_V4_FILE_REWIND_CONFIRM_LOCKED = "v4-file-rewind-confirm-locked";
/** v4 queue panel container */
export const TID_V4_QUEUE = "v4-queue";
/** v4 Pause queue reason/resume prompt bar */
export const TID_V4_QUEUE_PAUSED_BANNER = "v4-queue-paused-banner";
/** v4 pause queue to continue automatic consumption button */
export const TID_V4_QUEUE_RESUME = "v4-queue-resume";
/** v4 queue item inline editing input box (dynamic suffix is ​​queueItemId) */
/** v4 queue item (dynamic suffix is ​​queueItemId) */
export const TID_V4_QUEUE_ITEM = "v4-queue-item";
/** v4 queue item delete button (dynamic suffix is ​​queueItemId) */
export const TID_V4_QUEUE_ITEM_DELETE = "v4-queue-item-delete";
/** v4 queue item edit button (dynamic suffix is ​​queueItemId) */
export const TID_V4_QUEUE_ITEM_EDIT = "v4-queue-item-edit";
/**
 * v4 queue item edit lock holder (dynamic suffix is ​​queueItemId). data-edit-lock-owner=self indicates this editor
 * Held, it displays "Editing below"; other means it is held by other windows or devices.
 */
export const TID_V4_QUEUE_ITEM_EDIT_LOCK = "v4-queue-item-edit-lock";
/** v4 queue item manual release edit lock button (dynamic suffix is ​​queueItemId, only appears when owner=other) */
export const TID_V4_QUEUE_ITEM_RELEASE_EDIT = "v4-queue-item-release-edit";
/** v4 queue item send button immediately (dynamic suffix is ​​queueItemId) */
export const TID_V4_QUEUE_ITEM_SEND_NOW = "v4-queue-item-send-now";
/** v4 queue item move up button (dynamic suffix is ​​queueItemId) */
export const TID_V4_QUEUE_ITEM_UP = "v4-queue-item-up";
/** v4 input control: queue autoDrain switch button (setAutoDrain command) */
export const TID_V4_AUTODRAIN_TOGGLE = "v4-autodrain-toggle";
/** v4 input control: followup routing mode switch button (setFollowupMode command) */
export const TID_V4_FOLLOWUP_TOGGLE = "v4-followup-toggle";
/** v4 session title display (meta.title, empty will display placeholder) */
export const TID_V4_SESSION_TITLE = "v4-session-title";
/** v4 session rename input box (renameSession command) */
export const TID_V4_RENAME_INPUT = "v4-rename-input";
/** v4 session rename submit button (renameSession command) */
export const TID_V4_RENAME_SUBMIT = "v4-rename-submit";
/** v4 goal status banner (objective + status, sendGoalCommand/resumeGoal effect projection) */
export const TID_V4_GOAL_BANNER = "v4-goal-banner";
/** v4 session delete button (deleteSession command; return to draft after deletion) */
export const TID_V4_DELETE_SESSION = "v4-delete-session";
/** v4 background work panel (backgroundWorks projection) */
export const TID_V4_BACKGROUND_WORKS = "v4-background-works";
/** v4 background work item (dynamic suffix is ​​workId) */
export const TID_V4_BACKGROUND_WORK_ITEM = "v4-background-work-item";
/** v4 background work cancel button (cancelBackgroundWork command; dynamic suffix is ​​workId) */
export const TID_V4_BACKGROUND_WORK_CANCEL = "v4-background-work-cancel";
/** v4 model configuration display (data-provider/data-model/data-thought, switchModelConfig effect projection) */
export const TID_V4_MODEL_CONFIG = "v4-model-config";
// v4-model-provider-input / v4-model-model-input / v4-model-thought-input /
// v4-model-apply (debug form) is retired - model switching is done by composer toolbar
// TID_CHAT_MODEL_SELECT_* / TID_CHAT_THOUGHT_LEVEL_SELECT_* bearers.
/** v4 subscription failure reconnect button */
export const TID_V4_RETRY_SUBSCRIBE = "v4-retry-subscribe";
/** v4 userInput interactive pop-up window container */
export const TID_V4_USER_INPUT_DIALOG = "v4-user-input-dialog";
/** v4 userInput option button (dynamic suffix is ​​optionId) */
export const TID_V4_USER_INPUT_OPTION = "v4-user-input-option";
/** v4 userInput free text input */
export const TID_V4_USER_INPUT_TEXT = "v4-user-input-text";
/** v4 timeline "return to bottom" button (appears after releasing bottom follow, virtual scroll anchor) */
export const TID_V4_TIMELINE_BOTTOM = "v4-timeline-bottom";
/** v4 pane shell (Layout/Focus layer packaging, dynamic suffix is ​​paneId; data-focused mark focus pane, split screen) */
export const TID_V4_PANE_SHELL = "v4-pane-shell";
/** v4 split pane button to the right (pane header; the first phase is "open split screen", the second phase semantics are generalized to split) */
export const TID_V4_SPLIT_OPEN = "v4-split-open";
/** v4 split pane button down (pane header, grid layout) */
export const TID_V4_SPLIT_DOWN = "v4-split-down";
/** v4 close pane button (not primary pane header; the first issue is "Close split screen") */
export const TID_V4_SPLIT_CLOSE = "v4-split-close";
/** v4 split screen by dragging the separator bar (pointer is dragged to adjust the width; data-split-id marks the split node) */
export const TID_V4_SPLIT_DIVIDER = "v4-split-divider";
/** Workspace logo for v4 pane header (shows ownership across workspace panes) */
export const TID_V4_PANE_WORKSPACE_BADGE = "v4-pane-workspace-badge";
/** v4 timeline "load earlier" button (cursor paging; appears when the first line of the window is not the first line of the entire sequence) */
export const TID_V4_TIMELINE_LOAD_OLDER = "v4-timeline-load-older";
/** v4 dialogue turn global navigation rail (appears on widescreen 2+ navigable turn) */
export const TID_V4_TURN_NAVIGATOR = "v4-turn-navigator";
/** v4 dialogue turn navigation item (dynamic suffix is ​​render unit key) */
export const TID_V4_TURN_NAVIGATOR_ITEM = "v4-turn-navigator-item";
/** v4 conversation turn navigation HoverCard preview (dynamic suffix is ​​render unit key) */
export const TID_V4_TURN_NAVIGATOR_TOOLTIP = "v4-turn-navigator-tooltip";
/** v4 subagent row drill-down switch (dynamic suffix is ​​rowId; click only with childSessionId) */
export const TID_V4_SUBAGENT_TOGGLE = "v4-subagent-toggle";
/** v4 subagent drill-down mini timeline container (dynamic suffix is ​​childSessionId) */
export const TID_V4_SUBAGENT_DRILLDOWN = "v4-subagent-drilldown";
/** v4 subagent drill-down "Open in split screen" entrance (dynamic suffix is ​​childSessionId) */
/** @deprecated subagent details have been moved to the right tabs; keep constants to avoid external old test compilation failures. */
export const TID_V4_SUBAGENT_OPEN_SPLIT = "v4-subagent-open-split";
export const TID_V4_SUBAGENT_OPEN_SIDE_PANE = "v4-subagent-open-side-pane";
/** v4 userInput row attachment list (dynamic suffix is ​​rowId) */
export const TID_V4_ROW_ATTACHMENTS = "v4-row-attachments";

// Plugin store
/** The entrance button to enter the plug-in store in the Plugin settings page (the store is the main view of WorkspaceShell, not the settings page partition) */
export const TID_PLUGIN_STORE_BROWSE = "plugin-store-browse";

// Automations / scheduled tasks
export const TID_AUTOMATIONS_OPEN = "automations-open";
export const TID_AUTOMATIONS_LIST = "automations-list";
/** Status filtering capsule rows shared by timed/idle time lists (all/in progress/completed/failed) */
export const TID_AUTOMATIONS_STATUS_FILTER = "automations-status-filter";
export const TID_AUTOMATION_CREATE_MENU = "automation-create-menu";
export const TID_AUTOMATION_CREATE_MANUALLY = "automation-create-manually";
export const TID_AUTOMATION_CARD = "automation-card";
// Off-peak tasks (off-peak, independent)
export const TID_OFFPEAK_CREATE_BUTTON = "offpeak-create-button";
export const TID_OFFPEAK_CARD = "offpeak-card";
/** Free time card footnote: Bind session title (created within session). */
export const TID_OFFPEAK_CARD_SESSION = "offpeak-card-session";
export const TID_OFFPEAK_CARD_MENU = "offpeak-card-menu";
export const TID_OFFPEAK_EDIT_VIEW = "offpeak-edit-view";
export const TID_OFFPEAK_EDIT_SUBMIT = "offpeak-edit-submit";
export const TID_OFFPEAK_FORM_TITLE = "offpeak-form-title";
export const TID_OFFPEAK_FORM_INSTRUCTIONS = "offpeak-form-instructions";
export const TID_OFFPEAK_ACTION_PAUSE = "offpeak-action-pause";
export const TID_OFFPEAK_ACTION_CONTINUE = "offpeak-action-continue";
export const TID_OFFPEAK_ACTION_DELETE = "offpeak-action-delete";
export const TID_OFFPEAK_TAB = "offpeak-tab";
export const TID_AUTOMATION_CARD_MENU = "automation-card-menu";
export const TID_AUTOMATION_ACTION_TOGGLE = "automation-action-toggle";
export const TID_AUTOMATION_ACTION_DELETE = "automation-action-delete";
export const TID_AUTOMATION_FORM_TITLE = "automation-form-title";
export const TID_AUTOMATION_FORM_PROMPT = "automation-form-prompt";
export const TID_AUTOMATION_FORM_SUBMIT = "automation-form-submit";
export const TID_AUTOMATION_RUN_NOW = "automation-run-now";
export const TID_AUTOMATION_EDIT_BACK = "automation-edit-back";
// Scheduling builder / custom repeat / year month and day selector (e2e stable anchor)
export const TID_AUTOMATION_FREQUENCY_SELECT = "automation-frequency-select";
export const TID_AUTOMATION_FREQUENCY_OPTION = "automation-frequency-option";
export const TID_AUTOMATION_CUSTOM_UNIT_SELECT = "automation-custom-unit-select";
export const TID_AUTOMATION_CUSTOM_UNIT_OPTION = "automation-custom-unit-option";
export const TID_AUTOMATION_CUSTOM_INTERVAL_SELECT = "automation-custom-interval-select";
export const TID_AUTOMATION_CUSTOM_INTERVAL_INCREMENT = "automation-custom-interval-increment";
export const TID_AUTOMATION_CUSTOM_INTERVAL_DECREMENT = "automation-custom-interval-decrement";
export const TID_AUTOMATION_CUSTOM_INTERVAL_OPTION = "automation-custom-interval-option";
export const TID_AUTOMATION_CUSTOM_REPEAT_EDIT = "automation-custom-repeat-edit";
export const TID_AUTOMATION_CUSTOM_CONFIRM = "automation-custom-confirm";
export const TID_AUTOMATION_YEAR_MONTHDAY = "automation-year-monthday";
export const TID_AUTOMATION_YEAR_MONTH_OPTION = "automation-year-month-option";
export const TID_AUTOMATION_YEAR_DAY_OPTION = "automation-year-day-option";
export const TID_AUTOMATION_SCHEDULE_PREVIEW = "automation-schedule-preview";
export const TID_AUTOMATION_SCHEDULE_ADD = "automation-schedule-add";
export const TID_AUTOMATION_SCHEDULE_DELETE = "automation-schedule-delete";
export const TID_CRON_CREATE_CARD = "cron-create-card";
export const TID_CRON_CREATE_OPEN = "cron-create-open";
export const TID_OFFPEAK_CREATE_CARD = "offpeak-create-card";
export const TID_OFFPEAK_CREATE_OPEN = "offpeak-create-open";
export const TID_CONFIRM_DIALOG_CONFIRM = "confirm-dialog-confirm";

/** Generate testid with suffix for dynamic elements, such as file-tree-item-/home/user */
export function testId(base: string, suffix: string): string {
  return `${base}-${suffix}`;
}

/**
 * Project row menu / test id of right-click action (action id such as edit / pin / delete / remove-entry / create-task /
 * files-<index>). In the right-click menu create-task and files-* bring `context-` prefix, and more menus to distinguish.
 */
export function virtualProjectActionTestId(actionId: string, context = false): string {
  const scoped = context && (actionId.startsWith("files-") || actionId === "create-task");
  return `${TID_VIRTUAL_PROJECT_ACTION_PREFIX}-${scoped ? "context-" : ""}${actionId}`;
}

/** You can manually collect the Start Plan banner above the avatar on the left column. */
export const TID_MANUAL_CLAIM_PLAN_BANNER = "manual-claim-plan-banner";

/** Plugin UI sandbox card container and webview within it. */
export const TID_PLUGIN_UI_CARD = "plugin-ui-card";
export const TID_PLUGIN_UI_OPEN_SIDE_PANE = "plugin-ui-open-side-pane";
export const TID_PLUGIN_UI_WEBVIEW = "plugin-ui-webview";
export const TID_START_PLAN_RECOMMENDATION_DIALOG = "start-plan-recommendation-dialog";

/** Diagnostic log authorization switch based on user feedback */
export const TID_FEEDBACK_LOGS_OPT_IN = "feedback-logs-opt-in";

/** Extension slot (docs/plugins/extension-host.md §6): Input box composer.status entry and startup page "Extension" section. */
export const TID_EXTENSION_COMPOSER_STATUS = "extension-composer-status";
export const TID_SIDE_PANE_EXTENSIONS = "side-pane-extensions";
export const TID_SIDE_PANE_EXTENSIONS_STOPPED = "side-pane-extensions-stopped";
export const TID_SIDE_PANE_EXTENSION_PROBLEM = "side-pane-extension-problem";
/** Extension view (docs/plugins/extension-host.md §8): View entry and extension-view tab of startup page. */
export const TID_SIDE_PANE_EXTENSION_VIEW_ITEM = "side-pane-extension-view-item";
export const TID_EXTENSION_VIEW = "extension-view";
/**
 * Extension log console (docs/plugins/extension-host.md §16.8): The "Extension log" line on the startup page and the extension-logs tab.
 * Each line has `data-seq`, `data-level`, `data-gen`, `data-plugin-id` (the lines for extended processes and supervisors do not).
 */
export const TID_SIDE_PANE_EXTENSION_LOGS_ITEM = "side-pane-extension-logs-item";
export const TID_EXTENSION_LOGS = "extension-logs";
export const TID_EXTENSION_LOGS_ROW = "extension-logs-row";
export const TID_EXTENSION_LOGS_SOURCE_FILTER = "extension-logs-source-filter";
export const TID_EXTENSION_LOGS_LEVEL_FILTER = "extension-logs-level-filter";
export const TID_EXTENSION_LOGS_AUTO_SCROLL = "extension-logs-auto-scroll";
export const TID_EXTENSION_LOGS_COPY = "extension-logs-copy";
export const TID_EXTENSION_LOGS_CLEAR = "extension-logs-clear";
/**
 * Extension authorization (docs/plugins/extension-host.md §17.7): "Authorization required" line on the startup page (`data-side-pane-open-tab-item`
 * is `extension-grant:<pluginId>`), authorization dialog box and enable confirmation (reuse ConfirmDialog, the confirmation button is
 * TID_CONFIRM_DIALOG_CONFIRM), the "Permissions" section of the plug-in details page (with `data-plugin-id`, `data-grant-status`).
 */
export const TID_SIDE_PANE_EXTENSION_GRANT = "side-pane-extension-grant";
export const TID_EXTENSION_GRANT_DIALOG = "extension-grant-dialog";
export const TID_EXTENSION_ENABLE_CONFIRM_DIALOG = "extension-enable-confirm-dialog";
/**
 * Confirmation after installation from the plug-in store and before activation (§17.7, P3b): "Confirmation required" line on the startup page (`data-side-pane-open-tab-item`
 * is `extension-activation:<pluginId>`) and confirmation box (confirm button TID_CONFIRM_DIALOG_CONFIRM, cancel means "not activate").
 */
export const TID_SIDE_PANE_EXTENSION_ACTIVATION = "side-pane-extension-activation";
export const TID_EXTENSION_ACTIVATION_DIALOG = "extension-activation-dialog";
export const TID_EXTENSION_PERMISSIONS = "extension-permissions";
export const TID_EXTENSION_PERMISSIONS_GRANT = "extension-permissions-grant";
export const TID_EXTENSION_PERMISSIONS_REVOKE = "extension-permissions-revoke";
/** "System Notification" switch in the "Permissions" section of the plug-in details page (§18.1 H8) */
export const TID_EXTENSION_PERMISSIONS_NOTIFICATIONS = "extension-permissions-notifications";
/** A row of "recent operations": `data-capability`, `data-grant`. */
export const TID_EXTENSION_PERMISSIONS_ACTION = "extension-permissions-action";
/** The nav.primary slot entry for the left main navigation (docs/plugins/extension-host.md §16.4); `data-extension-item` is the entry global id. */
export const TID_NAV_PRIMARY_ITEM = "nav-primary-slot-item";
