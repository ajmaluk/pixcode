// Public entry for the share management page; dev mock is dynamically loaded from mockConversationShareManageClient.ts so it stays out of static production dependencies.
export { ConversationShareManageLoader } from "./ConversationShareManagePage.js";
export { ConversationShareManageClient } from "./conversationShareManageClient.js";
export type { ConversationShareManageApi } from "./contract.js";
