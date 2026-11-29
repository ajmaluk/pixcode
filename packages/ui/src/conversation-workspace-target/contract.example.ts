import type {
  ConversationWorkspaceTargetParams,
  ResolveConversationWorkspaceTarget,
} from "@/conversation-workspace-target/contract.js";

/** Root injects read-only queries from the current window with existing open operations, reading the latest facts on each call. */
export function exampleConversationWorkspaceTarget(
  resolve: ResolveConversationWorkspaceTarget,
  ports: ConversationWorkspaceTargetParams,
) {
  return resolve(ports);
}
